// Only the Mac's reported device list and routes are simulated. The real
// controllers, subscription import and concurrent browser sessions run locally.
const fs = require('node:fs'),
  path = require('node:path'),
  yaml = require('js-yaml');
const os = require('node:os'),
  cp = require('node:child_process');
const actualExec = cp.execFile,
  actualNetwork = os.networkInterfaces;
let devices = ['en0', 'en1'];
let nextProbe;
exports.probe = (socket) => {
  socket.on('error', () => {});
  socket.write('HTTP/1.1 200 Connection established\r\n\r\n');
  socket.once('data', () => {
    nextProbe?.();
    nextProbe = undefined;
    socket.end('HTTP/1.1 204 No Content\r\nConnection: close\r\n\r\n');
  });
};
const report = () =>
  devices.map((dev, index) => 'default 192.0.2.1 ' + (index ? 'UGScIg' : 'UGScg') + ' ' + dev).join('\n');
exports.install = () => {
  os.networkInterfaces = () =>
    Object.fromEntries(
      [...devices, 'utun4'].map((name, i) => [
        name,
        [{ address: '192.0.2.' + (5 + i), family: 'IPv4', internal: false }],
      ]),
    );
  cp.execFile = function (file, ...args) {
    const cb = args.at(-1);
    if (file === '/usr/sbin/netstat')
      return setImmediate(cb, null, 'default link#99 UCSIg utun4\n' + report(), '');
    if (file === '/usr/sbin/networksetup')
      return setImmediate(
        cb,
        null,
        'Hardware Port: Ethernet\nDevice: en0\nHardware Port: Wi-Fi\nDevice: en1\n',
        '',
      );
    return actualExec.call(this, file, ...args);
  };
};
exports.test = async ({ api, cmd, wait, home, dir, assert }) => {
  const source = await api('proxyAddSub', home + 'sub', '测试订阅');
  const [n1, n2] = await api('proxyNodes', source.id);
  const [a, b] = await api('envList');
  const c = await api('envCreate', { name: '系统路由' });
  const available = () => cmd('nodeInterfaces');
  const saved = async (e) => (await api('envList')).find((row) => row.id === e.id);
  const launch = (e) => api('envLaunch', e.id, false, true);
  const status = async (e) => (await api('envStatusAll'))[e.id];
  const cfg = (e) => yaml.load(fs.readFileSync(path.join(dir, 'profiles', e.id, 'mihomo.yaml'), 'utf8'));
  const inspect = async (e, device, rule = 'ISORA-SELECTED') => {
    const f = cfg(e),
      runtime = await status(e);
    const controller = async (route) => {
      const r = await fetch('http://' + f['external-controller'] + route, {
        headers: { Authorization: 'Bearer ' + f.secret },
        redirect: 'error',
        signal: AbortSignal.timeout(2000),
      });
      assert.equal(r.status, 200);
      return r.json();
    };
    const p = f.proxies[0];
    assert.equal(f.proxies.length, 1);
    assert.equal(f['socks-port'], runtime.proxyPort);
    assert.equal(f['interface-name'], undefined);
    assert.equal(f.mode, 'rule');
    assert.deepEqual(f.rules, ['MATCH,' + rule]);
    assert.equal((await controller('/rules')).rules[0].proxy, rule);
    const selection = await controller('/proxies/ISORA-SELECTED');
    assert.deepEqual(selection.all, [p.name]);
    assert.equal(selection.now, p.name);
    if (rule !== 'REJECT') {
      assert.equal(runtime.boundInterface, device);
      assert.equal(p['interface-name'], device);
      assert.equal((await controller('/proxies/' + encodeURIComponent(p.name))).interface, device || '');
    } else {
      assert.equal(runtime.boundInterface, undefined);
      assert.match(runtime.proxyIssue, /暂停/);
      await assert.rejects(cmd('probeActiveNode', { id: e.id, nodeId: runtime.proxyNodeId }));
    }
  };
  const move = async (next, one, two) => {
    devices = next;
    const end = Date.now() + 8200;
    let ok = false;
    while (Date.now() < end) {
      const ra = await status(a),
        rb = await status(b);
      if (
        [ra, rb].every((r, i) =>
          [one, two][i]
            ? r.boundInterface === [one, two][i] && !r.proxyIssue
            : r.proxyIssue?.includes('暂停'),
        )
      ) {
        ok = true;
        break;
      }
      await wait(140);
    }
    if (!ok) throw Error('Network transition failed ' + JSON.stringify([await status(a), await status(b)]));
    await inspect(a, one, one ? 'ISORA-SELECTED' : 'REJECT');
    await inspect(b, two, two ? 'ISORA-SELECTED' : 'REJECT');
    await inspect(c);
    console.log(
      'PASS real Mihomo controllers after simulated network change',
      next.join(' + ') || 'offline',
      one || 'REJECT',
      two || 'REJECT',
      'system',
    );
  };
  try {
    assert.deepEqual((await available()).devices, [
      { name: 'en0', label: '以太网' },
      { name: 'en1', label: 'Wi-Fi' },
    ]);
    // Route switch while a probe is in flight invalidates the whole sweep.
    nextProbe = () => {
      devices = ['en1'];
    };
    await assert.rejects(api('proxyMeasure', [n1.id, n2.id]), /网络已切换/);
    assert.deepEqual(await api('proxyNodes', source.id), [n1, n2]);
    assert.equal(nextProbe, undefined);
    devices = ['en0', 'en1'];
    console.log('PASS link switch after binding invalidates sweep before commit');
    for (const [e, node, mode] of [
      [a, n1, 'auto'],
      [b, n2, 'en0'],
      [c, n1, ''],
    ])
      await api('envUpdate', e.id, {
        proxyMode: 'mihomo',
        proxyNodeId: node.id,
        proxySourceId: source.id,
        proxyInterface: mode,
        homePage: home,
      });
    await assert.rejects(api('envUpdate', a.id, { proxyInterface: 'utun4' }));
    assert.equal((await saved(a)).proxyInterface, 'auto');
    await Promise.all([a, b, c].map(launch));
    await inspect(a, 'en0');
    await inspect(b, 'en0');
    await inspect(c);
    const ports = async () => Promise.all([a, b, c].map(async (e) => (await status(e)).proxyPort));
    const before = await ports();
    assert.equal(new Set(before).size, 3);
    await wait(450);
    const script = async (e, js) => (await api('scriptRun', e.id, js)).result;
    await script(a, 'window.beforeChange="alive";true');
    await move(['en1'], 'en1', undefined);
    await move([], undefined, undefined);
    await assert.rejects(api('proxyMeasure', [n1.id]), /没有可用的物理网卡/);
    assert.deepEqual(await api('proxyNodes', source.id), [n1, n2]);
    await assert.rejects(api('envRestartProxy', b.id), /网卡 en0 不可用/);
    await assert.rejects(api('envRestartProxy', a.id), /没有可用的物理网卡/);
    await inspect(a, undefined, 'REJECT');
    await inspect(b, undefined, 'REJECT');
    await move(['en0', 'en1'], 'en0', 'en0');
    assert.deepEqual(await ports(), before);
    assert.equal(await script(a, 'window.beforeChange'), 'alive');
    assert.equal(await script(b, 'window.beforeChange'), undefined);
    await api('envRestartProxy', a.id);
    await inspect(a, 'en0');
    await api('envClose', a.id);
    devices = [];
    await assert.rejects(launch(a), /没有可用的物理网卡/);
    assert.equal(await status(a), undefined);
    devices = ['en1'];
    await launch(a);
    await inspect(a, 'en1');
    await api('envClose', a.id);
    await api('envUpdate', a.id, { proxyInterface: 'en0' });
    await assert.rejects(launch(a), /网卡 en0 不可用/);
    await api('envUpdate', a.id, { proxyNodeId: n2.id });
    assert.equal((await saved(a)).proxyInterface, undefined);
    await launch(a);
    await inspect(a);
    assert.deepEqual(await api('proxyNodes', source.id), [n1, n2]);
    console.log(
      'PASS network watch, stable ports, open tab state, unavailable NIC fail closed, auto on restart, selected node and subscription isolation',
    );
  } finally {
    await Promise.allSettled([a, b, c].map((e) => api('envClose', e.id)));
    os.networkInterfaces = actualNetwork;
    cp.execFile = actualExec;
  }
};
