// Smoke test only the local QA copy built by tools/package.sh. No port is enabled in normal use.
import { setTimeout as wait } from 'node:timers/promises';
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import assert from 'node:assert/strict';

const testDir = fs.mkdtempSync(path.join(tmpdir(), 'IsoraQA-'));
const project = path.resolve(import.meta.dirname, '..');
const releaseVersion = JSON.parse(fs.readFileSync(path.join(project, 'package.json'), 'utf8')).version;
const brand = JSON.parse(fs.readFileSync(path.join(project, 'src/shared/brand.json'), 'utf8'));
const compatibility = JSON.parse(
  fs.readFileSync(path.join(project, 'src/shared/compatibility.json'), 'utf8'),
);
const containerIds = [];
let storedIcon;
const normalBundle = path.resolve(
  project,
  process.env.QA_BUNDLE || path.join('release', compatibility.electronName + '.app'),
  'Contents',
);
const server = createServer((req, res) => {
  res.setHeader('Content-Type', 'text/html;charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  if (req.url.startsWith('/alpha?') || req.url === '/beta') {
    return res.end(
      JSON.stringify({
        // Deliberately repeat names across providers. These are wholly synthetic fixtures.
        proxies: Array.from({ length: req.url === '/beta' ? 30 : 94 }, (_, index) => ({
          name: (req.url === '/beta' && index >= 14 ? '东京' : '美国') + ' · QA ' + (index + 1),
          type: 'http',
          port: server.address().port,
          server: '127.0.0.1',
        })),
      }),
    );
  }
  if (req.url === '/set')
    res.setHeader('Set-Cookie', 'test=one; HttpOnly; Max-Age=600; Path=/; SameSite=Lax');
  const value = req.headers.cookie?.includes('test=one') ? 'remembered' : 'new';
  res.end('<title>Spaces QA</title><h1>' + value + '</h1>');
});
let probes = 0;
server.on('connect', (req, socket) => {
  if (req.url !== 'www.gstatic.com:80') return socket.destroy();
  socket.on('error', () => {});
  socket.write('HTTP/1.1 200 Connection established\r\n\r\n');
  socket.once('data', () => {
    probes++;
    setTimeout(() => socket.end('HTTP/1.1 204 No Content\r\nConnection: close\r\n\r\n'), 15);
  });
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const origin = 'http://127.0.0.1:' + server.address().port;
async function until(f, msg, tries = 85) {
  for (let i = 0; i < tries; i++) {
    const val = await f();
    if (val) return val;
    await wait(140);
  }
  throw Error('timeout: ' + msg);
}
let initialNames;
async function check(round) {
  const legacy = !!process.env.QA_LEGACY && !round;
  const baseline = legacy ? process.env.QA_LEGACY : undefined;
  const bundle = baseline ? path.resolve(project, baseline, 'Contents') : normalBundle;
  const expected = pathToFileURL(path.join(bundle, 'Resources/app.asar/index.html')).href;
  const portFile = path.join(testDir, 'DevToolsActivePort');
  if (fs.existsSync(portFile)) fs.unlinkSync(portFile);
  const child = spawn(
    path.join(bundle, 'MacOS', baseline ? path.basename(baseline, '.app') : compatibility.electronName),
    [
      '--user-data-dir=' + testDir,
      '--remote-debugging-port=0',
      '--remote-debugging-address=127.0.0.1',
      ...(process.env.ISORA_WEB
        ? []
        : [
            '--host-resolver-rules=MAP 127.0.0.1:7897 ~NOTFOUND, MAP github.com ~NOTFOUND, MAP *.github.com ~NOTFOUND',
          ]),
    ],
    { stdio: ['ignore', 'ignore', 'pipe'] },
  );
  child.stderr.on('data', (d) => {
    const s = d.toString();
    if (!s.includes('DevTools listening')) console.log(s.slice(0, 450));
  });
  let socket;
  try {
    const port = await until(
      () => fs.existsSync(portFile) && Number.parseInt(fs.readFileSync(portFile, 'utf8')),
      'app launch',
    );
    const tabs = async () => await (await fetch('http://127.0.0.1:' + port + '/json/list')).json();
    const target = await until(async () => (await tabs()).find((t) => t.url === expected), 'test shell');
    assert(fs.existsSync(path.join(testDir, 'initialized')));
    socket = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((ok, no) => {
      socket.onopen = ok;
      socket.onerror = no;
    });
    let i = 0;
    const pending = new Map();
    socket.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (pending.has(msg.id)) {
        pending.get(msg.id)(msg);
        pending.delete(msg.id);
      }
    };
    const send = async (method, params = {}) => {
      const reply = await Promise.race([
        new Promise((ok) => {
          pending.set(++i, ok);
          socket.send(JSON.stringify({ id: i, method, params }));
        }),
        wait(44000, null, { ref: false }).then(() => {
          throw Error('timeout ' + method);
        }),
      ]);
      if (reply.error) throw Error(reply.error.message);
      return reply.result;
    };
    const run = async (expression) => {
      const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
      if (r.exceptionDetails)
        throw Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
      return r.result.value;
    };
    const api = (name, ...args) => run('window.api.' + name + '(...' + JSON.stringify(args) + ')');
    const cmd = (...args) => api('command', ...args);
    const click = (selector) => run('document.querySelector(' + JSON.stringify(selector) + ').click()');
    const ready = (selector) =>
      until(() => run('!!document.querySelector(' + JSON.stringify(selector) + ')'), selector);
    await ready('.space-card');
    const meta = await cmd('init'),
      core = await api('mihomoStatus');
    const es = await api('envList');
    assert.equal(meta.version, legacy ? '1.0.0' : releaseVersion);
    const useLanguage = async (value) => {
      await ready('#ui-language');
      await run(
        '(()=>{const sel=document.getElementById("ui-language");sel.value=' +
          JSON.stringify(value) +
          ';sel.dispatchEvent(new Event("change",{bubbles:true}))})()',
      );
      await until(
        async () =>
          (await cmd('init')).uiLocale === value &&
          (await run('document.documentElement.lang')) === value,
        'language change',
      );
      assert.equal((await api('settingsGet')).uiLanguage, value);
      assert.equal(await run('document.title'), value === 'en' ? brand.english : brand.name);
    };
    if (!round)
      initialNames =
        !baseline && meta.uiLocale === 'en'
          ? ['Personal', 'Work']
          : legacy
            ? ['个人空间', '工作空间']
            : ['个人容器', '工作容器'];
    if (!baseline) {
      assert.equal(await run('document.title'), meta.uiLocale === 'en' ? brand.english : brand.name);
      if (round && !process.env.QA_LEGACY) {
        assert.equal(meta.uiLocale, 'en');
        assert.equal((await api('settingsGet')).uiLanguage, 'en');
      }
      await click('[data-nav="settings"]');
      await ready('.settings-nav');
      await useLanguage('en');
      assert.equal(
        await run('document.querySelector("[data-nav=settings]").innerText.trim()'),
        'Settings',
      );
      await click('.settings-nav button:last-child');
      await ready('.about-title h2');
      assert.equal(await run("document.querySelector('.about-title h2').textContent"), brand.english);
      assert.equal(
        await run("document.querySelector('.about-title p').textContent"),
        'Version ' + releaseVersion + ' · macOS on Apple silicon',
      );
      await click('.settings-nav button:first-child');
      await useLanguage('zh-CN');
      console.log('PASS packaged language switch and English About', round);
      await click('.settings-nav button:last-child');
      await ready('.about-title h2');
      const title = await run("document.querySelector('.about-title h2').textContent");
      assert.equal(title, brand.name + ' ' + brand.english);
      const line = await run("document.querySelector('.about-title p').textContent");
      assert.equal(line, '版本 ' + releaseVersion + '　·　macOS Apple Silicon');
      assert.ok(
        await run("document.querySelector('.about-page').innerText.includes('MIT + NO CLAUDE')"),
      );
      assert.ok(await run("document.querySelector('.about-page').innerText.includes('二次开发')"));
      if (process.env.QA_ABOUT && !round) {
        await wait(400);
        const img = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
        fs.mkdirSync(path.join(project, '.test'), { recursive: true });
        fs.writeFileSync(
          path.join(project, '.test', 'Isora-About.png'),
          Buffer.from(img.data, 'base64'),
        );
      }
      await click('[data-nav="spaces"]');
      await ready('.space-card');
      console.log('PASS window title, About, license and upstream credit');
    }
    assert.equal(meta.engine, '156.0.8078.159');
    assert.equal(core.version, 'v1.19.36');
    assert.equal(fs.realpathSync(core.dir), fs.realpathSync(path.join(testDir, 'Mihomo')));
    assert.equal(es.length, 2);
    if (!round) containerIds.push(...es.map((e) => e.id));
    else
      assert.deepEqual(
        es.map((e) => e.id),
        containerIds,
      );
    assert.deepEqual(
      es.map((e) => e.name),
      initialNames,
    );
    if (!legacy) {
      if (!process.env.QA_LEGACY) {
        assert.deepEqual(await cmd('extLibrary'), []);
        for (const e of es) assert.deepEqual(await cmd('listExt', { id: e.id }), []);
        assert.ok(!fs.existsSync(path.join(testDir, 'Local Extensions')));
        await click('[data-nav=more]');
        await click('[data-nav=extensions]');
        await ready('[data-action=ext-import]');
        assert.ok(await run("document.body.innerText.includes('这个容器还没有扩展')"));
        assert.equal(
          await run('document.querySelectorAll("[data-candidate],[data-installed]").length'),
          0,
        );
        await click('[data-nav=spaces]');
        await ready('.space-card');
        console.log('PASS packaged empty extension library, no defaults, import accessible', round);
      }
      const index = (await cmd('library')).index;
      assert.equal(index.items.length, 1);
      assert.deepEqual(
        index.membership,
        Object.fromEntries(containerIds.map((id) => [id, index.selectedId])),
      );
      await ready('.workspace-switch');
      assert.equal(await run('document.querySelectorAll(".side-env").length'), 2);
      if (!process.env.QA_LEGACY && !round) {
        // Enforce the macOS Reduce Motion preference inside the test renderer only.
        await send('Emulation.setEmulatedMedia', {
          features: [{ name: 'prefers-reduced-motion', value: 'reduce' }],
        });
        try {
          assert.equal(
            await run(`(()=>{
            const b=document.querySelector('.space-card.tile .container-power');
            const r=b.getBoundingClientRect();
            return r.width===30 && r.width===r.height && getComputedStyle(b).borderRadius==='50%'
              && getComputedStyle(b.querySelector('path')).transitionDuration==='0s' && b.getAttribute('aria-label').startsWith('开启');
          })()`),
            true,
          );
          await click('[data-action="create"]');
          await ready('#editor-tab-general');
          const editorFrame = () =>
            run(`[...document.querySelectorAll(".container-editor, .editnav, .editnav button, .editor-pane, .modal-foot button")].map(e => {
            const {x,y,width,height} = e.getBoundingClientRect();return [x,y,width,height];
          })`);
          const fixed = await editorFrame();
          assert.equal(fixed[0][2], 670);
          for (const tab of ['proxy', 'fp', 'general']) {
            await click('#editor-tab-' + tab);
            await ready('#editor-tab-' + tab + '[aria-selected=true]');
            assert.deepEqual(await editorFrame(), fixed);
            assert.ok(
              await run(`(()=>{
              const thumb=document.querySelector('.editor-slider');
              const selected=document.querySelector('.editnav [aria-selected=true]');
              return getComputedStyle(thumb).transitionDuration === '0s' &&
                Math.abs(thumb.getBoundingClientRect().x-selected.getBoundingClientRect().x)<.05;
            })()`),
            );
          }
          await click('.container-editor .modal-head .icon');
          await until(
            () => run('!document.querySelector(".container-editor")'),
            'close container editor',
          );
          console.log('PASS packaged editor fixed geometry, reduced motion and tab positions');
        } finally {
          await send('Emulation.setEmulatedMedia', { features: [] });
        }
        // An actual user-selected file is supplied to the production file input in this throwaway profile.
        const picked = path.join(testDir, '临时 图标.jpg');
        fs.copyFileSync(path.join(project, 'assets/cover3.jpg'), picked);
        await click('[data-action="workspace"]');
        await ready('.edit-folder');
        await click('.edit-folder');
        await ready('[data-action="iconFile"]');
        await click('[data-symbol="sparkles"]');
        const { root } = await send('DOM.getDocument');
        const { nodeId } = await send('DOM.querySelector', {
          nodeId: root.nodeId,
          selector: '[data-action="iconFile"]',
        });
        await send('DOM.setFileInputFiles', { nodeId, files: [picked] });
        await ready('.crop-window');
        await click('[data-action="saveFolder"]');
        await ready('.workspace-switch img');
        storedIcon = (await cmd('library')).index.items[0].image;
        assert.ok(storedIcon?.startsWith('data:image/png;base64,'));
        assert.ok(!fs.readFileSync(path.join(testDir, 'data/workspaces.json'), 'utf8').includes(picked));
        fs.unlinkSync(picked);
        console.log('PASS packaged local image picker input, independent thumbnail saved');
      } else if (storedIcon) {
        await until(
          () => run('document.querySelector(".workspace-switch img")?.naturalWidth===128'),
          'restart without original',
        );
        assert.ok(index.items[0].image === storedIcon);
        assert.equal(index.items[0].symbol, 'sparkles');
        console.log(
          'PASS packaged avatar retained after original file removal and complete process restart',
        );
      }
      if (round) {
        const stats = await cmd('dashboard', { scope: 'current', days: 7 });
        assert.equal(stats.containers, 2);
        assert.equal(stats.bookmarks, 2);
        assert.equal(stats.tabs, 0);
        assert.ok(stats.visits >= 3);
        const local = stats.sites.find((s) => s.host === '127.0.0.1');
        assert.equal(local.sources.length, 2);
        console.log('PASS grouped IDs, persisted bookmarks, history and both previous names');
      }
    }
    if (!process.env.QA_LEGACY) {
      if (!round) {
        const preview = await api(
          'proxyPreview',
          '甲 ' + origin + '/alpha?secret=hidden\n乙 ' + origin + '/beta\n' + origin + '/beta',
        );
        assert.equal(preview.entries.length, 3);
        assert.equal(preview.entries[2].skip, '重复链接');
        assert.ok(!JSON.stringify(preview).includes('secret'));
        const imported = await api('proxyImportSelection', preview.token, [0, 1]);
        assert.equal(imported.sources.length, 2);
        assert.equal(imported.failed.length, 0);
      }
      const subs = await api('proxySources');
      assert.deepEqual(
        subs.map((s) => s.name),
        ['甲', '乙'],
      );
      const points = await api('proxyNodes');
      assert.equal(points.length, 124);
      assert.equal(points[0].name, points[94].name);
      assert.notEqual(points[0].id, points[94].id);
      // Only loopback fixtures. Exercise the automatic first assignment through a full app exit.
      if (!process.env.ISORA_WEB) {
        const adapters = (await cmd('nodeInterfaces')).devices;
        assert.ok(adapters.length > 0 && /^en\d+$/.test(adapters[0].name));
        if (!round) {
          const results = await api(
            'proxyMeasure',
            points.map((n) => n.id),
          );
          assert.deepEqual(results.failed, []);
          assert.equal(results.reachable, 124);
          assert.equal(results.skipped, 0);
          assert.equal(results.device, adapters[0].name);
          assert.equal(probes, 124);
          console.log(
            'PASS packaged verified 124 physical-interface probes via two local subscriptions',
          );
          await api('envUpdate', es[0].id, {
            proxyMode: 'mihomo',
            proxySourceId: points[0].sourceId,
            proxyNodeId: points[0].id,
          });
        } else {
          assert.ok(
            points.every((n) => n.delay >= 0 && n.delayCheckedAt && /^en\d+$/.test(n.delayInterface)),
          );
          console.log('PASS packaged all physical measurement times and interfaces persisted');
          assert.equal(es[0].proxyInterface, 'auto');
          assert.equal(es[0].proxyNodeId, points[0].id);
          assert.equal(es[1].proxyInterface, undefined);
        }
      }
      if (round) {
        await click('[data-nav="more"]');
        await ready('[data-nav="proxy"]');
        await click('[data-nav="proxy"]');
        await ready('.node-search input');
        const rowCount = () => run('document.querySelectorAll(".node-table tbody tr").length');
        assert.equal(await rowCount(), 124);
        assert.equal(await run('document.querySelector("[data-action=order]").value'), 'delay');
        await run('document.querySelector(".node-search input").focus()');
        assert.equal(await run('document.activeElement.getAttribute("aria-label")'), '节点关键词');
        await send('Input.imeSetComposition', { text: 'meiguo', selectionStart: 6, selectionEnd: 6 });
        await send('Input.insertText', { text: '美国' });
        await until(async () => (await rowCount()) === 108, 'Chinese IME committed 108 matches');
        assert.equal(await run('document.querySelector(".node-search input").value'), '美国');
        assert.equal(
          await run(
            '[...document.querySelectorAll(".node-table tbody td:first-child")].every(e=>e.textContent.includes("美国"))',
          ),
          true,
        );
        await click('[data-action="pinFilter"]');
        await ready('[data-action="pinFilter"][aria-pressed="true"]');
        await click('[data-nav="spaces"]');
        await ready('[data-action="create"]');
        await click('[data-action="create"]');
        await ready('#editor-tab-proxy');
        await click('#editor-tab-proxy');
        await ready('.pick-method button:nth-child(2)');
        await click('.pick-method button:nth-child(2)');
        await ready('.pick-nodes button');
        assert.equal(await run('document.querySelectorAll(".pick-nodes button").length'), 108);
        await click('.pick-nodes button');
        await ready('.route-trigger[data-mode="auto"]');
        if (!process.env.ISORA_WEB) {
          await click('.container-editor [data-action="measure"]');
          await ready('.container-editor [data-action="cancelMeasure"]');
          await ready('.container-editor [data-action="measure"]');
          await until(() => probes === 232, '108 selected editor nodes tested');
          console.log('PASS packaged only 108 filtered nodes measured in create editor');
        }
        await click('.container-editor [title="清空筛选"]');
        await until(
          () => run('document.querySelectorAll(".pick-nodes button").length===124'),
          'cleared filter',
        );
        await click('.container-editor .modal-head .icon');
        await until(() => run('!document.querySelector(".container-editor")'), 'close after IME check');
        console.log(
          'PASS packaged Chinese composition and commit, 124 to 108, pin in picker and clear back to 124',
        );
      }
      console.log('PASS packaged multi-link subscription import, duplicate handling and storage', round);
    } else assert.equal((await api('proxySources')).length, 0);
    console.log(
      'packaged',
      round,
      meta.version,
      meta.engine,
      core.version,
      es.map((e) => e.name),
    );
    if (legacy) {
      assert.equal(fs.existsSync(path.join(testDir, 'data', 'workspaces.json')), false);
      await click('.side-theme [title="深色"]');
      await wait(200);
    } else if (!round) {
      await click('[data-nav="settings"]');
      await ready('.settings-pane');
      await click('.settings-pane [title="深色"]');
      await click('[data-nav="spaces"]');
      await wait(200);
    }
    assert.equal(await run('document.documentElement.dataset.theme'), 'dark');
    const labels = ['remembered', 'new'];
    for (const [i, e] of es.entries()) {
      const id = e.id;
      await ready('.space-card');
      if (!legacy) {
        const card = '[data-id="' + id + '"]';
        const control = (action) => card + '[aria-busy=false] [data-action="' + action + 'Container"]';
        await ready(control('start'));
        await click(control('start'));
        await ready(control('stop'));
        assert.equal((await cmd('init')).active, '');
        const active = (await api('envStatusAll'))[id];
        assert.ok(active?.running);
        if (!process.env.QA_LEGACY && !process.env.ISORA_WEB) {
          const device = (await cmd('nodeInterfaces')).devices[0].name;
          assert.equal(active.proxyInterface, i ? undefined : 'auto');
          assert.equal(active.boundInterface, i ? undefined : device);
          if (!i) console.log('PASS packaged container-only automatic binding on launch', round);
        }
        await click(control('stop'));
        await ready(control('start'));
        assert.equal((await cmd('init')).active, '');
        assert.equal((await api('envStatusAll'))[id], undefined);
        assert.equal(
          await run(
            'document.querySelector(' + JSON.stringify(card + ' .container-state') + ').textContent',
          ),
          '已关闭',
        );
        console.log('PASS packaged start in background, stop and show start control again', i);
      }
      await click('[data-id="' + id + '"] .cover');
      await ready('.browser');
      await until(async () => (await cmd('init')).active === id, 'enter');
      if (!process.env.QA_LEGACY) {
        await ready('.browser [title="扩展"][aria-haspopup="menu"]');
        assert.deepEqual(await cmd('listExt', { id }), []);
        assert.deepEqual((await cmd('init')).spaces.find((s) => s.id === id).ext, []);
      }
      if (!round) {
        await cmd('navigate', { url: origin + (i ? '/' : '/set') });
        await until(
          async () =>
            (await cmd('init')).spaces.find((s) => s.id === id)?.tabs[0]?.title === 'Spaces QA',
          'navigation',
        );
        if (!i) {
          await cmd('navigate', { url: origin + '/' });
          await wait(240);
        }
        await cmd('bookmark');
      }
      const state = await until(async () => {
        const t = (await cmd('init')).spaces.find((s) => s.id === id);
        return t?.tabs[0].title === 'Spaces QA' && !t.tabs[0].loading && t;
      }, 'restore tab');
      assert.equal(state.bookmarks.length, 1);
      const result = await api(
        'scriptRun',
        id,
        '[document.body.innerText.trim(), typeof window.api, typeof require, document.location.href]',
      );
      assert.deepEqual(result.result, [labels[i], 'undefined', 'undefined', origin + '/']);
      await click('[data-action="overview"]');
      await ready('.space-card');
      await until(() => run('!!document.querySelector(".snapshot")'), 'preview');
    }
    assert.equal(Object.keys(await api('envStatusAll')).length, 2);
    console.log('PASS packaged', round, 'embedded tabs, login, isolation, bookmark, theme, preview');
    if (process.env.ISORA_WEB && !round) {
      await api('envLaunch', es[0].id);
      await cmd('new', { url: 'https://example.com/' });
      const page = await until(
        async () => {
          const current = (await cmd('init')).spaces[0].tabs.at(-1);
          return !current.loading && current;
        },
        'https',
        165,
      );
      assert.equal(page.error, '');
      const result = await api(
        'scriptRun',
        es[0].id,
        '[document.title, location.protocol, typeof window.api,typeof require]',
      );
      assert.deepEqual(result.result, ['Example Domain', 'https:', 'undefined', 'undefined']);
      console.log('PASS public HTTPS', result.result);
      await cmd('close');
      await cmd('overview');
    }
    if (!legacy) {
      await click('[data-nav="dashboard"]');
      await ready('.site-tr');
      assert.equal((await cmd('dashboard', { scope: 'all', days: 7 })).tabs, 2);
      if (process.env.ISORA_WEB) {
        const state = await until(
          async () => {
            const s = (await cmd('init')).coreUpdate;
            return !s.checking && s;
          },
          'automatic core check',
          290,
        );
        console.log('automatic core check', state);
        assert.ok(!state.failed && state.checkedAt && state.version, 'Mihomo official version check');
        assert.equal((await api('mihomoCheckUpdate')).version, state.version);
      }
    }
    for (const e of es) await api('envClose', e.id);
    await wait(350);
    if (!baseline && !round) {
      await click('[data-nav="settings"]');
      await ready('.settings-nav');
      await click('.settings-nav button:first-child');
      await useLanguage('en');
    }
    await Promise.race([send('Browser.close').catch(() => {}), wait(500)]);
  } finally {
    socket?.close();
    if (child.exitCode == null && child.signalCode == null) {
      await wait(500);
      if (child.exitCode == null) child.kill('SIGTERM');
    }
    await until(() => child.exitCode != null || child.signalCode != null, 'exit');
  }
}
try {
  await check(0);
  await check(1);
  console.log('PASS standalone relaunch');
} finally {
  server.close();
  console.log('QA folder', testDir);
}
