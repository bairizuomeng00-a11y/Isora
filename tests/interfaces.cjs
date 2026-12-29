// The actual Mac adapter list is read, but every test node points to a
// loopback fixture. No TUN is installed or altered, even in the offline tests.
const fs = require('node:fs'),
  path = require('node:path'),
  yaml = require('js-yaml');
module.exports = async ({ win, ui, run, api, cmd, wait, assert, dialog, dir, home }) => {
  const el = (s) => 'document.querySelector(' + JSON.stringify(s) + ')';
  const until = async (f, what) => {
    for (let i = 0; i < 110; i++) {
      if (await f()) return;
      await wait(70);
    }
    throw Error('Missing ' + what + ' ' + (await run('document.body.innerText.slice(-220)')));
  };
  const ready = (s) => until(() => run('!!' + el(s)), s);
  const gone = (s) => until(() => run('!' + el(s)), 'dismiss ' + s);
  const click = async (s, t = 110) => {
    await ready(s);
    await run(el(s) + '.click()');
    await wait(t);
  };
  const shot = async (name) => {
    if (await run('!!' + el('.toast .icon'))) await click('.toast .icon');
    ui.sendInputEvent({ type: 'mouseMove', x: 15, y: 100 });
    await wait(300);
    const page = await win.capturePage();
    fs.writeFileSync(
      path.resolve(__dirname, '../art/route-' + name + '.png'),
      page.resize({ width: win.getContentSize()[0] }).toPNG(),
    );
    const over = await run(
      'Array.from(document.querySelectorAll(".route-choice,.route-choice button,.route-dialog,.route-trigger,.route-current,.modal-foot,.editor-pane")).filter(e=>e.clientWidth+1<e.scrollWidth||e.getBoundingClientRect().right>innerWidth||e.getBoundingClientRect().bottom>innerHeight).map(e=>e.className)',
    );
    assert.deepEqual(over, [], name + ' overflow');
    await require('./alignment.cjs')(run, name);
  };
  const theme = async (name) => {
    await click('[data-nav=settings]');
    await click('.settings-pane [title="' + name + '"]');
    await click('[data-nav=spaces]');
  };
  const size = async (w, h) => {
    win.setContentSize(w, h);
    await wait(220);
  };
  const edit = async (id, copy = false) => {
    await click('[data-id="' + id + '"] [title="' + (copy ? '复制配置' : '编辑容器') + '"]', 240);
    await click('#editor-tab-proxy', 300);
  };
  const open = async () => {
    await click('[data-action=nodeRoute]', 270);
    await ready('.route-dialog .route-scan:not(:disabled)');
  };
  const mode = async (value) => ready('.route-trigger[data-mode="' + value + '"]');
  const close = () => click('.container-editor .modal-head .icon');
  const confirm = async () => {
    await click('[data-action=useRoute]');
    await gone('.route-dialog');
  };
  const save = async () => {
    await click('[data-action=save]');
    await gone('.container-editor');
    await wait(145);
  };
  const choose = async (key) => {
    await open();
    await click('[data-route="' + key + '"]');
    await confirm();
  };
  const power = (id) => click('[data-id="' + id + '"] [data-action=startContainer]', 260);
  const status = async (id) => (await api('envStatusAll'))[id];
  const saved = async (id) => (await api('envList')).find((e) => e.id === id);
  const config = (id) => yaml.load(fs.readFileSync(path.join(dir, 'profiles', id, 'mihomo.yaml'), 'utf8'));
  const net = (await cmd('nodeInterfaces')).devices;
  if (!net.length) throw Error('This integration suite needs a Mac with an active physical network');
  const device = net[0].name;
  assert.ok(/^en\d+$/.test(device));
  assert.ok(net.every((d) => Object.keys(d).sort().join(',') === 'label,name'));
  const fixture = path.join(dir, '常用线路.yaml');
  const entries = [
    '美国 · 圣何塞',
    '美国 · 洛杉矶',
    '日本 · 东京',
    '新加坡',
    '中国香港',
    '德国 · 法兰克福',
  ];
  fs.writeFileSync(
    fixture,
    yaml.dump({
      proxies: entries.map((name, i) => ({
        name,
        type: 'http',
        server: '127.0.0.1',
        port: 39472 + (i % 2),
      })),
    }),
  );
  dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [fixture] });
  await size(1190, 800);
  await theme('浅色');
  await click('[data-action=create]', 260);
  await click('#editor-tab-proxy', 300);
  await click('.pick-method button:nth-child(2)');
  await click('[data-action=importFile]');
  await ready('.pick-nodes button');
  await click('.pick-nodes button');
  await mode('auto');
  await shot('default');
  await open();
  await click('[data-route=system]');
  assert.ok(await run(el('.route-notice') + '.innerText.includes("公网 IP")'));
  ui.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' });
  ui.sendInputEvent({ type: 'keyUp', keyCode: 'Escape' });
  await gone('.route-dialog');
  await mode('auto');
  assert.ok(await run('document.activeElement===document.querySelector(".route-trigger")'));
  await click('.pick-nodes button:nth-child(2)');
  await mode('auto');
  await choose('system');
  await mode('system');
  await click('.pick-nodes button:first-child');
  await mode('system');
  await choose('auto');
  await save();
  const e = (await api('envList')).find((e) => e.proxyInterface === 'auto');
  assert.ok(e);
  const id = e.id;
  await edit(id, true);
  await mode('auto');
  await close();
  await api('envUpdate', id, { homePage: home });
  await power(id);
  await until(async () => (await status(id))?.boundInterface === device, 'initial auto');
  const before = config(id);
  assert.equal(before.proxies[0]['interface-name'], device);
  assert.deepEqual(before.rules, ['MATCH,ISORA-SELECTED']);
  const tab = async () => (await cmd('init')).spaces.find((s) => s.id === id)?.tabs[0];
  await until(async () => (await tab())?.title === 'Local QA', 'test page');
  const original = (await tab()).id;
  await api('scriptRun', id, 'window.keep="tab still open";true');
  await edit(id);
  await mode('auto');
  await shot('editor');
  await open();
  await ready('[data-route=auto][aria-pressed=true]');
  await shot('light');
  assert.ok(await run(el('.route-current') + '.textContent.includes(' + JSON.stringify(device) + ')'));
  await click('.route-scan');
  await ready('.route-scan:not(:disabled)');
  await click('[data-route=fixed]');
  await confirm();
  await mode(device);
  await save();
  assert.equal((await saved(id)).proxyInterface, device);
  assert.equal((await status(id)).proxyInterface, device);
  assert.equal(config(id).proxies[0]['interface-name'], device);
  await api('envRestartProxy', id);
  assert.equal((await status(id)).boundInterface, device);
  assert.equal((await tab()).id, original);
  await theme('深色');
  await size(920, 610);
  await edit(id);
  await mode(device);
  await open();
  await shot('dark');
  await click('[data-route=system]');
  await confirm();
  await mode('system');
  await save();
  assert.equal((await saved(id)).proxyInterface, undefined);
  assert.equal((await status(id)).proxyInterface, undefined);
  assert.equal((await status(id)).boundInterface, undefined);
  const after = config(id);
  const expected = { ...before.proxies[0] };
  delete expected['interface-name'];
  assert.deepEqual(after.proxies, [expected]);
  assert.deepEqual(after.rules, before.rules);
  assert.equal((await tab()).id, original);
  assert.equal((await api('scriptRun', id, 'window.keep')).result, 'tab still open');
  await api('envClose', id);
  await api('envLaunch', id, false, true);
  assert.deepEqual(config(id).proxies, after.proxies);
  await api('envClose', id);
  await edit(id);
  await mode('system');
  await close();
  await edit(id, true);
  await mode('auto');
  await close();
  const batch = await api('envCreate', {
    name: '批量验证',
    count: 3,
    proxyMode: 'mihomo',
    proxySourceId: e.proxySourceId,
    proxyNodeId: e.proxyNodeId,
  });
  assert.equal(batch.length, 3);
  assert.ok(batch.every((row) => row.proxyInterface === 'auto'));
  console.log(
    'PASS interface UI auto, fixed, restore system, rerun same container, cancel, copy, batch defaults and explicit choices on node change, preserved live tab, light & dark',
  );
};
