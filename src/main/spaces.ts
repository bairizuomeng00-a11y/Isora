import { sharedStartupReady } from './worker-channel';
import { profileForLaunch } from '../shared/client-platform';
import { clientHints, configureWebLocales, stopWebWorkers } from './web-locale-runtime';
import { webLocales } from '../shared/web-locale';
import { tr, uiLocale } from '../shared/i18n';
import {
  app,
  WebContentsView,
  Menu,
  clipboard,
  dialog,
  nativeTheme,
  type WebContents,
  type Session,
} from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { coreUpdates } from './core-updates';
import { catalogView, editCatalog, importCandidate, findCandidate } from './extensions/library';
import { library } from './workspaces';
import { recordVisit, summarize, type Activity } from '../shared/analytics';
import * as external from './chrome-manager';
import { getEnv, getConfig, listNodes } from './store';
import { localHints } from './region-ip';
import { interfaceOptions } from './proxy-guard/node-interface';
import {
  boundInterface,
  startMihomoForEnv,
  stopMihomoForEnv,
  probeEnvNode,
  isMihomoRunning,
} from './mihomo-manager';
import { CORE_DOWN_ISSUE, shouldDiagnose, diagnoseProxyFailure } from './proxy-guard/proxy-failure';
import {
  address,
  profile,
  readJSON,
  saveJSON,
  prepareSession,
  webUrl,
  suspend,
  off,
  dispose,
  extensions,
  editExtensions,
  extensionUrl,
  contextMenu,
  downloadList,
  downloadAction,
} from './sessions';
import { buildFingerprintScript } from './fingerprint';
import { shellWindow, send, trustedHandle } from './trust';
export { detectChrome, type StatusCallback } from './chrome-manager';

interface Tab {
  id: string;
  view: WebContentsView;
  wc: WebContents;
  url: string;
  title: string;
  error: string;
  loading: boolean;
  home: boolean;
  closed: boolean;
  ready: Promise<void>;
  restoring?: boolean;
}
interface Container {
  env: any;
  runtime: any;
  session: Session;
  proxy: any;
  tabs: Tab[];
  selected: string;
  saved: any;
  notify: Function;
  closed: boolean;
  recent: string[];
  timer?: any;
  previewId?: number;
}
const opened = new Map<string, Container>(),
  pending = new Map<string, Promise<any>>(),
  closing = new Map<string, Promise<any>>();
let active = '',
  shown: Tab | undefined,
  obscured = false,
  collapsed = false,
  findBar = false,
  full = false,
  canCapture = false,
  frontRequest = 0;
const pageFile = (id: string) => path.join(path.dirname(profile(id)), 'space-state.json');
const tabOf = (sp: Container) => sp.tabs.find((t) => t.id === sp.selected);
const current = () => opened.get(active);
const currentTab = () => current() && tabOf(current()!);
const tabAlive = (t?: Tab) => t && !t.closed && !t.wc.isDestroyed();
const prefs = () => getConfig() as any;
function validSaved(x: any) {
  return Array.isArray(x)
    ? x.filter((i) => i && webUrl(i.url) && typeof i.title === 'string').slice(0, 500)
    : [];
}
function readState(id: string) {
  return normalizeState(readJSON(pageFile(id), {}) || {});
}
function normalizeState(data: any) {
  return {
    pages: Array.isArray(data.pages)
      ? data.pages.slice(0, 60).map((v: any) => (typeof v === 'string' ? webUrl(v) : ''))
      : [],
    index: Math.max(0, Number(data.index) || 0),
    bookmarks: validSaved(data.bookmarks),
    history: validSaved(data.history),
  };
}
async function dashboard(data: { scope?: string; days?: number }) {
  const { index, envs } = library();
  const runtimes = getAllRuntimes();
  const included = envs.filter(
    (e) => data.scope === 'all' || index.membership[e.id] === index.selectedId,
  );
  const entries: Activity[] = [];
  // Read only browser state, never the profile's cookie jar or site storage.
  for (let start = 0; start < included.length; start += 12) {
    const slice = await Promise.all(
      included.slice(start, start + 12).map(async (e) => {
        const s = opened.get(e.id);
        let saved = s?.saved;
        if (!saved) {
          try {
            saved = normalizeState(JSON.parse(await fs.promises.readFile(pageFile(e.id), 'utf8')) || {});
          } catch {
            saved = { bookmarks: [], history: [] };
          }
        }
        return {
          id: e.id,
          workspaceId: index.membership[e.id],
          running: !!runtimes[e.id]?.running,
          viaProxy: !!e.proxyMode,
          tabs:
            s?.tabs
              .filter((t) => tabAlive(t) && !t.home && !t.error)
              .map((t) => ({ id: t.id, url: t.url })) || [],
          bookmarks: saved.bookmarks,
          history: saved.history,
        };
      }),
    );
    entries.push(...slice);
  }
  return summarize(entries, data.days === 30 ? 30 : 7);
}
function persist(s: Container) {
  if (s.closed) return;
  const index = Math.max(
    0,
    s.tabs.findIndex((t) => s.selected === t.id),
  );
  const pages = s.tabs.map((t) => (t.home ? '' : webUrl(t.url)));
  s.saved.pages = prefs().restoreTabs === false ? [] : pages;
  s.saved.index = index;
  saveJSON(pageFile(s.env.id), s.saved);
}
function later(s: Container) {
  clearTimeout(s.timer);
  s.timer = setTimeout(() => {
    if (!s.closed) persist(s);
  }, 400);
}
function packet(s: Container) {
  return {
    id: s.env.id,
    selected: s.selected,
    tabs: s.tabs.filter(tabAlive).map((t) => ({
      id: t.id,
      url: t.home ? '' : t.url,
      home: t.home,
      title: t.title || tr('新标签页'),
      loading: t.loading,
      error: t.error,
      back: t.wc.navigationHistory.canGoBack(),
      forward: t.wc.navigationHistory.canGoForward(),
      zoom: Math.round(t.wc.getZoomFactor() * 100),
      muted: t.wc.isAudioMuted(),
      audible: t.wc.isCurrentlyAudible(),
    })),
    issue: s.runtime.proxyIssue || '',
    bookmarks: s.saved.bookmarks,
    ext: extensions(s.env.id),
  };
}
function update(s: Container) {
  if (!s.closed) {
    send('space', packet(s));
    later(s);
  }
}
function offline(s: Container) {
  s.runtime.boundInterface = undefined;
  off(s.env.id);
  void s.session.closeAllConnections().catch(() => {});
  report(s, CORE_DOWN_ISSUE);
}
function routeStatus(id: string) {
  return (device?: string, issue?: string) => {
    const s = opened.get(id);
    if (!s || s.closed) return;
    s.runtime.boundInterface = device;
    s.runtime.proxyIssue = issue;
    s.notify(id, s.runtime);
    update(s);
  };
}
function report(s: Container, issue?: string) {
  if (s.closed || s.runtime.proxyIssue === issue) return;
  s.runtime.proxyIssue = issue;
  s.notify(s.env.id, s.runtime);
  update(s);
}
export function layout() {
  const win = shellWindow();
  if (!win || win.isDestroyed()) return;
  const [w, h] = win.getContentSize();
  const rim = full ? 0 : 6;
  const x = full ? 0 : rim + (collapsed ? 0 : 218),
    y = full ? 0 : rim + (findBar ? 98 : 56);
  const t = currentTab();
  if (shown && shown !== t && tabAlive(shown)) {
    shown.view.setVisible(false);
  }
  if (t && tabAlive(t)) {
    t.view.setBounds({ x, y, width: Math.max(1, w - x - rim), height: Math.max(1, h - y - rim) });
    t.view.setBorderRadius(full ? 0 : 11);
    t.view.setVisible(!obscured && !t.home && !t.error);
  }
  shown = t;
}
async function preview(s: Container) {
  const t = tabOf(s),
    id = s.env.id,
    seq = (s.previewId = (s.previewId || 0) + 1);
  const clear = () => {
    if (seq === s.previewId) send('preview', { id, image: '' });
  };
  if (!t || t.error || !tabAlive(t) || prefs().previews === false) {
    clear();
    return;
  }
  // The page lives in a separate sandboxed native view. Capture both surfaces
  // while this space is still frontmost. Never capture a modal, a hidden window
  // or the desktop. The UI composites these two images entirely in memory.
  const win = shellWindow();
  const [w, h] = win.getContentSize();
  const { x, y, width, height } = t.view.getBounds();
  const includeFrame =
    canCapture && !obscured && !full && win.isVisible() && !win.isMinimized() && active === id;
  const encode = (im: any, width: number) =>
    im && !im.isEmpty()
      ? 'data:image/jpeg;base64,' + im.resize({ width, quality: 'good' }).toJPEG(86).toString('base64')
      : '';
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    const capture = Promise.all([
      includeFrame
        ? win.webContents.capturePage(
            { x: 6, y: 6, width: w - 12, height: h - 12 },
            { stayHidden: true },
          )
        : null,
      !t.home ? t.wc.capturePage(undefined, { stayHidden: true }) : null,
    ]);
    // Do not let an unresponsive tab block navigation. Ignore any late snapshot.
    const captured = await Promise.race([
      capture,
      new Promise<null>((resolve) => {
        timeout = setTimeout(() => resolve(null), 160);
      }),
    ]);
    if (
      s.closed ||
      seq !== s.previewId ||
      current() !== s ||
      s.selected !== t.id ||
      prefs().previews === false
    )
      return;
    if (!captured || (includeFrame && (!canCapture || obscured))) {
      clear();
      return;
    }
    const [frame, guest] = captured;
    const image = encode(frame, 760),
      page = encode(guest, 660);
    if (!image && !page) {
      clear();
      return;
    }
    if (!image || !page) {
      send('preview', { id, image: page || image });
      return;
    }
    const rect = {
      left: ((x - 6) * 100) / (w - 12) + '%',
      top: ((y - 6) * 100) / (h - 12) + '%',
      width: (width * 100) / (w - 12) + '%',
      height: (height * 100) / (h - 12) + '%',
    };
    send('preview', { id, image, page, rect });
  } catch {
    clear();
  } finally {
    clearTimeout(timeout);
  }
}
async function front(s?: Container, capture = true) {
  const before = current();
  const request = ++frontRequest;
  // Keep the outgoing shell on screen until its thumbnail is captured. Otherwise
  // a quick return to the grid can capture the grid itself or the next container.
  if (before && before !== s && capture) {
    await preview(before);
    if (request !== frontRequest || s?.closed) return;
  }
  active = s?.env.id || '';
  canCapture = false;
  findBar = obscured = full = false;
  layout();
  if (s) update(s);
  send('front', active);
  const t = currentTab();
  if (tabAlive(t) && t!.view.getVisible()) t!.wc.focus();
  else shellWindow().webContents.focus();
}
export function overview(capture = true) {
  return front(undefined, capture);
}
function select(s: Container, t: Tab, focus = true) {
  if (!tabAlive(t)) return;
  s.selected = t.id;
  if (t.restoring) {
    t.restoring = false;
    void visit(s, t, t.url);
  }
  update(s);
  if (s === current()) {
    layout();
    if (focus && t.view.getVisible()) t.wc.focus();
  }
}
function retire(t: Tab) {
  t.closed = true;
  if (!t.wc.isDestroyed()) {
    if (t === shown) shown = undefined;
    try {
      shellWindow().contentView.removeChildView(t.view);
    } catch {}
    t.wc.close({ waitForBeforeUnload: false });
  }
}
function closeTab(s: Container, t: Tab) {
  if (s.closed || t.closed) return;
  const i = s.tabs.indexOf(t);
  if (i < 0) return;
  if (webUrl(t.url)) s.recent.unshift(t.url);
  s.tabs.splice(i, 1);
  retire(t);
  if (!s.tabs.length) {
    makeTab(s, '', true);
    return;
  }
  if (t.id === s.selected) select(s, s.tabs[Math.min(i, s.tabs.length - 1)]);
  else update(s);
}
async function apply(t: Tab, s: Container, bootstrap: boolean) {
  const wc = t.wc,
    env = s.env,
    fp = env.fingerprint;
  if (bootstrap) await wc.loadURL('about:blank');
  wc.setUserAgent(env.userAgent || s.session.getUserAgent());
  if (!wc.debugger.isAttached()) wc.debugger.attach('1.3');
  const dbg = wc.debugger;
  const source = buildFingerprintScript(fp, env.userAgent);
  // Popup contents can already be navigating. Queue all preferences before
  // yielding to Chromium's first document commit.
  const locales = configureWebLocales(wc, fp, source);
  const run = (method: string, params: any) => dbg.sendCommand(method, params).catch(() => null);
  await Promise.all([
    locales,
    run('Emulation.setTimezoneOverride', { timezoneId: fp.timezone }),
    run('Emulation.setGeolocationOverride', {
      latitude: fp.latitude,
      longitude: fp.longitude,
      accuracy: 10,
    }),
    run('Emulation.setUserAgentOverride', {
      userAgent: wc.getUserAgent(),
      userAgentMetadata: clientHints(fp),
      acceptLanguage: webLocales(fp).language,
      platform: fp.platform,
    }),
  ]);
}
async function visit(s: Container, t: Tab, target: string) {
  if (!tabAlive(t) || s.closed) return;
  t.restoring = false;
  t.error = '';
  t.home = !target;
  t.title = '';
  t.url = target;
  if (!target) {
    t.loading = false;
    update(s);
    layout();
    return;
  }
  t.loading = true;
  if (s === current() && s.selected === t.id) {
    layout();
    t.wc.focus();
  }
  update(s);
  try {
    await t.ready;
    if (!tabAlive(t) || t.error || t.url !== target) return;
    await t.wc.loadURL(target);
  } catch (e) {
    if (!tabAlive(t) || e.code === 'ERR_ABORTED' || e.errno === -3 || t.error || s.closed) return;
    t.error = e.code || tr('页面无法载入');
    t.loading = false;
    update(s);
    layout();
  }
}
function allowed(s: Container, url: string) {
  if (url === 'about:blank' || webUrl(url) || /^blob:https?:\/\//i.test(url)) return true;
  return (
    /^chrome-extension:\/\//.test(url) &&
    s.session.extensions
      .getAllExtensions()
      .some((e) => url.startsWith('chrome-extension://' + e.id + '/'))
  );
}
function makeTab(s: Container, url = '', activate = true, lazy = false, existing?: WebContents): Tab {
  if (s.closed) throw Error(tr('容器已停止'));
  const view = new WebContentsView({
    webPreferences: {
      session: s.session,
      // Renderer-local defaults for new workers. Never change the application language.
      additionalArguments: ['--lang=' + webLocales(s.env.fingerprint).workerLanguage],
      nodeIntegration: false,
      nodeIntegrationInSubFrames: false,
      nodeIntegrationInWorker: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true,
      webviewTag: false,
      plugins: true,
      backgroundThrottling: true,
      spellcheck: false,
    },
    ...(existing ? { webContents: existing } : {}),
  });
  const wc = view.webContents;
  // The process switch alone does not set Electron's per-tab WebRTC policy.
  wc.setWebRTCIPHandlingPolicy('disable_non_proxied_udp');
  const t: Tab = {
    id: randomUUID(),
    wc,
    view,
    home: !url,
    url,
    title: lazy && url ? new URL(url).hostname : '',
    loading: false,
    error: '',
    closed: false,
    ready: Promise.resolve(),
    restoring: lazy && !!url,
  };
  view.setVisible(false);
  shellWindow().contentView.addChildView(view);
  view.setBackgroundColor(nativeTheme.shouldUseDarkColors ? '#17171a' : '#ffffff');
  s.tabs.push(t);
  t.ready = apply(t, s, !existing).catch((e) => {
    console.warn('Tab preparation:', e.message);
    if (tabAlive(t)) {
      t.error = tr('无法初始化容器参数');
      update(s);
      layout();
    }
  });
  const safe = (evt: any, d: any) => {
    const u = typeof d === 'string' ? d : d?.url || evt.url;
    if (!allowed(s, u)) {
      evt.preventDefault();
    }
  };
  wc.on('will-navigate', safe);
  wc.on('will-redirect', safe);
  wc.on('will-attach-webview', (e) => e.preventDefault());
  wc.setWindowOpenHandler(({ url, disposition }) => {
    if (!allowed(s, url) || s.closed || s.tabs.length > 100) return { action: 'deny' };
    const focus = disposition !== 'background-tab';
    return {
      action: 'allow',
      outlivesOpener: true,
      overrideBrowserWindowOptions: {
        webPreferences: {
          session: s.session,
          additionalArguments: ['--lang=' + webLocales(s.env.fingerprint).workerLanguage],
          sandbox: true,
          contextIsolation: true,
          nodeIntegration: false,
        },
      },
      createWindow: (opts) => {
        const child = makeTab(s, url || 'about:blank', focus, false, (opts as any).webContents);
        return child.wc;
      },
    };
  });
  wc.on('page-title-updated', (_, v) => {
    if (t.closed || t.home) return;
    t.title = v.slice(0, 250);
    update(s);
  });
  wc.on('did-start-navigation', (_e, url, _inPage, main) => {
    if (t.closed || !main) return;
    if (url !== 'about:blank' && allowed(s, url)) {
      t.url = url;
      t.error = '';
      t.home = false;
      t.loading = true;
      update(s);
      layout();
    }
  });
  function change(u: string) {
    if (t.closed || u === 'about:blank' || !allowed(s, u)) return;
    t.home = false;
    t.url = u;
    t.error = '';
    t.title = wc.getTitle() || u;
    update(s);
    layout();
  }
  let firstSite = true;
  wc.on('did-navigate', (_, u) => {
    if (u === 'about:blank') {
      if (!firstSite && !t.closed) {
        t.url = '';
        t.loading = false;
        t.error = '';
        t.home = true;
        t.title = '';
        update(s);
        layout();
      }
      return;
    }
    if (firstSite) {
      firstSite = false;
      const history = wc.navigationHistory;
      if (history.getActiveIndex() === 1 && history.getEntryAtIndex(0)?.url === 'about:blank')
        history.clear();
    }
    change(u);
    if (
      s.proxy?.line &&
      isMihomoRunning(s.env.id) &&
      (!s.runtime.proxyInterface || boundInterface(s.env.id))
    )
      report(s);
  });
  wc.on('did-navigate-in-page', (_, u, main) => {
    if (main) change(u);
  });
  // One completed top-level load, even when an iframe or a delayed image loads later.
  wc.on('did-finish-load', () => {
    if (t.closed || s.closed || t.home || t.error || prefs().history === false) return;
    const url = webUrl(wc.getURL());
    if (!url) return;
    s.saved.history = recordVisit(s.saved.history, url, wc.getTitle() || t.title || url);
    if (!active) send('metrics');
    later(s);
  });
  wc.on('did-stop-loading', () => {
    if (t.closed || t.home || wc.getURL() === 'about:blank') return;
    t.loading = false;
    if (!t.error) {
      t.title = wc.getTitle() || t.url;
    }
    update(s);
  });
  wc.on('did-fail-load', async (_, code, desc, url, main) => {
    if (!main || code === -3 || !tabAlive(t) || s.closed || t.home) return;
    t.url = allowed(s, url) ? url : t.url;
    t.error = desc || tr('网络错误 {0}', code);
    t.loading = false;
    update(s);
    layout();
    const line = s.proxy?.line;
    if (!line || !shouldDiagnose(line.mode, desc)) return;
    const running = isMihomoRunning(s.env.id);
    if (line.proxyInterface && !boundInterface(s.env.id)) return;
    const before = t.error;
    const port = s.runtime.proxyPort;
    const diag = diagnoseProxyFailure(
      line.mode === 'simple'
        ? { mode: 'simple', errorText: desc }
        : {
            mode: 'mihomo',
            errorText: desc,
            nodeName: line.nodeName,
            coreRunning: running,
            nodeDelay: running ? await probeEnvNode(s.env.id) : -1,
          },
    );
    if (
      tabAlive(t) &&
      t.error === before &&
      port === s.runtime.proxyPort &&
      diag?.issue &&
      (!line.proxyInterface || boundInterface(s.env.id))
    )
      report(s, diag.issue);
  });
  wc.on('render-process-gone', () => {
    if (!t.closed) {
      t.error = tr('此标签页已停止运行');
      t.loading = false;
      update(s);
      layout();
    }
  });
  wc.on('destroyed', () => {
    if (!t.closed && !s.closed) closeTab(s, t);
  });
  wc.on('before-input-event', keyHandler);
  wc.on('found-in-page', (_, v) => {
    if (currentTab() === t) send('found', { index: v.activeMatchOrdinal, total: v.matches });
  });
  wc.on('enter-html-full-screen', () => {
    if (currentTab() === t) {
      full = true;
      layout();
    }
  });
  wc.on('leave-html-full-screen', () => {
    full = false;
    layout();
  });
  wc.on('audio-state-changed', () => update(s));
  contextMenu(wc, (v) => makeTab(s, v));
  if (activate || !s.selected) s.selected = t.id;
  if (!lazy && !existing && url) void visit(s, t, url);
  update(s);
  layout();
  if (existing && activate && s === current() && view.getVisible()) wc.focus();
  if (!url && activate && s === current()) {
    shellWindow().webContents.focus();
    send('shortcut', 'address');
  }
  return t;
}
export function getAllRuntimes() {
  return {
    ...Object.fromEntries([...opened].map(([id, s]) => [id, s.runtime])),
    ...Object.fromEntries(
      Object.entries(external.getAllRuntimes()).map(([id, r]) => [id, { ...r, external: true }]),
    ),
  };
}
export function getCdpClient(id: string) {
  const s = opened.get(id);
  if (!s) return external.getCdpClient(id);
  return {
    runScript: async (code: string) => {
      const t = tabOf(s);
      if (!t || t.home || !webUrl(t.url)) throw Error(tr('请先在容器打开网页'));
      return { result: await t.wc.executeJavaScript(code, true) };
    },
  };
}
export function launchEnv(
  env: any,
  chrome: string,
  home: string | undefined,
  notify: Function,
  outside = false,
  background = false,
) {
  env = profileForLaunch(env);
  const id = env.id;
  if (pending.has(id)) return pending.get(id)!;
  const job = (async () => {
    if (closing.has(id)) await closing.get(id);
    const sp = opened.get(id);
    if (sp) {
      if (outside) throw Error(tr('请先停止应用内容器'));
      if (!background && sp !== current()) await front(sp);
      return sp.runtime;
    }
    if (external.getRuntime(id)) throw Error(tr('请先停止兼容模式'));
    const start = home ? address(home) : '';
    if (outside) {
      if (!chrome || !fs.existsSync(chrome)) throw Error(tr('请先在设置中选择 Chrome 可执行文件'));
      const result = await external.launchEnv(env, chrome, start, (id, r) =>
        notify(id, { ...r, external: true }),
      );
      return { ...result, external: true };
    }
    try {
      const proxy = await external.prepareProxy(
        env,
        () => {
          const target = opened.get(id);
          if (target) offline(target);
        },
        routeStatus(id),
      );
      const server = proxy.args.find((x) => x.startsWith('--proxy-server='))?.split('=')[1];
      if (env.proxyMode && !server) throw Error(tr('代理不可用，已取消启动'));
      const ses = await prepareSession(env, server);
      const runtime = {
        envId: id,
        running: true,
        proxyMode: env.proxyMode || '',
        proxySourceId: proxy.line?.mode === 'mihomo' ? proxy.line.sourceId : undefined,
        proxyNodeId: env.proxyMode === 'mihomo' ? env.proxyNodeId : undefined,
        proxyInterface: proxy.line?.mode === 'mihomo' ? proxy.line.proxyInterface : undefined,
        boundInterface: boundInterface(id),
        networkLabel:
          proxy.line?.mode === 'mihomo'
            ? proxy.line.nodeName
            : proxy.line?.label?.replace(/^\w+:\/\//, '') || tr('系统网络'),
        launchedAt: new Date().toISOString(),
        proxyPort: proxy.socksPort,
      };
      const saved = readState(id);
      const s: Container = {
        env,
        runtime,
        session: ses,
        proxy,
        notify,
        selected: '',
        tabs: [],
        closed: false,
        recent: [],
        saved,
      };
      opened.set(id, s);
      const urls = prefs().restoreTabs !== false && saved.pages.some(Boolean) ? saved.pages : [start];
      const index = Math.min(saved.index, urls.length - 1);
      urls.forEach((url: string, i: number) => makeTab(s, url, i === index, i !== index));
      notify(id, runtime);
      if (!background) await front(s);
      else update(s);
      return runtime;
    } catch (e) {
      const s = opened.get(id);
      if (s) {
        s.closed = true;
        opened.delete(id);
        s.tabs.forEach(retire);
      }
      await suspend(id);
      stopMihomoForEnv(id);
      throw e;
    }
  })().finally(() => pending.delete(id));
  pending.set(id, job);
  return job;
}
const restarts = new Map<string, Promise<any>>();
export async function restartEnvProxy(id: string) {
  if (closing.has(id)) throw Error(tr('当前容器正在停止'));
  if (restarts.has(id)) return restarts.get(id)!;
  const job = restart(id).finally(() => restarts.delete(id));
  restarts.set(id, job);
  return job;
}
async function restart(id: string) {
  const s = opened.get(id);
  if (!s) return external.restartEnvProxy(id);
  const line = s.proxy?.line;
  if (line?.mode !== 'mihomo') throw Error(tr('仅可重启订阅代理'));
  await external.refreshNodeRoute(s.runtime, line);
  if (s.closed || closing.has(id)) throw Error(tr('容器正在停止'));
  // Block all requests first. Embedded sessions can move to a fresh local
  // port. Never fall back to the Mac network if the new core fails.
  await suspend(id);
  await stopMihomoForEnv(id);
  try {
    const socksPort = await startMihomoForEnv(id, line.sourceId, line.nodeName, line.rawYaml, {
      proxyInterface: line.proxyInterface,
      onRoute: routeStatus(id),
      onUnexpectedExit: () => offline(s),
    });
    if (s.closed || closing.has(id)) throw Error(tr('容器正在停止'));
    await prepareSession(s.env, 'socks5://127.0.0.1:' + socksPort);
    if (!isMihomoRunning(id)) throw Error(tr('代理已停止'));
    s.proxy.socksPort = s.runtime.proxyPort = socksPort;
    s.runtime.proxyInterface = line.proxyInterface;
    s.runtime.boundInterface = boundInterface(id);
    s.runtime.proxyIssue = undefined;
    s.notify(id, s.runtime);
    update(s);
    const t = tabOf(s);
    if (t?.error) void visit(s, t, t.url);
    return s.runtime;
  } catch (e) {
    offline(s);
    await stopMihomoForEnv(id);
    throw e;
  }
}
export function closeEnv(id: string) {
  if (closing.has(id)) return closing.get(id)!;
  const job = (async () => {
    if (pending.has(id)) await pending.get(id)?.catch(() => {});
    if (restarts.has(id)) await restarts.get(id)?.catch(() => {});
    const s = opened.get(id);
    if (!s) {
      external.closeEnv(id);
      return;
    }
    if (active === id) await front(undefined, false);
    persist(s);
    s.closed = true;
    clearTimeout(s.timer);
    opened.delete(id);
    await stopWebWorkers(s.tabs.find((t) => tabAlive(t) && t.wc.debugger.isAttached())?.wc);
    s.tabs.forEach(retire);
    await suspend(id);
    await stopMihomoForEnv(id);
    send('preview', { id, image: '' });
    s.notify(id, { envId: id, running: false });
  })().finally(() => closing.delete(id));
  closing.set(id, job);
  return job;
}
export async function removeEnvProfile(id: string) {
  await dispose(id);
  return external.removeEnvProfile(id);
}
export async function closeAll() {
  await Promise.allSettled([...pending.values(), ...restarts.values()]);
  await Promise.allSettled([...opened.keys()].map(closeEnv));
  await Promise.allSettled([...closing.values()]);
  external.closeAll();
}

export function keyHandler(e: any, i: any) {
  if (i.type !== 'keyDown' || i.isComposing) return;
  const key = i.code;
  if (i.meta && i.shift && key === 'KeyW') return;
  let cmd: string | undefined;
  if (i.alt && key === 'KeyS' && !i.meta && !i.control) cmd = 'overview';
  else if (i.meta && !i.alt && !i.control) {
    const map: any = {
      KeyK: 'search',
      Comma: 'settings',
      KeyW: 'close',
      KeyT: i.shift ? 'reopen' : 'new',
      KeyL: 'address',
      KeyR: 'reload',
      KeyF: 'find',
      KeyN: 'create',
      KeyD: 'bookmark',
      KeyB: 'sidebar',
      KeyY: 'history',
      KeyJ: 'downloads',
      BracketLeft: 'back',
      BracketRight: 'forward',
      Equal: 'zoomIn',
      Minus: 'zoomOut',
      Digit0: 'zoomReset',
      KeyP: 'print',
    };
    cmd = map[key];
    if (/^Digit[1-9]$/.test(key)) cmd = 'tab-' + key.slice(-1);
  } else if (i.control && key === 'Tab') cmd = i.shift ? 'previous' : 'next';
  else if (key === 'Escape' && findBar) cmd = 'dismiss';
  if (!cmd) return;
  if (!active && !['overview', 'settings', 'search', 'create'].includes(cmd)) return;
  e.preventDefault();
  if (i.isAutoRepeat && !['zoomIn', 'zoomOut'].includes(cmd)) return;
  if (cmd === 'overview') {
    if (active && !obscured) void overview();
    else send('shortcut', 'resume');
    return;
  }
  if (cmd === 'address' || cmd === 'search' || cmd === 'find') shellWindow().webContents.focus();
  send('shortcut', cmd);
}
function showExtensionMenu(s: Container, t: Tab, anchor: { x?: number; y?: number }) {
  const win = shellWindow(),
    w = win.getContentSize()[0],
    x = Math.round(Number(anchor.x) || w - 48),
    y = Math.round(Number(anchor.y) || 48);
  const rows = extensions(s.env.id).filter((item) => item.enabled && item.loaded);
  const live = () => current() === s && currentTab() === t && !s.closed && !obscured;

  const items: Electron.MenuItemConstructorOptions[] = rows.map((item) => ({
    label: item.name,
    enabled: !!(item.popup || item.options),
    click: () => {
      if (!live()) return;
      try {
        makeTab(s, extensionUrl(s.env.id, item.id));
      } catch {
        send('shortcut', 'extensions');
      }
    },
  }));
  if (items.length) items.push({ type: 'separator' });
  items.push({
    label: tr('管理扩展…'),
    click: () => {
      if (live()) send('shortcut', 'extensions');
    },
  });
  Menu.buildFromTemplate(items).popup({
    window: win,
    x: Math.max(0, Math.min(w - 155, x - 154)),
    y: Math.min(80, Math.max(40, y + 5)),
  });
}

export function registerSpaces() {
  trustedHandle('spaces:command', async (_, name: string, data: any = {}) => {
    if (name === 'init')
      return {
        active,
        spaces: [...opened.values()].map(packet),
        uiLocale: uiLocale(),
        coreUpdate: coreUpdates.state,
        version: app.getVersion(),
        engine: process.versions.chrome,
        sharedStartupReady: await sharedStartupReady(),
        release: process.versions.electron,
      };
    if (name === 'nodeInterfaces') return interfaceOptions();
    if (name === 'probeActiveNode') {
      const runtime = getAllRuntimes()[data.id];
      if (
        runtime?.proxyMode !== 'mihomo' ||
        !runtime.running ||
        runtime.proxyNodeId !== data.nodeId ||
        !isMihomoRunning(data.id) ||
        (runtime.proxyInterface && !boundInterface(data.id))
      )
        throw Error(tr('当前代理不可用，请检查节点连接'));
      return probeEnvNode(data.id);
    }
    if (name === 'library') return library(data.action);
    if (name === 'dashboard') return dashboard(data);
    if (name === 'regionHints') {
      const items = listNodes().map(({ id, server }) => ({ id, server }));
      if (typeof data.manual === 'string' && data.manual.length <= 300)
        items.push({ id: '@manual', server: data.manual });
      return localHints(items);
    }
    if (name === 'licenses') {
      return require('electron').shell.openPath(path.join(process.resourcesPath, 'Licenses'));
    }
    if (name === 'overview') return overview();
    if (name === 'theme') {
      nativeTheme.themeSource = ['light', 'dark'].includes(data) ? data : 'system';
      return;
    }
    if (name === 'frameReady') {
      canCapture = !!active && !obscured && active === data.spaceId;
      return;
    }
    if (name === 'layout') {
      obscured = !!data.obscured;
      if (obscured) canCapture = false;
      findBar = !!data.find;
      collapsed = !!data.collapsed;
      layout();
      if (obscured || findBar) shellWindow().webContents.focus();
      return;
    }
    if (name === 'pickChrome') {
      const r = await dialog.showOpenDialog(shellWindow(), {
        title: tr('选择 Chrome 或 Chromium 应用'),
        properties: ['openFile'],
        filters: [{ name: tr('macOS 应用'), extensions: ['app'] }],
      });
      if (!r.canceled) {
        const base = r.filePaths[0];
        const target = path.join(base, 'Contents', 'MacOS', path.basename(base, '.app'));
        if (fs.existsSync(target)) return target;
        throw Error(tr('无法定位浏览器可执行文件，请手动填写'));
      }
      return '';
    }
    if (name === 'extLibrary') return catalogView();
    if (name === 'copyExtId') {
      clipboard.writeText(findCandidate(data.ext).id);
      return true;
    }
    if (name === 'extImport') return importCandidate();
    if (name === 'extLibraryEdit') {
      editCatalog(data.action, data.ext, data.enabled);
      return catalogView();
    }
    if (name === 'listExt') {
      if (!getEnv(data.id)) throw Error(tr('容器不存在'));
      return extensions(data.id);
    }
    if (name === 'editExt') {
      const sp = opened.get(data.id);
      await editExtensions(data.id, data.action, data.ext, sp?.session);
      if (sp) update(sp);
      return extensions(data.id);
    }
    const s = current();
    if (!s || (data.spaceId && data.spaceId !== s.env.id)) return;
    const t = tabOf(s);
    if (!t || !tabAlive(t)) return;
    const wc = t.wc;
    if (name === 'extensionsMenu' && !obscured && !full) {
      showExtensionMenu(s, t, data);
      return;
    }
    if (name === 'switch') {
      const target = s.tabs.find((v) => v.id === data.id);
      if (target) select(s, target);
    }
    if (name === 'new') makeTab(s, data.url ? address(data.url) : '');
    if (name === 'navigate') {
      const u = address(data.url);
      if (u) void visit(s, t, u);
    }
    if (name === 'reopen') makeTab(s, s.recent.shift() || '');
    if (name === 'close') {
      const target = data.id ? s.tabs.find((v) => v.id === data.id) : t;
      if (target) closeTab(s, target);
    }
    if (name === 'home') makeTab(s);
    if (name === 'back' && wc.navigationHistory.canGoBack()) wc.navigationHistory.goBack();
    if (name === 'forward' && wc.navigationHistory.canGoForward()) wc.navigationHistory.goForward();
    if (name === 'stop') {
      wc.stop();
      t.loading = false;
    }
    if (name === 'reload') {
      if (t.error) void visit(s, t, t.url);
      else if (!t.home) wc.reload();
    }
    if (name === 'print' && !t.home) wc.print({});
    if (name === 'focus' && t.view.getVisible()) wc.focus();
    if (name === 'shellFocus') shellWindow().webContents.focus();
    if (name === 'find') {
      if (data.text)
        wc.findInPage(data.text, { forward: data.forward !== false, findNext: !!data.again });
      else wc.stopFindInPage('clearSelection');
    }
    if (name === 'zoom')
      wc.setZoomFactor(data.by ? Math.min(3, Math.max(0.3, wc.getZoomFactor() + Number(data.by))) : 1);
    if (name === 'mute') {
      const target = s.tabs.find((v) => v.id === data.id) ?? t;
      target.wc.setAudioMuted(!target.wc.isAudioMuted());
    }
    if (name === 'bookmark' && webUrl(t.url)) {
      const found = s.saved.bookmarks.some((x: any) => x.url === t.url);
      if (found) s.saved.bookmarks = s.saved.bookmarks.filter((x: any) => x.url !== t.url);
      else s.saved.bookmarks.unshift({ title: t.title || t.url, url: t.url });
    }
    if (name === 'unbookmark')
      s.saved.bookmarks = s.saved.bookmarks.filter((x: any) => x.url !== data.url);
    if (name === 'history') return s.saved.history;
    if (name === 'clearHistory') {
      s.saved.history = [];
      persist(s);
      return [];
    }
    if (name === 'downloads') return downloadList(s.env.id);
    if (name === 'download') downloadAction(s.env.id, data.key, data.action);
    if (name === 'extension') {
      makeTab(s, extensionUrl(s.env.id, data.ext, data.options));
    }
    if (name === 'move') {
      const from = s.tabs.findIndex((v) => v.id === data.from),
        to = s.tabs.findIndex((v) => v.id === data.to);
      if (from >= 0 && to >= 0) s.tabs.splice(to, 0, s.tabs.splice(from, 1)[0]);
    }
    update(s);
  });
}
