// Every subscription, latency endpoint and browser route is simulated on loopback.
// The production Mihomo executable and the renderer, IPC, storage, session paths are real.
const http = require('node:http');
const fs = require('node:fs');
const yaml = require('js-yaml');
const path = require('node:path');
module.exports = async ({ win, ui, run, api, cmd, wait, assert, dialog, dir }) => {
  const until = async (fn, note) => {
    for (let i = 0; i < 100; i++) {
      const out = await fn();
      if (out) return out;
      await wait(55);
    }
    throw Error('Timeout ' + note + ' / ' + (await run('document.body.innerText.slice(-290)')));
  };
  const q = JSON.stringify;
  const el = (s) => 'document.querySelector(' + q(s) + ')';
  const ready = (s) => until(() => run('!!' + el(s)), s);
  const gone = (s) => until(() => run('!' + el(s)), 'dismiss ' + s);
  const click = async (s, ms = 80) => {
    await ready(s);
    await run(el(s) + '.click()');
    await wait(ms);
  };
  const fill = async (s, value) => {
    await ready(s);
    await run(
      '(()=>{let x=' +
        el(s) +
        ';Object.getOwnPropertyDescriptor(Object.getPrototypeOf(x),"value").set.call(x,' +
        q(value) +
        ');x.dispatchEvent(new Event(x.tagName==="SELECT"?"change":"input",{bubbles:true}))})()',
    );
    await wait(75);
  };
  const shot = async (name) => {
    if (await run('!!' + el('.toast .icon'))) await click('.toast .icon');
    ui.sendInputEvent({ type: 'mouseMove', x: 15, y: 200 });
    await wait(280);
    const im = await win.capturePage();
    fs.writeFileSync(
      path.resolve(__dirname, '../art/sub-' + name + '.png'),
      im.resize({ width: win.getContentSize()[0] }).toPNG(),
    );
    await require('./alignment.cjs')(run, name);
    const over = await run(
      '[...document.querySelectorAll(".node-toolbar,.editor-sources,.sourcebar,.node-table,.table-area,.subscription-entries,.heading,.editor-pane,.pick-nodes")].filter(el=>el.scrollWidth>el.clientWidth+1).map(el=>[el.className,el.scrollWidth,el.clientWidth])',
    );
    assert.deepEqual(over, [], 'overflow in ' + name);
  };
  const rowIds = () =>
    run('[...document.querySelectorAll(".node-table tr[data-node]")].map(el=>el.dataset.node)');
  const page = async () => {
    await click('[data-nav=more]');
    await click('[data-nav=proxy]');
  };
  const back = async () => await click('[data-nav=spaces]');
  const size = async (w, h) => {
    win.setContentSize(w, h);
    await wait(190);
  };
  const scheme = async (t) => {
    await click('[data-nav=settings]');
    await click('.settings-pane [title="' + t + '"]');
  };
  const text = (s) => run(el(s) + '.innerText');
  const pending = '.dialog[aria-busy="true"]';
  const measure = async () => {
    await click('[data-action=measure]');
    await ready('[data-action=cancelMeasure]');
    await ready('[data-action=measure]');
    await wait(120);
  };
  if (process.env.ISORA_STAGE === 'read') {
    const list = await api('proxySources');
    assert.equal(list.length, 5);
    const envs = await api('envList');
    assert.equal(envs.length, 3);
    assert.deepEqual(
      envs.map((e) => e.proxySourceId),
      list.slice(0, 3).map((s) => s.id),
    );
    assert.deepEqual(await api('envStatusAll'), {});
    await page();
    const savedNodes = await api('proxyNodes');
    assert.equal(savedNodes.filter((n) => n.delay >= 0).length, 8);
    assert.ok(
      savedNodes
        .filter((n) => n.delay >= 0)
        .every((n) => n.delayCheckedAt && /^en\d+$/.test(n.delayInterface)),
    );
    assert.equal(await run(el('.node-search input') + '.value'), '美国');
    assert.equal((await rowIds()).length, savedNodes.filter((n) => n.name.includes('美国')).length);
    assert.equal(await run(el('[data-action=pinFilter]') + '.getAttribute("aria-pressed")'), 'true');
    console.log(
      'PASS subscriptions restored after relaunch, pinned filter, measured values and three bindings',
    );
    return;
  }
  const servers = [];
  async function listen(server) {
    servers.push(server);
    await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
    return server.address().port;
  }
  const probes = [],
    requests = [];
  const device = (await cmd('nodeInterfaces')).devices[0].name;
  const observed = [];
  let rejectProbe = false;
  let slow = false,
    breakSecond = false;
  async function proxy(route, delay) {
    const srv = http.createServer((_req, res) => res.end('Route ' + route));
    srv.on('connect', (req, socket) => {
      socket.on('error', () => {});
      const probe = req.url === 'www.gstatic.com:80';
      if (!probe && req.url !== '192.0.2.1:80') {
        socket.end('HTTP/1.1 403 Forbidden\r\n\r\n');
        return;
      }
      socket.write('HTTP/1.1 200 Connection established\r\n\r\n');
      socket.once('data', async () => {
        if (probe) {
          const corePath = path.join(dir, 'Mihomo');
          const temp = fs.readdirSync(corePath).filter((x) => x.startsWith('measure-'));
          if (temp.length === 1) {
            const config = yaml.load(fs.readFileSync(path.join(corePath, temp[0], 'config.yaml'), 'utf8'));
            observed.push(
              !config['interface-name'] &&
                !config['socks-port'] &&
                !config.tun &&
                config.rules.join() === 'MATCH,REJECT' &&
                config.proxies.every(
                  (n) => n['interface-name'] === device && /^isora-probe-\d+$/.test(n.name),
                ),
            );
          }
          probes.push(route);
          await wait(slow ? 450 : delay);
          if (!socket.destroyed)
            socket.end(
              'HTTP/1.1 ' +
                (rejectProbe ? '403 Forbidden' : '204 No Content') +
                '\r\nConnection: close\r\n\r\n',
            );
        } else
          socket.end(
            'HTTP/1.1 200 OK\r\nContent-Type: text/html;charset=utf-8\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n<title>Route ' +
              route +
              '</title>Route ' +
              route,
          );
      });
    });
    return listen(srv);
  }
  const [aPort, bPort, cPort, dPort] = await Promise.all([
    proxy('A', 148),
    proxy('B', 39),
    proxy('C', 91),
    proxy('D', 68),
  ]);
  const def = (name, port) => ({ type: 'http', name, port, server: '127.0.0.1' });
  const sub1 = [
    def('美国 · 洛杉矶 01', aPort),
    def('日本 · 东京', dPort),
    def('美国 · 西雅图', cPort),
    def('加拿大 · 温哥华', dPort),
  ];
  const sub2 = [
    def('美国 · 洛杉矶 01', bPort),
    def('美国 · 纽约', dPort),
    def('美国 · 芝加哥', aPort),
    def('新加坡', cPort),
  ];
  const base =
    'http://127.0.0.1:' +
    (await listen(
      http.createServer((req, res) => {
        const key = req.url.split('?')[0];
        requests.push(key);
        if (key === '/fail' || (key === '/two' && breakSecond)) {
          res.writeHead(503);
          res.end('unavailable');
          return;
        }
        if (key === '/one') res.end(JSON.stringify({ proxies: sub1 }));
        else if (key === '/two') res.end(JSON.stringify({ proxies: sub2 }));
        else if (key === '/three') res.end(JSON.stringify({ proxies: [def('美国 · 波士顿', cPort)] }));
        else res.end('bad config');
      }),
    ));
  const file = path.join(dir, '我的订阅.txt');
  const first = base + '/one?a=private-credential-1',
    second = base + '/two?a=private-credential-2';
  fs.writeFileSync(
    file,
    '\uFEFF# example\r\n北岸线路 ' +
      first +
      '\r\n云海网络 ' +
      second +
      '\r\n' +
      second +
      '\r\n不是链接\r\n测试来源 ' +
      base +
      '/fail\r\n不导入 ' +
      base +
      '/other',
  );
  const prev = dialog.showOpenDialog;
  dialog.showOpenDialog = async (_win, opts) => {
    assert.ok(opts.properties.includes('multiSelections'));
    assert.ok(opts.filters[0].extensions.includes('txt'));
    return { canceled: false, filePaths: [file] };
  };
  try {
    await size(1320, 850);
    await page();
    await click('[data-action=importFile]');
    await ready('.subscription-entries');
    assert.equal(await run('document.querySelectorAll(".import-entry").length'), 6);
    assert.equal(await run('document.querySelectorAll(".import-entry input:checked").length'), 4);
    assert.ok(!(await text('.dialog')).includes('private-credential'));
    assert.equal(requests.length, 0);
    await click('.import-entry:last-child input');
    await shot('import');
    await click('[data-action=importSelected]');
    await ready('[data-action=dismissImport]');
    assert.match(await text('.dialog'), /2 个订阅 · 1 个失败/);
    assert.ok(!(await text('.dialog')).includes('private-credential'));
    assert.deepEqual(requests.slice().sort(), ['/fail', '/one', '/two']);
    await click('[data-action=dismissImport]');
    const sources = await api('proxySources');
    assert.deepEqual(
      sources.map((s) => s.name),
      ['北岸线路', '云海网络'],
    );
    const original = await api('proxyNodes');
    assert.equal(original.length, 8);
    assert.deepEqual(
      await rowIds(),
      original.map((n) => n.id),
    );
    const [a, b] = await api('envList');
    const nodeA = original[0],
      nodeB = original[4];
    console.log('PASS subscriptions file preview, line dedupe, excluded items, redaction, partial errors');
    const filter = '.node-search input';
    await fill(filter, '美国');
    assert.equal((await rowIds()).length, 5);
    assert.equal(await text('[data-action=measure]'), '筛选测速');
    await measure();
    const measured = await api('proxyNodes');
    console.log(
      'probe results',
      probes,
      measured.map((n) => n.delay),
    );
    assert.equal(probes.length, 5);
    assert.ok(
      measured
        .filter((n) => n.delay >= 0)
        .every((n) => n.delayInterface === device && n.delayCheckedAt > 0),
    );
    assert.equal(
      await run('document.querySelectorAll(".node-time[data-interface=' + device + ']").length'),
      5,
    );
    assert.deepEqual(
      measured.map((n) => n.rawYaml),
      original.map((n) => n.rawYaml),
    );
    assert.ok(measured.filter((n) => n.name.includes('美国')).every((n) => n.delay >= 0));
    assert.ok(measured.filter((n) => !n.name.includes('美国')).every((n) => n.delay === undefined));
    const faster = measured.find((n) => n.id === nodeB.id),
      slower = measured.find((n) => n.id === nodeA.id);
    assert.ok(faster.delay < slower.delay);
    const expected = measured
      .filter((n) => n.delay >= 0)
      .sort((x, y) => x.delay - y.delay)
      .map((n) => n.id);
    assert.deepEqual(await rowIds(), expected);
    await fill('[data-action=source]', sources[0].id);
    assert.equal((await rowIds()).length, 2);
    await fill('[data-action=source]', '');
    await fill(filter, '美国，东京');
    assert.equal((await rowIds()).length, 6);
    await fill(filter, '127.0.0.1');
    assert.equal((await rowIds()).length, 0);
    await fill('[aria-label="筛选字段"]', 'any');
    assert.equal((await rowIds()).length, 8);
    await fill('[aria-label="筛选字段"]', 'name');
    await fill(filter, '美国');
    await click('[data-action=pinFilter]');
    await shot('filter');
    console.log('PASS subscriptions scoped delay order, exact name filtering, comma matches and pin');
    await back();
    const proxyTab = '#editor-tab-proxy',
      choose = '.pick-method button:nth-child(2)';
    const edit = async (e) => {
      await click('[data-id="' + e.id + '"] [title="编辑容器"]');
      await click(proxyTab, 270);
      await click(choose);
    };
    for (const [env, node] of [
      [a, nodeA],
      [b, nodeB],
    ]) {
      await edit(env);
      assert.equal(await run(el(filter) + '.value'), '美国');
      assert.deepEqual(
        await run('[...document.querySelectorAll(".pick-nodes button")].map(x=>x.dataset.node)'),
        expected,
      );
      await click('.pick-nodes [data-node="' + node.id + '"]');
      if (env.id === a.id) await shot('picker');
      await click('[data-action=save]');
      await gone('.container-editor');
      const saved = (await api('envList')).find((e) => e.id === env.id);
      assert.deepEqual([saved.proxySourceId, saved.proxyNodeId], [node.sourceId, node.id]);
      assert.equal(saved.proxyInterface, 'auto');
      await api('envUpdate', env.id, { homePage: 'http://192.0.2.1/' });
    }
    await run('[...document.querySelectorAll("[data-action=startContainer]")].forEach(el=>el.click())');
    const route = async (e, t) =>
      until(async () => {
        const s = (await cmd('init')).spaces.find((s) => s.id === e.id);
        return s?.tabs[0]?.title === 'Route ' + t;
      }, 'route ' + t);
    await route(a, 'A');
    await route(b, 'B');
    const state = await api('envStatusAll');
    assert.notEqual(state[a.id].proxyPort, state[b.id].proxyPort);
    assert.equal(state[a.id].proxySourceId, sources[0].id);
    assert.equal(state[b.id].proxySourceId, sources[1].id);
    assert.equal((await cmd('init')).active, '');
    await page();
    assert.match(await text('.source-usage'), /2 个订阅使用中/);
    await shot('active');
    await click('[title="清空筛选"]');
    await measure();
    assert.equal(probes.length, 13);
    assert.equal(observed.length, 13);
    assert.ok(observed.every(Boolean));
    assert.ok(
      (await api('proxyNodes')).every(
        (n) => n.delayInterface === device && n.delayCheckedAt > 0 && n.delay >= 0,
      ),
    );
    const row = '.node-table tr[data-node="' + nodeA.id + '"] ';
    const single = async () => {
      await click(row + '[data-action=measureOne]', 10);
      await ready('[data-action=cancelMeasure]');
      await ready('[data-action=measure]');
      await wait(100);
    };
    rejectProbe = true;
    await single();
    assert.equal((await api('proxyNodes')).find((n) => n.id === nodeA.id).delay, -1);
    assert.equal(await text(row + '.node-time'), '未通过');
    rejectProbe = false;
    await single();
    assert.ok((await api('proxyNodes')).find((n) => n.id === nodeA.id).delay >= 0);
    assert.ok((await run(el(row + '.node-time') + '.title')).includes(device));
    assert.equal(observed.length, 15);
    assert.ok(observed.every(Boolean));
    console.log(
      'PASS physical interface on single, filtered and all probes, 403 excluded and 204 accepted',
    );
    await route(a, 'A');
    await route(b, 'B');
    await shot('all');
    console.log(
      'PASS subscriptions simultaneous two different sources with identical node names, distinct HTTP page responses and ports',
    );
    breakSecond = true;
    const saved = await api('proxyNodes');
    await click('[data-action=refreshSource]');
    await ready('.import-warning');
    assert.match(await text('.import-warning'), /云海网络/);
    assert.deepEqual(await api('proxyNodes'), saved);
    await click('.import-warning button');
    breakSecond = false;
    await fill('[data-action=source]', sources[0].id);
    await click('[title="编辑订阅源"]');
    await fill('#sub-links', base + '/fail');
    await click('[data-action=confirmSub]');
    await gone(pending);
    assert.equal((await api('proxySources'))[0].url, first);
    assert.deepEqual(await api('proxyNodes'), saved);
    await click('.dialog .modal-head .icon');
    await fill('[data-action=source]', '');
    slow = true;
    await click('[data-action=measure]');
    await ready('[data-action=cancelMeasure]');
    await click('[data-action=cancelMeasure]');
    await ready('[data-action=measure]');
    slow = false;
    assert.deepEqual(await api('proxyNodes'), saved);
    assert.ok(!fs.readdirSync(path.join(dir, 'Mihomo')).some((x) => x.startsWith('measure-')));
    await route(a, 'A');
    await route(b, 'B');
    await size(920, 610);
    await scheme('深色');
    await page();
    await shot('dark');
    await back();
    await click('[data-id="' + a.id + '"] [data-action=stopContainer]');
    await until(async () => !(await api('envStatusAll'))[a.id], 'stop A');
    assert.equal((await api('envStatusAll'))[b.id].proxyPort, state[b.id].proxyPort);
    await route(b, 'B');
    await edit(a);
    await fill('[data-action=source]', '');
    await fill(filter, '美国');
    await shot('small-picker');
    await click('.container-editor .modal-head .icon');
    await page();
    await click('[data-action=addSub]');
    await fill(
      '#sub-links',
      '北岸线路 ' + first + '\n湖光网络 ' + base + '/three?token=private-credential',
    );
    await click('[data-action=confirmSub]');
    await ready('.subscription-entries');
    assert.match(await text('.dialog'), /已添加/);
    await click('[data-action=importSelected]');
    await gone('.dialog');
    assert.equal((await api('proxySources')).length, 3);
    assert.match(await text('.source-usage'), /1 个订阅使用中/);
    console.log(
      'PASS subscriptions cancel, keep existing links and latency on refresh or edit failure, multi-line paste and compact dark layout',
    );
    const local = path.join(dir, 'Example.yaml'),
      more = path.join(dir, 'Additional.json');
    fs.writeFileSync(local, JSON.stringify({ proxies: [def('QA-4', aPort)] }));
    fs.writeFileSync(
      more,
      JSON.stringify({ subscriptions: [{ name: '远程', url: base + '/one?ref=extra' }] }),
    );
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [local, more] });
    await click('[data-action=importFile]');
    await ready('.subscription-entries');
    await click('[data-action=importSelected]');
    await gone('.dialog');
    const again = await api('proxySources');
    assert.equal(again.length, 5);
    assert.equal(again[3].type, 'file');
    assert.equal(again[4].type, 'subscription');
    assert.equal((await api('proxyNodes')).length, 14);
    const third = (await api('proxyNodes', again[2].id))[0];
    const c = await api('envCreate', {
      name: '第三容器',
      proxyMode: 'mihomo',
      proxyNodeId: third.id,
      proxySourceId: third.sourceId,
      homePage: 'http://192.0.2.1/',
    });
    await Promise.all([a, c].map((env) => api('envLaunch', env.id, false, true)));
    await Promise.all([route(a, 'A'), route(b, 'B'), route(c, 'C')]);
    const all = Object.values(await api('envStatusAll'));
    assert.equal(new Set(all.map((r) => r.proxyPort)).size, 3);
    assert.equal(new Set(all.map((r) => r.proxySourceId)).size, 3);
    assert.match(await text('.source-usage'), /3 个订阅使用中/);
    await fill(filter, '美国');
    await click('[data-action=pinFilter]');
    await Promise.all([a, b, c].map((env) => api('envClose', env.id)));
    console.log('PASS three live sources and three distinct browser routes at once');
    console.log('PASS subscriptions complete: remote files and local YAML imported in one selection');
  } finally {
    for (const srv of servers) {
      srv.closeAllConnections();
      srv.close();
    }
    dialog.showOpenDialog = prev;
  }
};
