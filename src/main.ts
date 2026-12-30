import { initializeWorkerChannel } from './main/worker-channel';
import { tr, appTitle, resolveLanguage, setUiLocale, uiLocale, type UiLanguage } from './shared/i18n';
import compatibility from './shared/compatibility.json';
import { app, BrowserWindow, Menu, nativeTheme, session, screen, dialog } from 'electron';
import path from 'node:path';
import fs from 'node:fs';
import { initStore, getConfig, newId, listEnvs, saveEnv } from './main/store';
import { registerHandlers, setStatusCallback } from './main/ipc-handlers';
import { startUpdateChecks } from './main/core-updates';
import { library } from './main/workspaces';
import { bindWindow, send } from './main/trust';
import { registerSpaces, layout, overview, closeAll, keyHandler } from './main/spaces';
import { stopAllMihomo, getMihomoPath } from './main/mihomo-manager';
import { generateFingerprintWithOverride } from './main/fingerprint';
import { readJSON, saveJSON } from './main/sessions';

// App identity also selects the Chromium profile and keychain namespace.
app.setName(compatibility.electronName);
initializeWorkerChannel(app.commandLine);
app.commandLine.appendSwitch('force-webrtc-ip-handling-policy', 'disable_non_proxied_udp');
app.commandLine.appendSwitch('disable-quic');
app.commandLine.appendSwitch('disable-background-networking');
app.commandLine.appendSwitch('dns-prefetch-disable');
let main: BrowserWindow;
let ending = false,
  finished = false;
const data = app.getPath('userData');
const sizeFile = path.join(data, 'window.json');
function start() {
  const once = path.join(data, 'initialized');
  if (fs.existsSync(once)) return;
  const core = path.join(app.isPackaged ? process.resourcesPath : app.getAppPath(), 'mihomo');
  if (!fs.existsSync(getMihomoPath()) && fs.existsSync(core)) {
    fs.copyFileSync(core, getMihomoPath(), fs.constants.COPYFILE_EXCL);
    fs.chmodSync(getMihomoPath(), 0o700);
  }
  if (!listEnvs().length) {
    const ua = session.defaultSession
      .getUserAgent()
      .replace(' ' + compatibility.electronName + '/', ' Isora/')
      .replace(' ' + compatibility.electronName.replaceAll(' ', '') + '/', ' Isora/')
      .replace(/\s(?:Electron|Isora)\/[\d.]+/gi, '');
    const localZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    for (const [i, name] of [tr('个人容器'), tr('工作容器')].entries()) {
      const { fingerprint, userAgent } = generateFingerprintWithOverride({
        userAgent: ua,
        platform: 'MacIntel',
        architecture: 'arm',
        timezone: localZone,
        language: 'zh-CN',
        maxTouchPoints: 0,
        devicePixelRatio: 2,
        screenPreset: i ? '1920x1080' : '1440x900',
        hardwareConcurrency: i ? 10 : 8,
        deviceMemory: 8,
      });
      saveEnv({
        id: newId(),
        name,
        createdAt: new Date(Date.now() + i).toISOString(),
        fingerprint,
        userAgent,
        proxyMode: '',
        proxySimple: '',
        proxySourceId: '',
        proxyNodeId: '',
        notes: '',
        homePage: '',
        cover: i,
      });
    }
  }
  fs.writeFileSync(once, '1');
}
function preferredLanguage(pref?: UiLanguage) {
  return resolveLanguage(pref, app.getPreferredSystemLanguages().find(Boolean) || app.getLocale());
}

function syncLanguage(pref?: UiLanguage) {
  const next = preferredLanguage(pref);
  if (next === uiLocale()) return;
  setUiLocale(next);
  menu();
  if (main && !main.isDestroyed()) main.setTitle(appTitle());
  send('uiLocale', next);
}

function menu() {
  const item = (label: string, value: string) => ({ label, click: () => send('shortcut', value) });
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      {
        label: appTitle(),
        submenu: [
          item(tr('关于{0}', appTitle()), 'about'),
          item(tr('设置…'), 'settings'),
          { type: 'separator' },
          { role: 'services', label: tr('服务') },
          { type: 'separator' },
          { role: 'hide', label: tr('隐藏{0}', appTitle()) },
          { role: 'hideOthers', label: tr('隐藏其他应用') },
          { role: 'unhide', label: tr('显示全部') },
          { type: 'separator' },
          { role: 'quit', label: tr('退出{0}', appTitle()) },
        ],
      },
      {
        label: tr('空间'),
        submenu: [
          item(tr('空间总览      ⌥S'), 'overview'),
          item(tr('新建容器…      ⌘N'), 'create'),
          item(tr('新建空间…'), 'newWorkspace'),
          { type: 'separator' },
          item(tr('新建标签页      ⌘T'), 'new'),
          item(tr('恢复关闭的标签页'), 'reopen'),
          item(tr('关闭标签页      ⌘W'), 'close'),
          { role: 'close', label: tr('关闭窗口'), accelerator: 'Cmd+Shift+W' },
        ],
      },
      {
        label: tr('编辑'),
        submenu: [
          { role: 'undo', label: tr('撤销') },
          { role: 'redo', label: tr('重做') },
          { type: 'separator' },
          { role: 'cut', label: tr('剪切') },
          { role: 'copy', label: tr('复制') },
          { role: 'paste', label: tr('粘贴') },
          { role: 'pasteAndMatchStyle', label: tr('粘贴并匹配样式') },
          { role: 'selectAll', label: tr('全选') },
          { type: 'separator' },
          item(tr('页内查找      ⌘F'), 'find'),
        ],
      },
      {
        label: tr('显示'),
        submenu: [
          item(tr('切换边栏'), 'sidebar'),
          item(tr('刷新网页'), 'reload'),
          item(tr('放大'), 'zoomIn'),
          item(tr('缩小'), 'zoomOut'),
          item(tr('实际大小'), 'zoomReset'),
          { type: 'separator' },
          { role: 'togglefullscreen', label: tr('进入或退出全屏') },
        ],
      },
      {
        label: tr('窗口'),
        role: 'windowMenu',
        submenu: [
          { role: 'minimize', label: tr('最小化') },
          { role: 'zoom', label: tr('缩放') },
          { type: 'separator' },
          { role: 'front', label: tr('全部置于顶层') },
        ],
      },
      {
        role: 'help',
        label: tr('帮助'),
        submenu: [item(tr('快捷键'), 'keys'), item(tr('关于与开源许可'), 'about')],
      },
    ] as any),
  );
}
function createWindow() {
  const saved = readJSON(sizeFile, {});
  const area = screen.getPrimaryDisplay().workAreaSize;
  const width = Math.min(saved.width || 1320, area.width),
    height = Math.min(saved.height || 850, area.height);
  main = new BrowserWindow({
    title: appTitle(),
    width,
    height,
    minWidth: 920,
    minHeight: 610,
    show: false,
    titleBarStyle: 'hiddenInset',
    trafficLightPosition: { x: 22, y: 26 },
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#1b1c20' : '#ffffff',
    webPreferences: {
      sandbox: true,
      nodeIntegration: false,
      webviewTag: false,
      contextIsolation: true,
      webSecurity: true,
      spellcheck: false,
      preload: path.join(__dirname, 'preload.cjs'),
    },
  });
  bindWindow(main);
  main.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  main.webContents.on('will-navigate', (e) => e.preventDefault());
  main.webContents.on('will-attach-webview', (e) => e.preventDefault());
  main.webContents.on('before-input-event', keyHandler);
  main.webContents.on('render-process-gone', (_, info) => {
    if (!ending && info.reason !== 'clean-exit') {
      void overview(false);
      main.webContents.reload();
    }
  });
  main.on('resize', layout);
  main.on('leave-full-screen', layout);
  main.once('ready-to-show', () => main.show());
  main.on('close', (e) => {
    if (!ending) {
      e.preventDefault();
      overview();
      main.hide();
    }
  });
  main.loadFile(path.join(__dirname, 'index.html'));
}
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (main) {
      if (main.isMinimized()) main.restore();
      main.show();
      main.focus();
    }
  });
  app
    .whenReady()
    .then(() => {
      initStore();
      let preference = getConfig().uiLanguage;
      setUiLocale(preferredLanguage(preference));
      const cfg: any = getConfig();
      nativeTheme.themeSource = ['dark', 'light'].includes(cfg.theme) ? cfg.theme : 'system';
      session.defaultSession.setPermissionRequestHandler((_, __, cb) => cb(false));
      session.defaultSession.setPermissionCheckHandler(() => false);
      start();
      library();
      registerHandlers((saved) => {
        preference = saved.uiLanguage;
        syncLanguage(preference);
      });
      app.on('browser-window-focus', () => {
        if (!ending && preference === 'system') syncLanguage(preference);
      });
      registerSpaces();
      menu();
      setStatusCallback((id, r) => {
        if (main && !main.isDestroyed())
          main.webContents.send('env:statusUpdate', { envId: id, runtime: r });
      });
      createWindow();
      startUpdateChecks();
      app.on('activate', () => {
        if (!main || main.isDestroyed()) createWindow();
        else main.show();
      });
    })
    .catch((e) => {
      dialog.showErrorBox(tr('{0}无法启动', appTitle()), String(e));
      app.quit();
    });
  app.on('before-quit', (e) => {
    if (finished) return;
    e.preventDefault();
    if (ending) return;
    ending = true;
    if (main && !main.isDestroyed() && !main.isFullScreen() && !main.isMaximized()) {
      const [width, height] = main.getSize();
      try {
        saveJSON(sizeFile, { width, height });
      } catch {}
    }
    closeAll().finally(() => {
      stopAllMihomo();
      finished = true;
      app.quit();
    });
  });
  app.on('will-quit', stopAllMihomo);
}
