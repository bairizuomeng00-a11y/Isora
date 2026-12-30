const { app, BrowserWindow, dialog, webContents } = require('electron'),
  http = require('node:http'),
  fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict'),
  { setTimeout: wait } = require('node:timers/promises');
const dir = path.resolve(__dirname, '../.test', process.env.ISORA_SET || 'session'),
  testPort = process.env.ISORA_WEB_LOCALE ? 39461 : 39471,
  home = 'http://127.0.0.1:' + testPort + '/';
fs.mkdirSync(dir, { recursive: true });
if (!/^[A-Za-z0-9_-]+$/.test(process.env.ISORA_SET || 'session')) throw Error('Invalid test set');
app.setPath('userData', dir);
app.setPath('sessionData', dir);
app.setName('Isora QA');
// Keep language-dependent fixtures deterministic on testers' Macs.
if (process.env.ISORA_LOCALE === 'write') require('./locale.cjs').seed(dir);
const nativeLanguages = app.getPreferredSystemLanguages.bind(app);
let osLanguage = process.env.ISORA_LOCALE === 'write' ? 'en-GB' : 'zh-Hans-CN';
if (process.env.ISORA_LOCALE !== 'native') app.getPreferredSystemLanguages = () => [osLanguage];
const server = http
  .createServer((req, res) => {
    if (process.env.ISORA_WEB_LOCALE && req.url.startsWith('/locale/'))
      return require('./locale-site.cjs').serve(req, res);
    console.log('Request', req.url);
    res.setHeader('Cache-Control', 'no-store');
    if (req.url === '/to-github') {
      res.writeHead(302, { Location: 'https://raw.githubusercontent.com/fixture/path/sample.yaml' });
      return res.end();
    }
    if (req.url === '/sub')
      return res.end(
        'proxies:\n  - {name: QA-A, type: http, server: 127.0.0.1, port: ' +
          (testPort + 1) +
          '}\n  - {name: QA-B, type: http, server: 127.0.0.1, port: ' +
          (testPort + 2) +
          '}\n',
      );
    if (/^\/[AB]$/.test(req.url))
      res.setHeader(
        'Set-Cookie',
        'MSQA=' + req.url[1] + '; HttpOnly; Path=/; Max-Age=3600; SameSite=Lax',
      );
    res.setHeader('Content-Type', 'text/html;charset=utf-8');
    const u = req.headers.cookie?.match(/MSQA=(\w)/)?.[1] || '-';
    res.end(
      '<title>Local QA</title><h1>Local session ' +
        u +
        '</h1><a target="_blank" href="/child">child</a><style>body{font:24px system-ui;margin:50px;background:#eff2ff;color:#27365f}</style>',
    );
  })
  .listen(testPort, '127.0.0.1');
for (const [i, x] of ['A', 'B'].entries()) {
  const proxy = http.createServer((req, res) => {
    res.end('Route ' + x);
  });
  proxy.on('connect', (req, s, head) => {
    if (
      process.env.ISORA_WEB_LOCALE === 'network' &&
      require('./locale-network.cjs').tunnel(req, s, head, x)
    )
      return;
    if (process.env.ISORA_NETWORK && req.url === 'www.gstatic.com:80')
      return require('./route-network.cjs').probe(s);
    if (req.url !== '192.0.2.1:80') {
      s.end('HTTP/1.1 403 Forbidden\r\n\r\n');
      return;
    }
    s.write('HTTP/1.1 200 Connection established\r\n\r\n');
    s.once('data', () =>
      s.end(
        'HTTP/1.1 200 OK\r\nContent-Type: text/html\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n<title>Route ' +
          x +
          '</title>Route ' +
          x,
      ),
    );
  });
  proxy.listen(testPort + 1 + i, '127.0.0.1');
}
fs.mkdirSync(path.join(dir, 'Mihomo'), { recursive: true });
fs.copyFileSync(
  path.join(__dirname, '../dist/mihomo'),
  path.join(dir, 'Mihomo/mihomo'),
  fs.constants.COPYFILE_FICLONE,
);
dialog.showErrorBox = (title, msg) => {
  console.log('ERROR', title, msg);
  app.exit(1);
};
dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path.join(__dirname, 'addon')] });
dialog.showMessageBox = async () => ({ response: 1 });
let failed = false;
app.on('will-quit', () => {
  if (failed) process.exitCode = 1;
});
const timeout = setTimeout(() => {
  failed = true;
  console.error('TIMEOUT');
  console.log(webContents.getAllWebContents().map((w) => [w.getURL(), w.getTitle(), w.isLoading()]));
  app.quit();
}, 52000);
app.on('web-contents-created', (_, wc) => {
  wc.on('console-message', (m) => {
    if (m.level === 'error') console.log('Console:', m.message.slice(0, 450));
  });
});
// Avoid live release requests in local UI suites. The packaged build uses the real endpoint.
const { session, net } = require('electron');
const { EventEmitter } = require('node:events');
const releaseCheck = {
  requests: 0,
  api: 0,
  version: process.env.ISORA_UPDATE || 'v1.19.36',
  fail: false,
  interruptions: 0,
  routes: [],
};
app.whenReady().then(() => {
  // A legacy release may have used a different, in-memory partition prefix.
  const baseline = process.env.ISORA_STAGE === 'legacy' && process.env.QA_LEGACY;
  const prefix = baseline
    ? require(path.resolve(baseline, 'Contents/Resources/app.asar/package.json')).name.split('-')[0]
    : 'isora';
  const primary = session.fromPartition(prefix + '-github', { cache: false });
  const secondary = session.fromPartition(prefix + '-github-socks5', { cache: false });
  async function route(isolated, url) {
    assert.ok(isolated === primary || isolated === secondary);
    assert.notEqual(isolated, session.defaultSession);
    assert.equal(isolated.getStoragePath(), null);
    const expected = (isolated === primary ? 'PROXY ' : 'SOCKS5 ') + '127.0.0.1:7897';
    assert.equal(await isolated.resolveProxy(url), expected);
    assert.equal(
      await isolated.resolveProxy('https://release-assets.githubusercontent.com/fixture'),
      expected,
    );
    return expected;
  }
  const originalRequest = net.request.bind(net);
  net.request = function (opts) {
    if (opts?.url !== 'https://github.com/MetaCubeX/mihomo/releases/latest')
      return originalRequest(opts);
    const req = new EventEmitter();
    req.setHeader = () => {};
    req.abort = () => {};
    req.end = async () => {
      assert.equal(opts.credentials, 'omit');
      assert.equal(opts.method, 'HEAD');
      assert.equal(opts.redirect, 'manual');
      releaseCheck.requests++;
      releaseCheck.routes.push(await route(opts.session, opts.url));
      await wait(85);
      if (releaseCheck.interruptions > 0) {
        releaseCheck.interruptions--;
        req.emit('error', new Error('net::ERR_CONNECTION_CLOSED'));
      } else if (releaseCheck.fail) req.emit('response', { statusCode: 503, on: () => {} });
      else
        req.emit(
          'redirect',
          302,
          'HEAD',
          'https://github.com/MetaCubeX/mihomo/releases/tag/' + releaseCheck.version,
          {},
        );
    };
    return req;
  };
  for (const isolated of [primary, secondary])
    isolated.fetch = async (url, opts) => {
      await route(isolated, url);
      assert.equal(opts.credentials, 'omit');
      assert.equal(opts.cache, 'no-store');
      if (url === 'https://raw.githubusercontent.com/fixture/path/sample.yaml') {
        releaseCheck.subscriptions = (releaseCheck.subscriptions || 0) + 1;
        return new Response(
          'proxies:\n  - {name: QA-GitHub, type: http, server: 127.0.0.1, port: 39472}\n',
        );
      }
      if (url === 'https://api.github.com/repositories/1245876585/releases/latest') {
        return new Response(
          JSON.stringify({ tag_name: 'v9.0.0', html_url: 'https://github.com/fixture' }),
        );
      }
      assert.equal(url, 'https://api.github.com/repos/MetaCubeX/mihomo/releases/latest');
      releaseCheck.api++;
      return new Response('limit', { status: 403, headers: { 'x-ratelimit-remaining': '0' } });
    };
});
if (process.env.ISORA_NETWORK) require('./route-network.cjs').install();
if (process.env.QA_LEGACY && process.env.ISORA_STAGE === 'legacy') {
  require(path.resolve(process.env.QA_LEGACY, 'Contents/Resources/app.asar/main.cjs'));
} else if (process.env.QA_BUNDLE) {
  // Run the app archive with the same test sessions, mocks and fixtures.
  require(path.resolve(process.env.QA_BUNDLE, 'Contents/Resources/app.asar/main.cjs'));
} else require('../dist/main.cjs');
async function test() {
  await app.whenReady();
  await wait(650);
  const win = BrowserWindow.getAllWindows()[0],
    ui = win.webContents;
  ui.setBackgroundThrottling(false);
  const run = (js) => ui.executeJavaScript(js);
  const api = (name, ...args) => run('window.api.' + name + '(...' + JSON.stringify(args) + ')');
  const cmd = (...args) => api('command', ...args);
  if (process.env.ISORA_WEB_LOCALE === 'network') {
    return require('./locale-network.cjs').test({ cmd, api, home, dir, wait, assert });
  }
  if (process.env.ISORA_WEB_LOCALE === 'ui') {
    return require('./web-locale-ui.cjs')({ win, ui, api, run, wait, assert, dir });
  }
  if (process.env.ISORA_WEB_LOCALE) {
    return require('./web-locale.cjs')({
      app,
      win,
      ui,
      webContents,
      api,
      cmd,
      run,
      wait,
      assert,
      dir,
      home,
    });
  }
  console.log('app', app.getPath('userData'), await cmd('init'));
  if (process.env.ISORA_LOCALE) {
    await require('./locale.cjs')({
      app,
      win,
      ui,
      run,
      api,
      cmd,
      wait,
      assert,
      dir,
      home,
      nativeLanguages,
      setSystem: (value) => {
        osLanguage = value;
        app.emit('browser-window-focus', {}, win);
      },
    });
    return;
  }
  if (process.env.ISORA_EXTENSIONS) {
    await require('./extensions.cjs')({ win, ui, run, api, cmd, wait, assert, dialog, dir, home });
    return;
  }
  if (process.env.ISORA_NIC) {
    await require('./interfaces.cjs')({ win, ui, run, api, cmd, wait, assert, dialog, dir, home });
    return;
  }
  if (process.env.ISORA_NETWORK) {
    await require('./route-network.cjs').test({
      win,
      ui,
      run,
      api,
      cmd,
      wait,
      assert,
      dialog,
      dir,
      home,
    });
    return;
  }
  if (process.env.ISORA_REGIONS) {
    await require('./regions.cjs')({ win, ui, run, api, cmd, wait, assert, dialog, dir, home });
    return;
  }
  if (process.env.ISORA_SUBSCRIPTIONS) {
    await require('./subscriptions.cjs')({ win, ui, run, api, cmd, wait, assert, dialog, dir });
    return;
  }
  if (process.env.ISORA_POWER) {
    await require('./power.cjs')({ win, ui, run, api, cmd, wait, home, assert, dir });
    return;
  }
  if (process.env.ISORA_EDITOR) {
    await require('./editor.cjs')({ win, ui, run, api, wait, dir, assert, dialog });
    return;
  }
  if (process.env.ISORA_WORKSPACES) {
    await require('./workspaces.cjs')({
      app,
      win,
      ui,
      webContents,
      run,
      api,
      cmd,
      wait,
      dir,
      home,
      assert,
      releaseCheck,
    });
    return;
  }
  if (process.env.ISORA_FLOW) {
    await require('./flow.cjs')({
      app,
      win,
      ui,
      webContents,
      run,
      api,
      cmd,
      wait,
      dir,
      home,
      assert,
      dialog,
    });
    return;
  }
  if (process.env.ISORA_UI) {
    await require('./ui.cjs')({ app, win, ui, webContents, run, api, cmd, wait, dir, home, assert });
    return;
  }
  let es = await api('envList');
  const write = process.env.ISORA_STAGE !== 'read';
  if (process.env.ISORA_STAGE === 'legacy') {
    const previous = require(
      path.resolve(process.env.QA_LEGACY, 'Contents/Resources/app.asar/package.json'),
    ).version;
    if (previous === '1.0.0') assert.equal(fs.existsSync(path.join(dir, 'data/workspaces.json')), false);
    fs.writeFileSync(
      path.join(dir, 'qa-previous.json'),
      JSON.stringify({ previous, values: es.map((e) => [e.id, e.name, e.fingerprint]) }),
    );
    fs.writeFileSync(path.join(dir, 'qa-ids.json'), JSON.stringify(es.map((e) => e.id)));
  } else if (!write && fs.existsSync(path.join(dir, 'qa-ids.json'))) {
    const savedIds = JSON.parse(fs.readFileSync(path.join(dir, 'qa-ids.json')));
    assert.deepEqual(
      es.map((e) => e.id),
      savedIds,
    );
    assert.deepEqual(
      (await cmd('library')).index.membership,
      Object.fromEntries(savedIds.map((id) => [id, 'default'])),
    );
    const { previous, values } = JSON.parse(fs.readFileSync(path.join(dir, 'qa-previous.json')));
    assert.deepEqual(
      es.map((e) => [e.id, e.name, e.fingerprint]),
      values,
    );
    console.log(
      'PASS',
      previous,
      'to',
      require('../package.json').version,
      'same profile IDs, names and settings',
    );
  }
  if (write) {
    const src = await api('proxyAddSub', home + 'sub', 'Local QA');
    const nodes = await api('proxyNodes', src.id);
    console.log(
      'subscription',
      nodes.map((n) => n.name),
    );
    assert.equal(nodes.length, 2);
    for (let i = 0; i < 2; i++)
      await api('envUpdate', es[i].id, {
        proxyMode: 'mihomo',
        proxySourceId: src.id,
        proxyNodeId: nodes[i].id,
        homePage: home,
      });
  }
  const readJS =
    "(async()=>{const q=indexedDB.open('qadb',1);q.onupgradeneeded=()=>q.result.createObjectStore('q');await new Promise(ok=>q.onsuccess=ok);const tr=q.result.transaction('q','readwrite');const st=tr.objectStore('q');const x=location.pathname.slice(1);if(['A','B'].includes(x)){localStorage.id=x;st.put(x,'id')};const r=st.get('id');await new Promise(ok=>tr.oncomplete=ok);q.result.close();return [document.querySelector('h1')?.textContent,localStorage.id,r.result,document.documentElement.dataset.ext,typeof window.api,typeof window.require,Intl.DateTimeFormat().resolvedOptions().timeZone]})()";
  for (let i = 0; i < 2; i++) {
    const x = 'AB'[i],
      id = es[i].id;
    const rt = await api('envLaunch', id);
    await wait(600);
    console.log(
      'start',
      x,
      rt.proxyPort,
      (await cmd('init')).spaces.map((s) => s.tabs.map((t) => [t.title, t.error])),
    );
    if (write) {
      const r = await cmd('editExt', { id, action: 'add' });
      console.log(
        'extension',
        x,
        r.map((t) => [t.name, t.loaded]),
      );
      const initial = await api('scriptRun', id, readJS);
      console.log('fresh storage', initial.result);
      await cmd('navigate', { url: home + x });
      await wait(800);
      await api('scriptRun', id, readJS);
    }
    await cmd('navigate', { url: home });
    await wait(650);
    const page = (await api('scriptRun', id, readJS)).result;
    console.log('storage', x, page);
    assert.deepEqual(page.slice(0, 6), ['Local session ' + x, x, x, x, 'undefined', 'undefined']);
    await cmd('new', { url: 'http://192.0.2.1/' });
    await wait(800);
    const route = (await api('scriptRun', id, 'document.body.innerText')).result;
    console.log('route', route);
    assert.equal(route, 'Route ' + x);
    await cmd('close');
    await wait(200);
    if (i === 0) {
      await api('scriptRun', id, 'document.querySelector("a").click();true');
      await wait(700);
      const tabs = (await cmd('init')).spaces[0].tabs;
      console.log(
        'new window',
        tabs.map((t) => t.url),
      );
      assert.equal(tabs.length, 2);
      assert.equal(tabs[1].url, home + 'child');
      await cmd('close');
    }
    await cmd('overview');
  }
  await wait(500);
  assert.equal(BrowserWindow.getAllWindows().length, 1);
  assert.equal(Object.keys(await api('envStatusAll')).length, 2);
  for (let i = 0; i < 2; i++) {
    const id = es[i].id,
      x = 'AB'[i];
    await api('envLaunch', id);
    await wait(150);
    assert.equal((await api('scriptRun', id, 'localStorage.id')).result, x);
  }
  if (write) {
    const pre = await api('envStatusAll');
    const restarting = api('envRestartProxy', es[0].id);
    await cmd('new', { url: 'http://192.0.2.1/' });
    await wait(850);
    assert.equal((await api('scriptRun', es[1].id, 'document.body.innerText')).result, 'Route B');
    await cmd('close');
    await restarting;
    assert.equal((await api('envStatusAll'))[es[1].id].proxyPort, pre[es[1].id].proxyPort);
    await api('envLaunch', es[0].id);
    await cmd('new', { url: 'http://192.0.2.1/' });
    await wait(850);
    assert.equal((await api('scriptRun', es[0].id, 'document.body.innerText')).result, 'Route A');
    await cmd('close');
    console.log('PASS restarted A without interrupting B');
  }
  console.log('PASS', write ? 'write' : 'read', 'one native window, two live spaces');
}
test()
  .then(() => {
    clearTimeout(timeout);
    app.quit();
  })
  .catch((e) => {
    failed = true;
    console.error('FAILED', e);
    clearTimeout(timeout);
    process.exitCode = 1;
    app.quit();
  });
