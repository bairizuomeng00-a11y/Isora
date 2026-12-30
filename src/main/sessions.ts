import { webLocales } from '../shared/web-locale';
import { listSeparator, tr } from '../shared/i18n';
import {
  app,
  session,
  dialog,
  Menu,
  clipboard,
  shell,
  systemPreferences,
  type Session,
  type WebContents,
} from 'electron';
import path from 'node:path';
import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import { shellWindow, send } from './trust';
import { getEnv } from './store';
import { findCandidate } from './extensions/library';
import { asInstalled, checkManifest, type InstalledExtension } from './extensions/manifest';
const locks = new Map<string, Session>();
export function root(id: string) {
  if (!/^[\w-]{1,64}$/.test(id)) throw Error(tr('容器标识无效'));
  return path.join(app.getPath('userData'), 'profiles', id);
}
export function profile(id: string) {
  return path.join(root(id), 'chrome_data', 'Spaces');
}
export function readJSON(p: string, fallback: any) {
  try {
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch {
    return fallback;
  }
}
export function saveJSON(p: string, v: any) {
  fs.mkdirSync(path.dirname(p), { recursive: true, mode: 0o700 });
  const tmp = p + '.' + randomUUID();
  fs.writeFileSync(tmp, JSON.stringify(v), { mode: 0o600 });
  fs.renameSync(tmp, p);
}
export function webUrl(value: string) {
  try {
    const u = new URL(value);
    return ['http:', 'https:'].includes(u.protocol) && !u.username && !u.password ? u.href : '';
  } catch {
    return '';
  }
}
export function address(input: string) {
  const v = String(input || '').trim();
  if (!v) return '';
  if (webUrl(v)) return webUrl(v);
  if (/^(localhost|\[[\da-f:]+\]|[\d.]+)(:\d+)?([/?#]|$)/i.test(v)) return webUrl('http://' + v);
  if (
    /^[a-z][a-z+.-]*:\/\//i.test(v) ||
    /^(file|about|javascript|data|blob|chrome|chrome-extension):/i.test(v)
  )
    throw Error(tr('仅可浏览 HTTP 或 HTTPS 网页'));
  if (/^[^\s/?#]+\.[^\s/?#]+(?:[/?#]|$)/u.test(v) && webUrl('https://' + v))
    return webUrl('https://' + v);
  return 'https://www.google.com/search?q=' + encodeURIComponent(v);
}
const extFile = (id: string) => path.join(root(id), 'extension-list.json');
export function extList(id: string): InstalledExtension[] {
  const file = extFile(id);
  if (!fs.existsSync(file)) return [];
  const entries = readJSON(file, null);
  if (!Array.isArray(entries)) throw Error(tr('容器扩展清单异常，未覆盖原设置'));
  return entries;
}
export function initializeExtensions(id: string, entries: InstalledExtension[]) {
  if (!entries.length) return;
  if (fs.existsSync(extFile(id))) throw Error(tr('容器已有扩展清单'));
  saveJSON(extFile(id), entries);
}
const loaded = new Map<string, Map<string, any>>();
const extFailures = new Map<string, string>();
export function extensions(id: string) {
  return extList(id).map((x) => ({
    ...x,
    loaded: !!loaded.get(id)?.has(x.id),
    error: extFailures.get(id + ':' + x.id),
    popup: !!x.popup,
  }));
}
function extensionSummary(ex: any, folder: string) {
  const m = ex.manifest;
  return {
    id: ex.id,
    name: ex.name,
    version: ex.version,
    folder,
    enabled: true,
    popup: m.action?.default_popup || m.browser_action?.default_popup || '',
    options: m.options_ui?.page || m.options_page || '',
  };
}
export async function syncExtensions(id: string, ses: Session) {
  let active = loaded.get(id);
  if (!active) {
    active = new Map();
    loaded.set(id, active);
  }
  for (const ext of extList(id)) {
    if (!ext.enabled || active.has(ext.id)) continue;
    try {
      if (ext.manifestHash) checkManifest(ext);
      const ex = await ses.extensions.loadExtension(ext.folder);
      if (ext.id !== ex.id) {
        ses.extensions.removeExtension(ex.id);
        throw Error(tr('扩展标识已改变，请重新添加'));
      }
      active.set(ex.id, ex);
      extFailures.delete(id + ':' + ex.id);
    } catch (e) {
      extFailures.set(id + ':' + ext.id, e.message);
    }
  }
}
export async function editExtensions(id: string, action: string, extId?: string, ses?: Session) {
  const env = getEnv(id);
  if (!env) throw Error(tr('容器不存在'));
  const list = extList(id);
  if (action === 'adopt') {
    const entry = findCandidate(extId);
    if (list.some((x) => x.id === entry.id)) throw Error(tr('此容器已添加该扩展'));
    const next = asInstalled(checkManifest(entry).entry);
    saveJSON(extFile(id), [...list, next]);
    if (ses) await syncExtensions(id, ses);
  } else if (action === 'add') {
    if (!ses) throw Error(tr('请先在应用内打开此容器'));
    const win = shellWindow();
    const pick = await dialog.showOpenDialog(win, {
      title: tr('选择包含 manifest.json 的已解压扩展目录'),
      properties: ['openDirectory'],
    });
    if (pick.canceled) return;
    const folder = pick.filePaths[0];
    const m = readJSON(path.join(folder, 'manifest.json'), null);
    if (!m?.name || !m?.version || ![2, 3].includes(m.manifest_version))
      throw Error(tr('所选文件夹没有有效的 Chrome 扩展清单'));
    const perms = [
      ...(m.permissions || []),
      ...(m.host_permissions || []),
      ...(m.content_scripts || []).flatMap((s: any) => s.matches || []),
    ];
    const ok = await dialog.showMessageBox(win, {
      type: 'question',
      message: tr('在「{0}」载入 {1}？', env.name, m.name),
      detail: tr(
        '只加载可信扩展。下次会从此目录重新载入，请勿移动。\n\n{0}\n\n请求的权限或网站\n{1}',
        folder,
        [...new Set(perms)].join(listSeparator()).slice(0, 640) || tr('无'),
      ),
      buttons: [tr('取消'), tr('载入扩展')],
      defaultId: 0,
      cancelId: 0,
    });
    if (ok.response !== 1) return;
    const ex = await ses.extensions.loadExtension(folder);
    const next = extensionSummary(ex, folder);
    extFailures.delete(id + ':' + ex.id);
    loaded.get(id)?.set(ex.id, ex);
    saveJSON(extFile(id), [...extList(id).filter((e) => e.id !== ex.id), next]);
  } else {
    const ext = list.find((e) => e.id === extId);
    if (!ext) throw Error(tr('找不到扩展'));
    if (action === 'toggle') ext.enabled = !ext.enabled;
    else if (action !== 'remove') throw Error(tr('无效的容器扩展操作'));
    if (action === 'remove' || !ext.enabled) {
      const ss = ses || locks.get(id);
      if (ss && loaded.get(id)?.has(ext.id)) ss.extensions.removeExtension(ext.id);
      loaded.get(id)?.delete(ext.id);
      extFailures.delete(id + ':' + ext.id);
    }
    saveJSON(
      extFile(id),
      list.filter((e) => action !== 'remove' || e !== ext),
    );
    if (ses) await syncExtensions(id, ses);
  }
}
export function extensionUrl(id: string, extId: string, options = false) {
  const e = extList(id).find((v) => v.id === extId && v.enabled);
  if (!e || !loaded.get(id)?.has(e.id)) throw Error(tr('扩展未载入'));
  const part = options ? e.options : e.popup || e.options;
  if (!part) throw Error(tr('此扩展没有独立界面'));
  const url = new URL(part, 'chrome-extension://' + e.id + '/');
  if (url.protocol !== 'chrome-extension:' || url.hostname !== e.id) throw Error(tr('扩展页面地址无效'));
  return url.href;
}
const downloads: any[] = [];
const transfers = new Map();
export const downloadList = (id: string) => downloads.filter((d) => d.id === id);
export function downloadAction(id: string, key: string, action: string) {
  const item = downloads.find((d) => d.key === key && d.id === id);
  if (!item) return;
  if (action === 'reveal' && item.file) shell.showItemInFolder(item.file);
  if (action === 'cancel') transfers.get(key)?.cancel();
}
const available = new Set<string>();
export function off(id: string) {
  available.delete(id);
}
export async function suspend(id: string) {
  off(id);
  const ses = locks.get(id);
  if (!ses) return;
  ses.flushStorageData();
  await Promise.allSettled([
    ses.cookies.flushStore(),
    ses.closeAllConnections(),
    ses.setProxy({
      mode: 'fixed_servers',
      proxyRules: 'socks5://127.0.0.1:1',
      proxyBypassRules: '<-loopback>',
    }),
  ]);
}
export async function dispose(id: string) {
  const ses = locks.get(id);
  if (!ses) return;
  for (const ex of ses.extensions.getAllExtensions()) ses.extensions.removeExtension(ex.id);
  await ses.clearStorageData();
  locks.delete(id);
  loaded.delete(id);
}
export async function prepareSession(env: any, proxyServer?: string) {
  const id = env.id;
  let ses = locks.get(id);
  if (!ses) {
    fs.mkdirSync(profile(id), { recursive: true, mode: 0o700 });
    ses = session.fromPath(profile(id));
    locks.set(id, ses);
    const grants = new Set<string>();
    const permitted = new Set([
      'media',
      'geolocation',
      'notifications',
      'clipboard-read',
      'pointerLock',
      'midi',
      'fullscreen',
      'speaker-selection',
      'display-capture',
    ]);
    const label = (): Record<string, string> => ({
      media: tr('麦克风或摄像头'),
      geolocation: tr('位置'),
      notifications: tr('通知'),
      'clipboard-read': tr('剪贴板'),
      pointerLock: tr('锁定鼠标'),
      midi: tr('MIDI 设备'),
      'speaker-selection': tr('音频输出'),
      'display-capture': tr('屏幕录制'),
    });
    ses.setPermissionCheckHandler((_wc, p, o) => p === 'fullscreen' || grants.has(o + '|' + p));
    ses.setPermissionRequestHandler(async (wc, p, cb, detail) => {
      try {
        if (
          !wc ||
          wc.isDestroyed() ||
          !available.has(id) ||
          !permitted.has(p) ||
          p === 'display-capture'
        ) {
          cb(false);
          return;
        }
        if (p === 'fullscreen') {
          cb(true);
          return;
        }
        const origin = new URL(detail.requestingUrl || wc.getURL()).origin;
        if (origin === 'null' || !origin.startsWith('https://') || !wc.isFocused()) {
          cb(false);
          return;
        }
        const token = origin + '|' + p;
        if (!grants.has(token)) {
          const choice = await dialog.showMessageBox(shellWindow(), {
            type: 'question',
            buttons: [tr('不允许'), tr('允许')],
            message: tr('允许 {0} 访问{1}？', origin, label()[p] || p),
            detail: tr('当前容器 · {0}', getEnv(id)?.name),
            defaultId: 0,
            cancelId: 0,
          });
          if (choice.response !== 1) {
            cb(false);
            return;
          }
          if (p === 'media') {
            const types = (detail as any).mediaTypes || [];
            for (const v of ['audio', 'video'])
              if (
                types.includes(v) &&
                !(await systemPreferences.askForMediaAccess(v === 'video' ? 'camera' : 'microphone'))
              ) {
                cb(false);
                return;
              }
          }
          grants.add(token);
        }
        cb(true);
      } catch {
        cb(false);
      }
    });
    ses.webRequest.onBeforeRequest((details, cb) => {
      const deny = !available.has(id) || /^(file|ftp|filesystem:file):/i.test(details.url);
      cb({ cancel: deny });
    });
    ses.on('will-download', (ev, item, wc) => {
      if (!available.has(id) || !wc || wc.isDestroyed()) {
        ev.preventDefault();
        return;
      }
      const d: any = {
        id,
        key: randomUUID(),
        name: item.getFilename(),
        state: 'progressing',
        bytes: 0,
        size: item.getTotalBytes(),
        file: '',
      };
      downloads.unshift(d);
      transfers.set(d.key, item);
      const update = () => send('downloads', { id, items: downloadList(id) });
      let last = 0;
      item.on('updated', (_, s) => {
        d.bytes = item.getReceivedBytes();
        d.size = item.getTotalBytes();
        d.state = s;
        if (Date.now() - last > 250) {
          update();
          last = Date.now();
        }
      });
      item.once('done', (_, s) => {
        d.state = s;
        d.file = item.getSavePath();
        d.bytes = item.getReceivedBytes();
        transfers.delete(d.key);
        update();
      });
      update();
    });
  }
  off(id);
  await ses.closeAllConnections();
  await ses.setProxy(
    proxyServer ? { mode: 'fixed_servers', proxyRules: proxyServer } : { mode: 'system' },
  );
  ses.setUserAgent(
    env.userAgent || session.defaultSession.getUserAgent(),
    webLocales(env.fingerprint || {}).language,
  );
  available.add(id);
  await syncExtensions(id, ses);
  return ses;
}
export function contextMenu(wc: WebContents, open: (url: string) => void) {
  wc.on('context-menu', (_, p) => {
    const menu: any[] = [];
    if (webUrl(p.linkURL))
      menu.push(
        { label: tr('在新标签页中打开'), click: () => open(p.linkURL) },
        { label: tr('复制链接地址'), click: () => clipboard.writeText(p.linkURL) },
        { type: 'separator' },
      );
    if (p.mediaType === 'image')
      menu.push(
        { label: tr('复制图像'), click: () => wc.copyImageAt(p.x, p.y) },
        ...(webUrl(p.srcURL) ? [{ label: tr('存储图像…'), click: () => wc.downloadURL(p.srcURL) }] : []),
        { type: 'separator' },
      );
    if (p.isEditable) menu.push({ role: 'cut', label: tr('剪切'), enabled: p.editFlags.canCut });
    if (p.isEditable || p.selectionText)
      menu.push({ role: 'copy', label: tr('复制'), enabled: p.editFlags.canCopy });
    if (p.isEditable)
      menu.push(
        { role: 'paste', label: tr('粘贴'), enabled: p.editFlags.canPaste },
        { role: 'selectAll', label: tr('全选') },
      );
    if (p.selectionText)
      menu.push({
        label: tr('使用 Google 搜索选中文字'),
        click: () => open('https://www.google.com/search?q=' + encodeURIComponent(p.selectionText)),
      });
    if (!menu.length)
      menu.push(
        {
          label: tr('后退'),
          enabled: wc.navigationHistory.canGoBack(),
          click: () => wc.navigationHistory.goBack(),
        },
        {
          label: tr('前进'),
          enabled: wc.navigationHistory.canGoForward(),
          click: () => wc.navigationHistory.goForward(),
        },
        { label: tr('刷新'), click: () => wc.reload() },
        { type: 'separator' },
        { label: tr('打印…'), click: () => wc.print({}) },
      );
    Menu.buildFromTemplate(menu).popup({ window: shellWindow() });
  });
}
