import { tr, appTitle, setUiLocale, uiLocale, type UiLocale } from '../shared/i18n';
import brand from '../shared/brand.json';
import { useEffect, useLayoutEffect, useState, useRef, useMemo } from 'react';
import { createRoot } from 'react-dom/client';
import { AlertTriangle, CheckCircle2, X } from 'lucide-react';
import { api, cmd, C, Dialog, error, Icon, KeyHelp, Confirm } from './common';
import { Overview, Transfer } from './overview';
import { Sidebar, FolderDialog, MoveDialog } from './navigation';
import { Dashboard, SiteDetails } from './dashboard';
import { CoreDialog } from './core';
import { sourceLabels } from '../shared/subscriptions';
import { defaultWorkspace, type WorkspaceAction } from '../shared/workspaces';
import { newer, type UpdateState } from '../shared/core-update';
import { Editor } from './editor';
import { Browser, Library, BrowserMenu, Switcher } from './browser';
import { Extensions, Scripts, NodeEditor } from './tools';
import { Proxy, SourceEditor } from './subscriptions';
import { useMeasurements, type ImportDone } from './node-picker';
import type { SubscriptionPreview } from '../types';
import { Settings, RuleEditor, About } from './settings';
import './ui.css';
import './workspaces.css';
import './dashboard.css';
import './subscriptions.css';
import './regions.css';
import './english.css';

type ContainerAction = '开启中' | '进入中' | '关闭中';

function showLanguage(locale: UiLocale) {
  setUiLocale(locale);
  document.documentElement.lang = locale;
  document.title = appTitle();
}

function App() {
  const [locale, setLocale] = useState(uiLocale);
  function applyLanguage(next: UiLocale) {
    showLanguage(next);
    setLocale(next);
  }
  const [allEnvs, E] = useState<any[]>([]),
    [index, setIndex] = useState(defaultWorkspace),
    [coreUpdate, setCheck] = useState<UpdateState>(),
    [installing, setInstalling] = useState(false),
    [nodes, N] = useState<any[]>([]),
    [sources, S] = useState<any[]>([]),
    [live, R] = useState<any>({}),
    [core, M] = useState<any>(),
    [config, F] = useState<any>({});
  const workspace = index.items.find((f) => f.id === index.selectedId)!;
  const envs = useMemo(
    () => allEnvs.filter((e) => index.membership[e.id] === index.selectedId),
    [index, allEnvs],
  );
  const [active, A] = useState(''),
    [spaces, V] = useState<any>({}),
    [previews, P] = useState<any>({}),
    [info, I] = useState<any>({});
  const [page, G] = useState('spaces'),
    [section, J] = useState('general'),
    [modal, U] = useState<any>(),
    [inline, sub] = useState<any>(),
    [busy, B] = useState(new Map<string, ContainerAction>()),
    [message, T] = useState<any>(),
    [progress, setProgress] = useState(0),
    [dl, DL] = useState(0);
  const [find, setFind] = useState(false),
    [result, setResult] = useState<any>(),
    [collapsed, setCollapsed] = useState(false),
    [loaded, done] = useState(false);
  const actions = useRef(new Map<string, ContainerAction>());
  const clock = useRef<any>(null),
    latest = useRef<any>(null),
    history = useRef<string[]>([]),
    conf = useRef<any>({}),
    requests = useRef(0);
  const last = history.current.find((id) => index.membership[id] === index.selectedId);
  function remember(id: string) {
    if (history.current[0] !== id)
      history.current = [id, ...history.current.filter((value) => value !== id)];
  }
  function toast(msg: string, err = false) {
    clearTimeout(clock.current);
    T({ msg, err });
    clock.current = setTimeout(() => T(null), err ? 6000 : 2400);
  }
  const fail = (e: any) => toast(error(e), true);
  const guard = async (fn: Function) => {
    try {
      return await fn();
    } catch (e) {
      fail(e);
    }
  };
  function show(kind: string, d: any = {}) {
    U({ kind, ...d });
  }
  function close() {
    sub(null);
    U(null);
  }
  const confirm = (title: string, message: string, fn: Function, label = tr('确定'), danger = false) =>
    show('confirm', { title, message, do: fn, label, danger });
  async function refresh(action?: WorkspaceAction) {
    const id = ++requests.current;
    const [e, n, s, r] = await Promise.all([
      cmd('library', { action }),
      api.proxyNodes(),
      api.proxySources(),
      api.envStatusAll(),
    ]);
    if (id !== requests.current) return;
    E(e.envs);
    setIndex(e.index);
    N(n);
    S(s);
    R(r);
  }
  const measurements = useMeasurements(refresh, toast, fail);
  const readCore = async () => M(await api.mihomoStatus());
  async function manageWorkspace(action: WorkspaceAction) {
    if (active) await overview();
    await refresh(action);
    if (action.op === 'create') G('spaces');
    close();
  }
  const chooseWorkspace = (id: string) =>
    guard(async () => {
      if (id !== index.selectedId) await manageWorkspace({ op: 'select', id });
    });
  const saveConfig = async (data: any, msg?: string) =>
    guard(async () => {
      const previous = conf.current;
      const next = { ...previous, ...data };
      conf.current = next;
      F(next);
      if (data.theme) await cmd('theme', data.theme);
      if (data.previews === false) P({});
      try {
        await api.settingsSave(next);
      } catch (error) {
        if (conf.current === next) {
          conf.current = previous;
          F(previous);
        }
        throw error;
      }
      if (msg) toast(msg);
    });
  const saveRules = async (key: string, list: any[]) => {
    const c = await api.rulesSave({ ...conf.current, [key]: list });
    F(c);
    conf.current = c;
    toast(tr('规则已保存'));
  };
  const patch = async (e: any, data: any) =>
    guard(async () => {
      await api.envUpdate(e.id, data);
      await refresh();
    });
  // Serialize operations per container, without blocking controls on other cards.
  async function runAction(
    id: string,
    label: ContainerAction,
    action: () => Promise<void>,
    quiet = false,
  ) {
    if (actions.current.has(id)) return false;
    actions.current.set(id, label);
    B(new Map(actions.current));
    try {
      await action();
      return true;
    } catch (err) {
      if (!quiet) fail(err);
      return false;
    } finally {
      actions.current.delete(id);
      B(new Map(actions.current));
    }
  }
  const launch = (e: any, mode: 'enter' | 'background' | 'external', quiet = false) => {
    if (!e || live[e.id]?.external) {
      if (e && !quiet) toast(tr('此容器正在外部 Chrome 运行'));
      return Promise.resolve(false);
    }
    const background = mode === 'background';
    return runAction(
      e.id,
      live[e.id] ? '进入中' : '开启中',
      async () => {
        if (!background) {
          const folder = index.membership[e.id];
          if (folder && folder !== index.selectedId) await manageWorkspace({ op: 'select', id: folder });
        }
        const r = await api.envLaunch(e.id, mode === 'external', background);
        R((v: any) => ({ ...v, [e.id]: r }));
        if (background && !quiet && !latest.current.active)
          toast(tr('已在后台开启「{0}」，点封面进入', e.name));
        if (mode === 'enter') {
          // The main process reports the active container after taking its preview.
          close();
          setFind(false);
          setCollapsed(false);
        }
      },
      quiet,
    );
  };
  const enter = (e: any, external = false) => launch(e, external ? 'external' : 'enter');
  const start = (e: any, quiet = false) => launch(e, 'background', quiet);
  const stop = (e: any) =>
    runAction(e.id, '关闭中', async () => {
      // The status event removes just this container and its preview. A global
      // refresh here could overwrite a concurrent launch on another card.
      await api.envClose(e.id);
      toast(tr('已关闭「{0}」，容器数据已保留', e.name));
    });
  const restart = async (e: any) =>
    guard(async () => {
      await api.envRestartProxy(e.id);
      toast(tr('代理已重启'));
    });
  const remove = (targets: any[], cb?: Function) =>
    confirm(
      targets.length === 1
        ? tr('删除「{0}」？', targets[0].name)
        : tr('删除 {0} 个容器？', targets.length),
      tr('将同时删除这些容器的登录、标签、书签和扩展数据。此操作无法撤销。'),
      async () => {
        for (const e of targets) await api.envDelete(e.id);
        await refresh();
        cb?.();
        toast(tr('已删除 {0} 个容器', targets.length));
      },
      tr('永久删除'),
      true,
    );
  async function overview() {
    close();
    if (active) {
      remember(active);
      await cmd('overview');
    }
    setFind(false);
    G('spaces');
  }
  async function go(p: string, section = 'general') {
    if (active) await overview();
    G(p);
    J(section);
  }
  const collapse = () => setCollapsed((v) => !v);
  const importSpaces = () =>
    guard(async () => {
      const preview = await api.envImportPreview();
      if (preview) {
        setProgress(0);
        show('import', { preview });
      }
    });
  const shortcut = (k: string, menuAction = false) => {
    if (k === 'dismiss') {
      setFind(false);
      setResult(null);
      cmd('find', { text: '' });
      cmd('focus');
      return;
    }
    if (inline || (modal && !menuAction)) return;
    if (k === 'extensions' && active) {
      show('extensions', { id: active });
      return;
    }
    if (k === 'newWorkspace') {
      if (active) overview().then(() => show('folder'));
      else show('folder');
      return;
    }
    if (k === 'create') {
      show('editor');
      return;
    }
    if (k === 'overview') {
      overview();
      return;
    }
    if (k === 'settings') {
      go('settings');
      return;
    }
    if (k === 'keys' || k === 'about') {
      show(k);
      return;
    }
    if (k === 'resume') {
      const e =
        envs.find((v) => v.id === last) ||
        envs.find((v) => live[v.id] && !live[v.id].external) ||
        envs[0];
      if (e) enter(e);
      else show('editor');
      return;
    }
    if (k === 'search' && !active) {
      go('spaces');
      setTimeout(() => {
        (document.querySelector('#search') as HTMLInputElement)?.select();
      }, 45);
      return;
    }
    if (!active) return;
    const s = spaces[active];
    if (k === 'search' || k === 'address') {
      cmd('shellFocus').then(() =>
        requestAnimationFrame(() => {
          const el = document.getElementById('address') as HTMLInputElement;
          el?.focus();
          el?.select();
        }),
      );
      return;
    }
    if (k === 'find') {
      if (s?.tabs.find((t: any) => t.id === s.selected)?.home) return;
      setFind(true);
      setTimeout(() => document.getElementById('finder')?.focus(), 50);
      return;
    }
    if (k === 'sidebar') {
      collapse();
      return;
    }
    if (['downloads', 'history', 'bookmarks'].includes(k)) {
      show(k);
      return;
    }
    if (k.startsWith('zoom')) {
      cmd('zoom', { by: k === 'zoomIn' ? 0.1 : k === 'zoomOut' ? -0.1 : 0 });
      return;
    }
    if (k.startsWith('tab-') || k === 'previous' || k === 'next') {
      const i = s.tabs.findIndex((t: any) => t.id === s.selected),
        n = s.tabs.length;
      const idx = k.startsWith('tab-')
        ? k === 'tab-9'
          ? n - 1
          : Number(k.slice(4)) - 1
        : (i + n + (k === 'previous' ? -1 : 1)) % n;
      if (s.tabs[idx]) cmd('switch', { id: s.tabs[idx].id });
      return;
    }
    guard(() => cmd(k));
  };
  useLayoutEffect(() => {
    const query = window.matchMedia('(prefers-color-scheme: dark)');
    const theme = () => {
      document.documentElement.dataset.theme =
        config.theme && config.theme !== 'system' ? config.theme : query.matches ? 'dark' : 'light';
    };
    theme();
    query.addEventListener('change', theme);
    return () => query.removeEventListener('change', theme);
  }, [config.theme]);
  useLayoutEffect(() => {
    if (!active) return;
    cmd('layout', { obscured: !!(modal || inline), find, collapsed });
    if (modal || inline) return;
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => cmd('frameReady', { spaceId: active }));
    });
    return () => cancelAnimationFrame(frame);
  }, [active, !!modal, !!inline, find, collapsed]);
  useEffect(() => {
    const unsubscribe = api.listen((kind: string, d: any) => {
      if (kind === 'uiLocale') {
        applyLanguage(d);
        T(null);
      } else if (kind === 'front') {
        A(d);
        if (d) {
          remember(d);
          const ix = latest.current.index,
            folder = ix.membership[d];
          if (folder && folder !== ix.selectedId) void refresh({ op: 'select', id: folder });
        } else G('spaces');
        setFind(false);
      } else if (kind === 'space') V((v: any) => ({ ...v, [d.id]: d }));
      else if (kind === 'preview')
        P((v: any) => ({ ...v, [d.id]: d.image && conf.current.previews !== false ? d : undefined }));
      else if (kind === 'coreUpdate') setCheck(d);
      else if (kind === 'shortcut') latest.current.shortcut(d);
      else if (kind === 'found') setResult(d);
    });
    api.onEnvStatusUpdate((id: string, r: any) => {
      R((v: any) => {
        const next = { ...v };
        if (r.running) next[id] = r;
        else delete next[id];
        return next;
      });
      if (!r.running) {
        V((v: any) => {
          const next = { ...v };
          delete next[id];
          return next;
        });
        P((v: any) => {
          const next = { ...v };
          delete next[id];
          return next;
        });
      }
    });
    api.onEnvTransferProgress((v: any) => setProgress(v.percent));
    api.onMihomoProgress(DL);
    const keyboard = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape' && !ev.isComposing) {
        const v = latest.current;
        if (document.querySelector('.dialog[aria-busy="true"]')) return;
        if (v.inline) {
          sub(null);
          return;
        }
        if (v.modal) {
          if (v.modal.kind === 'core' && v.installing) return;
          if (v.modal.preview) api.envImportCancel(v.modal.preview.token);
          close();
        }
      }
    };
    document.addEventListener('keydown', keyboard);
    const errors = (ev: PromiseRejectionEvent) => {
      ev.preventDefault();
      fail(ev.reason);
    };
    window.addEventListener('unhandledrejection', errors);
    (async () => {
      const [c, i] = await Promise.all([api.settingsGet(), cmd('init'), refresh(), readCore()]);
      applyLanguage(i.uiLocale);
      F(c);
      conf.current = c;
      I(i);
      setCheck((v) => v || i.coreUpdate);
      V(Object.fromEntries(i.spaces.map((s: any) => [s.id, s])));
      A(i.active);
      done(true);
    })().catch(fail);
    return () => {
      unsubscribe();
      document.removeEventListener('keydown', keyboard);
      window.removeEventListener('unhandledrejection', errors);
    };
  }, []);
  const a = {
    locale,
    recent: last,
    allEnvs,
    envs,
    index,
    workspace,
    manageWorkspace,
    chooseWorkspace,
    coreUpdate,
    installing,
    setInstalling,
    hasUpdate: newer(coreUpdate?.version, core?.version),
    nodes,
    sources,
    sourceNames: useMemo(() => sourceLabels(sources), [sources, locale]),
    live,
    core,
    config,
    page,
    section,
    modal,
    inline,
    active,
    spaces,
    previews,
    progress,
    dl,
    find,
    setFind,
    result,
    setResult,
    collapsed,
    collapse,
    busy,
    loaded,
    version: info.version,
    engine: info.engine,
    sharedStartupReady: info.sharedStartupReady,
    release: info.release,
    toast,
    fail,
    guard,
    show,
    close,
    confirm,
    enter,
    start,
    stop,
    remove,
    restart,
    refresh,
    readCore,
    saveConfig,
    saveRules,
    patch,
    overview,
    go,
    importSpaces,
    ...measurements,
    inlineSub: (done: ImportDone, plan?: SubscriptionPreview) => sub({ done, plan }),
    shortcut,
  };
  latest.current = a;
  const k = modal?.kind;
  return (
    <C.Provider value={a}>
      {!loaded ? (
        <div className="splash">
          <img width={48} src="./assets/mark.png" />
          <span>{brand.english}</span>
        </div>
      ) : active ? (
        <Browser />
      ) : (
        <main className="shell">
          <Sidebar />
          <div className="content">
            <div className="drag draggable" />
            {page === 'spaces' ? (
              <Overview key={workspace.id} />
            ) : page === 'dashboard' ? (
              <Dashboard />
            ) : page === 'proxy' ? (
              <Proxy />
            ) : page === 'settings' ? (
              <Settings />
            ) : page === 'scripts' ? (
              <Scripts />
            ) : (
              <Extensions key={workspace.id} />
            )}
          </div>
        </main>
      )}
      {modal && (
        <>
          {k === 'confirm' && <Confirm data={modal} />}
          {k === 'editor' && <Editor data={modal} />}
          {k === 'folder' && <FolderDialog data={modal} />}
          {k === 'move' && <MoveDialog data={modal} />}
          {k === 'site' && <SiteDetails data={modal} />}
          {k === 'core' && <CoreDialog />}
          {k === 'source' && <SourceEditor data={modal} close={close} />}
          {k === 'node' && <NodeEditor data={modal} />}
          {(k === 'export' || k === 'import') && <Transfer data={modal} />}
          {k === 'rule' && <RuleEditor data={modal} />}
          {k === 'keys' && <KeyHelp />}
          {k === 'about' && (
            <Dialog title={tr('关于')} width={630}>
              <About />
            </Dialog>
          )}
          {k === 'extensions' && <Extensions id={modal.id} inside />}
          {k === 'switcher' && <Switcher />}
          {k === 'browserMenu' && <BrowserMenu />}
          {['downloads', 'bookmarks', 'history'].includes(k) && <Library type={k} />}
        </>
      )}
      {inline && <SourceEditor data={inline} close={() => sub(null)} />}
      {message && (
        <div
          role="status"
          className={'toast ' + (message.err ? 'bad ' : '') + (active ? 'in-browser' : '')}
        >
          {message.err ? <AlertTriangle size={17} /> : <CheckCircle2 size={17} />}
          <span>{message.msg}</span>
          <Icon title={tr('关闭提示')} icon={X} size={14} onClick={() => T(null)} />
        </div>
      )}
    </C.Provider>
  );
}
createRoot(document.getElementById('root')!).render(<App />);
