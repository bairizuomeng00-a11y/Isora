// Test the application with user-imported fixtures, in isolated profiles.
const fs = require('node:fs'),
  path = require('node:path'),
  { execFileSync } = require('node:child_process');
module.exports = async ({ win, run, cmd, api, wait, assert, dir, dialog }) => {
  const sample = 'dkfedhlgnlgdghcfhldgjknemeggnncn';
  const list = (e) => cmd('listExt', { id: e.id });
  const catalog = () => cmd('extLibrary');
  const choose = (e, action, id = sample) => cmd('editExt', { action, id: e.id, ext: id });
  const until = async (f, note) => {
    for (let i = 0; i < 105; i++) {
      const value = await f();
      if (value) return value;
      await wait(60);
    }
    throw Error('timeout ' + note);
  };
  const q = JSON.stringify;
  const el = (s) => 'document.querySelector(' + q(s) + ')';
  const ready = (s) => until(() => run('!!' + el(s)), s);
  const click = async (s, ms = 125) => {
    await ready(s);
    await run(el(s) + '.click()');
    await wait(ms);
  };
  const shot = async (name) => {
    await wait(335);
    await require('./alignment.cjs')(run, name);
    const image = await win.capturePage();
    fs.writeFileSync(
      path.resolve(__dirname, '../art/catalog-' + name + '.png'),
      image.resize({ width: win.getContentSize()[0] }).toPNG(),
    );
    const bad = await run(
      '[...document.querySelectorAll(".extension-tools,.extension-panel,.extension-dialog,.extension-panel .setting-row,.extension-default,.extension-installed,.extension-panel .btn")].filter(x=>x.clientWidth&&x.clientWidth+1<x.scrollWidth).map(x=>[x.className,x.clientWidth,x.scrollWidth])',
    );
    assert.deepEqual(bad, [], 'overflow in ' + name);
  };
  const open = async (e) => {
    await api('envLaunch', e.id);
    await wait(140);
    const installed = (await list(e)).find((x) => x.id === sample);
    assert.ok(installed.loaded && installed.enabled && !installed.error);
    await cmd('extension', { spaceId: e.id, ext: sample });
    return page();
  };
  const page = async (file = 'popup.html') => {
    const guest = await until(
      () =>
        win.contentView.children.find(
          (v) => v.getVisible() && v.webContents?.getURL() === 'chrome-extension://' + sample + '/' + file,
        ),
      'extension ' + file,
    );
    const wc = guest.webContents;
    await until(
      () =>
        !wc.isLoading() &&
        wc.executeJavaScript(
          file === 'popup.html' ? '!!document.getElementById("note")' : 'document.title === "Notes Settings"',
        ),
      'extension document',
    );
    assert.equal(await wc.executeJavaScript('chrome.runtime.id'), sample);
    assert.equal(
      await wc.executeJavaScript('typeof window.api + "/" + typeof require'),
      'undefined/undefined',
    );
    return wc;
  };
  const all = await api('envList');
  if (process.env.ISORA_STAGE === 'read') {
    const lib = await catalog();
    assert.equal(lib.length, 1);
    assert.equal(lib[0].id, sample);
    assert.equal(lib[0].defaultEnabled, true);
    assert.equal((await list(all[0])).find((x) => x.id === sample).enabled, false);
    assert.equal((await list(all[1])).length, 0);
    const old = all.find((x) => x.name === '自动-001');
    const wc = await open(old);
    assert.equal(await wc.executeJavaScript('localStorage.note'), 'A');
    assert.equal(await wc.executeJavaScript('document.querySelector("#note").value'), 'A');
    await api('envClose', old.id);
    const fresh = await api('envCreate', { name: '重启新建' });
    assert.ok((await list(fresh)).some((x) => x.id === sample && x.enabled));
    await open(fresh);
    await api('envClose', fresh.id);
    await cmd('extLibraryEdit', { action: 'remove', ext: sample });
    assert.deepEqual(await catalog(), []);
    const created = await api('envCreate', { name: '无候选' });
    assert.deepEqual(await list(created), []);
    await open(fresh);
    await api('envClose', fresh.id);
    console.log(
      'PASS extension library restart, defaults, opt-out and data persistence, removal leaves installed profiles intact',
    );
    return;
  }
  const [a, b] = all;
  assert.deepEqual(await catalog(), []);
  assert.deepEqual(await list(a), []);
  assert.deepEqual(await list(b), []);
  await click('[data-nav=more]');
  await click('[data-nav=extensions]');
  await ready('[data-action=ext-import]');
  assert.equal(await run('document.querySelectorAll("[data-candidate],[data-installed]").length'), 0);
  assert.ok(await run("document.body.innerText.includes('这个容器还没有扩展')"));
  await click('.extension-tools [title="扩展库"]');
  assert.ok(await run("document.body.innerText.includes('扩展库还是空的')"));
  await shot('empty');
  const temp = path.join(dir, 'Notes');
  fs.cpSync(path.join(__dirname, 'sample'), temp, { recursive: true });
  dialog.showOpenDialog = async (_, opts) => {
    assert.ok(opts.properties.includes('openDirectory') && opts.properties.includes('openFile'));
    return { canceled: false, filePaths: [temp] };
  };
  dialog.showMessageBox = async (_, opts) => {
    assert.ok(opts.message.includes('Isora Test Notes') && opts.detail.includes('无'));
    return { response: 1 };
  };
  await click('[data-action=ext-import]');
  await until(async () => (await catalog()).length === 1, 'imported sample');
  fs.rmSync(temp, { recursive: true });
  const initial = await catalog();
  assert.equal(initial.length, 1);
  assert.equal(initial[0].id, sample);
  assert.equal(initial[0].defaultEnabled, false);
  assert.match(initial[0].icon, /^data:image\/png;base64,/);
  assert.deepEqual(initial[0].permissions, []);
  assert.deepEqual(await list(a), []);
  await click('.extension-tools [title="容器扩展"]');
  const item = '[data-candidate="' + sample + '"]';
  const installed = '[data-installed="' + sample + '"]';
  await ready(item);
  await click(item + ' [data-action=ext-use]');
  await ready(installed);
  assert.equal((await list(a))[0].enabled, true);
  assert.deepEqual(await list(b), []);
  await shot('container');
  await click('.extension-tools [title="扩展库"]');
  await click(item + ' [role=switch]');
  assert.equal((await catalog())[0].defaultEnabled, true);
  await shot('library');
  await click('.extension-tools [title="容器扩展"]');
  await click(installed + ' [data-action=ext-open]', 350);
  await page();
  await cmd('extension', { spaceId: a.id, ext: sample, options: true });
  await page('options.html');
  await cmd('close');
  await page();
  const menu = await require('./extension-menu.cjs')(click);
  assert.deepEqual(menu.filter(Boolean), ['Isora Test Notes', '管理扩展…']);
  console.log('PASS empty library, confirmed import, standard toolbar menu, popup and options');
  await ready('.extension-dialog');
  const geometry = () =>
    run(
      '(()=>{const r=document.querySelector(".extension-dialog").getBoundingClientRect();return [r.x,r.y,r.width,r.height]})()',
    );
  await shot('inside');
  const bounds = await geometry();
  await click('.extension-tools [title="扩展库"]', 300);
  assert.deepEqual(await geometry(), bounds);
  await shot('inside-library');
  await click('.extension-dialog .modal-head .icon');
  await click('[data-action=overview]');
  await api('envClose', a.id);
  await choose(a, 'toggle');
  assert.equal((await list(a))[0].enabled, false);
  const batch = await api('envCreate', { name: '自动', count: 3 });
  for (const e of batch) assert.ok((await list(e)).some((x) => x.id === sample && x.enabled));
  await cmd('extLibraryEdit', { action: 'default', ext: sample, enabled: false });
  const off = await api('envCreate', { name: '手动启用' });
  assert.deepEqual(await list(off), []);
  assert.ok((await list(batch[0]))[0].enabled);
  await cmd('extLibraryEdit', { action: 'default', ext: sample, enabled: true });
  const wcA = await open(batch[0]);
  await wcA.executeJavaScript(
    'document.querySelector("#note").value="A";document.querySelector("#note").dispatchEvent(new Event("input"));true',
  );
  const wcB = await open(batch[1]);
  assert.equal(await wcB.executeJavaScript('localStorage.note'), undefined);
  await wcB.executeJavaScript('localStorage.note="B";true');
  assert.equal(await wcA.executeJavaScript('localStorage.note'), 'A');
  await api('envClose', batch[0].id);
  await api('envClose', batch[1].id);
  console.log(
    'PASS extension library five scenarios, new defaults, installed toggles, cross-container storage isolation, popup and dialog size',
  );
  const zip = path.join(dir, 'Example.zip');
  const fixture = path.join(dir, 'Example');
  fs.cpSync(path.join(__dirname, 'addon'), fixture, { recursive: true });
  execFileSync('/usr/bin/zip', ['-q', '-r', zip, 'Example'], { cwd: dir });
  let approved = false,
    filename = zip;
  dialog.showOpenDialog = async (_, opts) => {
    assert.ok(opts.properties.includes('openDirectory') && opts.properties.includes('openFile'));
    return { canceled: false, filePaths: [filename] };
  };
  dialog.showMessageBox = async (_, opts) => {
    assert.ok(opts.detail.includes('storage') && opts.detail.includes('http://127.0.0.1/*'));
    return { response: approved ? 1 : 0 };
  };
  assert.equal(await cmd('extImport'), undefined);
  assert.equal((await catalog()).length, 1);
  assert.ok(!fs.readdirSync(path.join(dir, 'Local Extensions')).some((n) => n.startsWith('.import-')));
  approved = true;
  await click('[data-nav=settings]');
  await click('.settings-pane [title="深色"]');
  win.setContentSize(920, 610);
  await wait(200);
  await click('[data-nav=more]');
  await click('[data-nav=extensions]');
  await click('[data-action=ext-import]');
  await ready('.extension-tools[data-view="library"]');
  const added = (await catalog()).find((x) => x.id !== sample);
  assert.ok(added?.available && !added.defaultEnabled);
  await shot('small-dark');
  await assert.rejects(cmd('extImport'), /已有/);
  fs.unlinkSync(zip);
  const next = await choose(off, 'adopt', added.id);
  assert.ok(next.find((x) => x.id === added.id)?.enabled);
  await api('envLaunch', off.id);
  const instance = (await list(off)).find((x) => x.id === added.id);
  assert.ok(instance?.loaded, instance?.error);
  await cmd('extension', { spaceId: off.id, ext: added.id });
  await until(
    () =>
      win.contentView.children.some(
        (v) => v.getVisible() && v.webContents.getURL() === 'chrome-extension://' + added.id + '/popup.html',
      ),
    'keyless action',
  );
  await cmd('extLibraryEdit', { action: 'remove', ext: added.id });
  filename = fixture;
  const again = await cmd('extImport');
  assert.equal(again.id, added.id);
  await choose(off, 'remove', added.id);
  await choose(off, 'adopt', sample);
  assert.ok((await list(off))[0]?.loaded);
  await choose(off, 'toggle');
  assert.ok(!(await list(off))[0].loaded);
  await choose(off, 'toggle');
  assert.ok((await list(off))[0].loaded);
  await api('envClose', off.id);
  await cmd('extLibraryEdit', { action: 'remove', ext: added.id });
  console.log(
    'PASS ZIP and folder import, cancel, portable activation after ZIP removal, repeat import, live adoption, toggles and narrow dark layout',
  );
};
