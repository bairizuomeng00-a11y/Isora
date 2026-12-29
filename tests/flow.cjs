const fs = require('node:fs'),
  path = require('node:path');
module.exports = async ({ app, win, ui, webContents, run, api, cmd, wait, dir, home, assert, dialog }) => {
  const ask = JSON.stringify;
  const until = async (fn, note) => {
    for (let i = 0; i < 60; i++) {
      const val = await fn();
      if (val) return val;
      await wait(90);
    }
    throw Error('Timed out: ' + note);
  };
  const selector = (sel) => until(() => run('!!document.querySelector(' + ask(sel) + ')'), sel);
  const click = async (sel) => {
    await selector(sel);
    await run('document.querySelector(' + ask(sel) + ').click()');
    await wait(145);
  };
  const text = async (label) => {
    const ok = await run(
      '(()=>{const b=[...document.querySelectorAll("button")].find(el=>el.textContent.trim()===' +
        ask(label) +
        ');if(b){b.click();return true}})()',
    );
    if (!ok) throw Error(label + ' missing');
    await wait(170);
  };
  const fill = async (sel, v) => {
    await selector(sel);
    await run(
      '(()=>{const el=document.querySelector(' +
        ask(sel) +
        ');Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),"value").set.call(el,' +
        ask(v) +
        ');el.dispatchEvent(new Event("input",{bubbles:true}))})()',
    );
    await wait(80);
  };
  const visible = () => win.contentView.children.filter((c) => c.getVisible());
  const show = async (id) => {
    await api('envLaunch', id);
    await selector('.browser');
    await wait(200);
  };
  const stage = async () => {
    const info = await cmd('init');
    return info.spaces.find((s) => s.id === info.active);
  };
  const tab = async () => {
    const s = await stage();
    return s?.tabs.find((v) => v.id === s.selected);
  };
  const visit = async (url) => {
    await cmd('navigate', { url });
    await until(async () => {
      const t = await tab();
      return !t.loading && t.url === url && t.title === 'Local QA';
    }, url);
    await wait(110);
  };
  const key = async (w, keyCode, modifiers = ['meta']) => {
    w.sendInputEvent({ type: 'keyDown', keyCode, modifiers });
    w.sendInputEvent({ type: 'keyUp', keyCode, modifiers });
    await wait(250);
  };
  const checkBounds = async () => {
    assert.equal(visible().length, 1);
    const bounds = visible()[0].getBounds();
    const expected = await run(
      '(()=>{const {x,y,width,height}=document.querySelector(".underlay").getBoundingClientRect();return {x,y,width,height}})()',
    );
    assert.deepEqual(bounds, expected);
  };
  await click('[data-nav="more"]');
  await click('[data-nav="proxy"]');
  await click('[data-action="addSub"]');
  await fill('#sub-links', home + 'sub');
  await click('[data-action="confirmSub"]');
  await selector('td[title="QA-A"]');
  const [source] = await api('proxySources');
  const nodes = await api('proxyNodes', source.id);
  await api('proxyRefreshSource', source.id);
  assert.deepEqual(
    (await api('proxyNodes', source.id)).map((n) => n.id),
    nodes.map((n) => n.id),
  );
  const proxyFile = path.join(dir, 'Example.yaml');
  fs.writeFileSync(proxyFile, 'proxies:\n  - {name: QA-C, type: http, server: 127.0.0.1, port: 39472}\n');
  const pick = dialog.showOpenDialog;
  dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [proxyFile] });
  await click('[data-action="importFile"]');
  const yaml = (await api('proxySources')).find((item) => item.name === 'Example');
  assert.equal(yaml.nodeCount, 1);
  dialog.showOpenDialog = pick;
  console.log('PASS subscription UI, refresh and local YAML');
  await click('[data-nav="spaces"]');
  await click('[data-action="create"]');
  await fill('#envName', 'QA Flow');
  await click('.covers button:nth-child(3)');
  await click('.go-row');
  await click('.pick-method button:nth-child(2)');
  await click('.pick-nodes button:nth-child(2)');
  await click('[data-action="save"]');
  const envs = await api('envList');
  const e = envs.find((e) => e.name === 'QA Flow'),
    id = e.id;
  assert.equal(e.cover, 2);
  assert.equal(e.proxyNodeId, nodes[1].id);
  await click('[title="批量选择"]');
  await click('.multi input');
  await text('开启');
  await until(async () => Object.keys(await api('envStatusAll')).length === 3, 'three spaces');
  assert.equal((await cmd('init')).active, '');
  assert.equal(visible().length, 0);
  await click('[data-id="' + id + '"] .cover');
  await selector('#startSearch');
  await fill('#startSearch', home);
  await click('.omni button');
  await selector('.underlay');
  await until(async () => !(await tab()).loading, 'load');
  await checkBounds();
  assert.equal((await tab()).back, false);
  const guest = visible()[0].webContents;
  assert.equal(guest.getURL(), home);
  assert.equal(win.contentView.children.length, 3);
  assert.equal(
    new Set(win.contentView.children.map((c) => c.webContents.session.getStoragePath())).size,
    3,
  );
  console.log(
    'PASS new space, three background launches, one foreground, home navigation, no blank back entry',
  );
  await key(guest, 'L');
  assert.equal(await run('document.activeElement.id'), 'address');
  await fill('#address', home + 'A');
  await run('document.querySelector(".address").requestSubmit()');
  await until(async () => (await tab()).url === home + 'A' && !(await tab()).loading, 'address submit');
  await click('[title="后退"]');
  await until(async () => (await tab()).url === home, 'back');
  await click('[title="前进"]');
  await until(async () => (await tab()).url === home + 'A', 'forward');
  await click('[title="添加书签"]');
  assert.equal((await stage()).bookmarks.length, 1);
  await key(guest, 'F');
  await selector('#finder');
  await checkBounds();
  await fill('#finder', 'Local');
  await until(
    () => run('document.querySelector(".finder small").textContent.includes("1 / 1")'),
    'find text',
  );
  await key(ui, 'Escape', []);
  await checkBounds();
  await click('[title^="收起侧栏"]');
  await checkBounds();
  win.setContentSize(972, 641);
  await wait(260);
  await checkBounds();
  await click('[title="展开侧栏"]');
  await checkBounds();
  await click('[title="更多浏览选项"]');
  assert.equal(visible().length, 0);
  await click('[title="放大"]');
  assert.equal((await tab()).zoom, 110);
  await click('.dialog [title="恢复实际大小"]');
  await click('.dialog .menu-item:nth-child(2)');
  await selector('#startSearch');
  assert.equal((await stage()).tabs.length, 2);
  assert.equal(visible().length, 0);
  await key(ui, 'W');
  await checkBounds();
  await key(guest, 'S', ['alt']);
  await selector('.overview');
  assert.equal(visible().length, 0);
  await selector('.snapshot-page');
  await key(ui, 'S', ['alt']);
  await selector('.browser');
  await checkBounds();
  console.log('PASS keyboard, find, history, tab controls, resize, menus, overview snapshot and return');
  const ext = (await cmd('editExt', { id, action: 'add' }))[0];
  await cmd('extension', { ext: ext.id });
  await until(async () => visible()[0]?.webContents.getURL().startsWith('chrome-extension://'), 'popup');
  await wait(300);
  assert.equal(
    await visible()[0].webContents.executeJavaScript('document.body.textContent.trim()'),
    'Extension Panel',
  );
  await cmd('close');
  await api('envUpdate', id, { proxyMode: '', proxySourceId: '', proxyNodeId: '' });
  assert.equal((await api('envStatusAll'))[id].networkLabel, 'QA-B');
  await Promise.all([api('envRestartProxy', id), api('envRestartProxy', id)]);
  await api('envRestartProxy', id);
  await cmd('new', { url: 'http://192.0.2.1/' });
  await until(async () => (await tab()).title === 'Route B', 'restarted proxy');
  await cmd('close');
  await visit(home);
  await api('scriptRun', id, 'localStorage.marker="one";true');
  await api('envClose', id);
  assert.equal(visible().length, 0);
  await show(id);
  await until(async () => (await tab()).title === 'Local QA', 'space reopened');
  assert.equal((await api('envStatusAll'))[id].networkLabel, '系统网络');
  assert.deepEqual(
    (await api('scriptRun', id, '[localStorage.marker,document.querySelector("h1").innerText]')).result,
    ['one', 'Local session A'],
  );
  assert.equal((await stage()).ext[0].loaded, true);
  assert.equal((await stage()).bookmarks.length, 1);
  console.log('PASS extension popup, proxy restart, applied settings and stop/reopen data');
  await api('envClose', id);
  const dest = path.join(dir, 'data.isora');
  dialog.showSaveDialog = async () => ({ canceled: false, filePath: dest });
  dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [dest] });
  const exported = await api('envExport', [id], { includeProfile: true });
  assert.equal(exported.count, 1);
  await text('导入');
  await selector('.import-items');
  assert.ok(await run('document.querySelector(".import-items").innerText.includes("含用户数据")'));
  await fill('.import-items input', 'QA import');
  await text('确认导入');
  const copy = await until(
    async () => (await api('envList')).find((e) => e.name === 'QA import'),
    'imported config',
  );
  await selector('[data-id="' + copy.id + '"]');
  assert.notEqual(copy.id, id);
  assert.equal(copy.name, 'QA import');
  await click('[data-id="' + copy.id + '"] .cover');
  await selector('.browser');
  await until(async () => (await tab()).title === 'Local QA', 'imported state');
  assert.equal((await stage()).bookmarks.length, 1);
  assert.equal((await api('scriptRun', copy.id, 'localStorage.marker')).result, 'one');
  await api('envClose', copy.id);
  console.log('PASS .isora export & import of website data, bookmarks, tabs');
  const bad = await api('envCreate', {
    name: 'QA missing node',
    proxyMode: 'mihomo',
    proxyNodeId: 'deleted',
  });
  await assert.rejects(api('envLaunch', bad.id));
  assert.equal((await api('envStatusAll'))[bad.id], undefined);
  console.log('PASS missing node cannot launch, FLOW COMPLETE');
};
