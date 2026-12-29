const fs = require('node:fs');
const path = require('node:path');

module.exports = async ({ win, ui, run, api, cmd, wait, assert, dialog, dir, home }) => {
  const q = (s) => 'document.querySelector(' + JSON.stringify(s) + ')';
  const until = async (fn, why) => {
    const end = Date.now() + 8500;
    do {
      if (await fn()) return;
      await wait(70);
    } while (Date.now() < end);
    throw Error('Missing ' + why);
  };
  const ready = (s) => until(() => run('!!' + q(s)), s);
  const txt = (s) => run(q(s) + '?.innerText');
  const click = async (s, t = 110) => {
    await ready(s);
    await run(q(s) + '.click()');
    await wait(t);
  };
  const key = async (code) => {
    ui.sendInputEvent({ type: 'keyDown', keyCode: code });
    ui.sendInputEvent({ type: 'keyUp', keyCode: code });
    await wait(130);
  };
  const fill = async (s, value) => {
    await ready(s);
    await run(
      '(()=>{const el=' +
        q(s) +
        '; el.focus();Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),"value").set.call(el,' +
        JSON.stringify(value) +
        ');el.dispatchEvent(new Event("input",{bubbles:true}));})()',
    );
    await wait(160);
  };
  const shot = async (name) => {
    if (await run('!!' + q('.toast .icon'))) await click('.toast .icon', 65);
    ui.sendInputEvent({ type: 'mouseMove', x: 14, y: 110 });
    await wait(290);
    const pic = await win.capturePage();
    const capture = pic.resize({ width: win.getContentSize()[0] });
    fs.writeFileSync(path.resolve(__dirname, '../art/regions-' + name + '.png'), capture.toPNG());
  };
  const check = async (name) => {
    assert.ok(await run('document.querySelector(".container-editor")!==null'));
    const failed = await run(
      'Array.from(document.querySelectorAll(".region-menu,.region-option,.region-advice,.region-trigger,.region-review-sheet,.editor-pane,.region-results")).filter(el=>el.scrollWidth-el.clientWidth>1||el.getBoundingClientRect().right>innerWidth).map(el=>el.className)',
    );
    assert.deepEqual(failed, [], name);
  };
  const flags = async () => {
    await until(
      () =>
        run(
          '[...document.querySelectorAll(".region-flag img")].every(i=>i.complete && i.naturalWidth>0) && !document.querySelector(".region-flag b")',
        ),
      'offline flags decoded',
    );
    assert.ok(
      await run(
        '[...document.querySelectorAll(".region-flag[data-region=TW]")].every(el=>el.dataset.flag==="CN"&&el.querySelector("img")?.src.endsWith("/cn.svg"))',
      ),
    );
    assert.ok(
      await run(
        '!document.querySelector("img[src$=\\"/tw.svg\\"]") && !document.body.innerText.includes(String.fromCodePoint(0x1f1f9,0x1f1fc))',
      ),
    );
  };
  const files = path.join(dir, '城市测试.yaml');
  const entries = [
    String.fromCodePoint(0x1f1f9, 0x1f1fc) + ' 台湾 01',
    '美国圣克拉拉 03',
    '美国Boardman 01',
    '美国Hong Kong · 05',
    '英国伦敦',
    '香港 精品',
    '🇯🇵 日本 [CM]',
    '美国 洛杉矶',
    '美国 圣何塞',
    '德国 法兰克福',
    '新加坡',
    '美国Matthews',
    '美国ISP',
    '美国西雅图',
    '未知节点',
  ];
  fs.writeFileSync(
    files,
    'proxies:\n' +
      entries
        .map(
          (name, i) =>
            '  - {name: "' +
            name +
            '", type: http, server: ' +
            (i === entries.length - 1 ? '1.1.1.1' : '127.0.0.1') +
            ', port: ' +
            (32760 + i) +
            '}',
        )
        .join('\n'),
  );
  dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [files] });
  const theme = async (name) => {
    await click('[data-nav=settings]');
    await click('.settings-pane [title="' + name + '"]');
    await click('[data-nav=spaces]');
  };
  const create = () => click('[data-action=create]', 300);
  const proxy = () => click('#editor-tab-proxy', 290);
  const fp = () => click('#editor-tab-fp', 290);
  const edit = (id) => click('[data-id="' + id + '"] [title="编辑容器"]', 300);
  const region = () => click('[data-picker=region]', 165);
  const first = '.region-option';
  const pick = (code) => click('.region-option[data-value="geo:' + code + '"]');
  const search = async (word) => {
    await fill('.region-search input', word);
    await ready('.region-results[aria-busy=false]');
  };
  const located = async (target) => {
    await ready(first);
    await until(async () => (await txt(first))?.includes(target), target);
    await flags();
  };
  const choose = async (n) => {
    const id = (await api('proxyNodes')).find((row) => row.name === entries[n])?.id;
    if (!id) throw Error('absent fixture node ' + n);
    await click('[data-node="' + id + '"]');
    await ready('.region-advice:not([data-hint="loading"])');
  };
  try {
    win.setContentSize(1210, 806);
    await wait(330);
    await theme('浅色');
    await create();
    await fill('#envName', '城市推荐测试');
    await proxy();
    await click('.pick-method button:nth-child(2)');
    await click('[data-action=importFile]');
    await ready('.pick-nodes button');
    await until(
      () => run('document.querySelectorAll(".pick-nodes .city-chip").length===15'),
      'all 15 recommendations',
    );
    await choose(0);
    await flags();
    assert.ok((await txt('.region-advice')).includes('台北'));
    assert.equal(await run('document.querySelector(".region-advice .region-flag").dataset.flag'), 'CN');
    assert.ok(
      await run(
        '[...document.querySelectorAll(".pick-nodes button")].find(e=>e.innerText.includes("台湾")).querySelector("img").src.endsWith("/cn.svg")',
      ),
    );
    await check('network');
    await shot('network');
    await click('[data-action=previewRegion]', 250);
    await ready('.region-review-sheet');
    assert.ok((await txt('.region-review-sheet')).includes('zh-TW'));
    assert.ok((await txt('.region-review-sheet')).includes('Apple M3'));
    assert.ok(
      (await txt('.region-review-sheet')).includes('Chrome/' + process.versions.chrome.split('.')[0] + '.'),
    );
    await check('preview');
    await shot('review');
    await click('[data-action=completeProfile]');
    await fp();
    assert.ok((await txt('[data-picker=zone]')).includes('Asia/Taipei'));
    assert.ok((await txt('[data-picker=language]')).includes('zh-TW'));
    assert.equal(await run('document.querySelector("[aria-label=设备预设]").value'), 'mac');
    const coords = await run(
      '[...document.querySelectorAll(".editor-pane input[type=number]")].slice(0,2).map(el=>Number(el.value))',
    );
    await check('complete');
    await shot('selected');
    await click('[aria-label=撤销上次应用]');
    assert.equal(await run('document.querySelector("[aria-label=设备预设]").value'), '');
    await click('[data-action=applyRegion]');
    await region();
    await located('上海');
    await check('search all');
    await shot('all');
    await click('[data-scope=proxy]');
    await ready('.region-option[data-value="geo:1668341"]');
    assert.equal(
      await run(
        '[...document.querySelectorAll(".region-option .region-badge")].reduce((sum,item)=>sum+parseInt(item.textContent),0)',
      ),
      15,
    );
    await shot('mine');
    await search('臺灣');
    await located('台北');
    await click('[data-scope=all]');
    await search('台湾');
    await located('台北');
    assert.ok(
      await run(
        'document.querySelectorAll(".region-option .region-flag[data-region=TW][data-flag=CN]").length>15',
      ),
    );
    await check('Taiwan');
    await shot('taiwan');
    await search('taibei');
    await located('台北');
    await search('TPE');
    await located('台北');
    await search('圣克拉拉');
    await located('圣克拉拉');
    await search('Santa Clara');
    await located('圣克拉拉');
    await search('notatown9944');
    await ready('.region-message');
    await search('TW');
    await located('台北');
    await click('[aria-label=下一页]');
    await ready('.region-option');
    await click('[aria-label=上一页]');
    await located('台北');
    await key('Down');
    assert.equal(
      await run('document.querySelector(".region-option.active").getAttribute("data-value")'),
      'geo:12908892',
    );
    await key('Up');
    await key('Return');
    assert.ok(await run('!document.querySelector(".region-menu")'));
    await click('[data-picker=zone]');
    await search('Taipei');
    await located('台湾');
    await key('Escape');
    await ready('.container-editor');
    await click('[data-picker=language]');
    await search('zh-TW');
    await located('中文');
    await key('Escape');
    await click('[data-picker=coordinates]');
    await search('高雄');
    await located('高雄');
    await key('Escape');
    console.log(
      'PASS regions offline flags, complete profile, undo, keyboard, local queries, pagination and node library',
    );
    await proxy();
    await choose(2);
    await click('[data-action=reviewPlaces]');
    await ready('.region-option[data-value="geo:5714964"]');
    assert.ok((await txt('.region-menu')).includes('俄勒冈州'));
    assert.ok((await txt('.region-menu')).includes('俄亥俄州'));
    await shot('candidates');
    await pick('5714964');
    await ready('.region-review-sheet');
    await click('[data-action=onlyRegion]');
    assert.ok((await txt('.region-advice')).includes('OR'));
    await choose(3);
    assert.ok((await txt('.region-advice')).includes('香港'));
    assert.equal(await run(q('.region-advice') + '.dataset.hint'), 'conflict');
    await click('[data-action=reviewPlaces]');
    await located('香港');
    await key('Escape');
    await click('[data-action=previewRegion]');
    await ready('.review-note');
    assert.ok((await txt('.review-note')).includes('核对'));
    await key('Escape');
    await ready('.container-editor');
    await choose(14);
    assert.ok((await txt('.region-advice')).includes('入口 IP'));
    console.log(
      'PASS regions endpoint IP resolved entirely offline, conflicting signals and same names keep alternatives',
    );
    await choose(0);
    await click('[data-action=previewRegion]');
    await click('[data-action=completeProfile]');
    await click('[data-action=save]', 320);
    const entity = (await api('envList')).find((e) => e.name === '城市推荐测试');
    assert.ok(entity);
    const f = entity.fingerprint;
    assert.deepEqual(
      [f.language, f.timezone, f.platform, f.latitude, f.longitude],
      ['zh-TW', 'Asia/Taipei', 'MacIntel', ...coords],
    );
    assert.equal(f.screenWidth, 2560);
    assert.match(f.gpuRenderer, /Apple M3/);
    await edit(entity.id);
    await fp();
    await until(async () => (await txt('[data-picker=region]'))?.includes('台北'), 'stored region');
    await shot('edit');
    await click('.container-editor .modal-head .icon');
    await theme('深色');
    win.setContentSize(920, 610);
    await wait(300);
    await edit(entity.id);
    await proxy();
    await choose(6);
    assert.ok((await txt('.region-advice')).includes('东京'));
    await check('small network');
    await shot('dark-proxy');
    await click('[data-action=applyRegion]');
    await fp();
    await check('small selection');
    await region();
    await located('上海');
    await search('日本');
    await located('东京');
    await shot('dark');
    await key('Escape');
    await click('[data-action=save]', 295);
    const after = (await api('envList')).find((e) => e.id === entity.id);
    assert.equal(after.fingerprint.timezone, 'Asia/Tokyo');
    assert.equal(after.fingerprint.language, 'ja-JP');
    for (const k of ['platform', 'screenWidth', 'gpuRenderer', 'canvasSeed', 'webglSeed', 'batteryLevel'])
      assert.equal(after.fingerprint[k], f[k]);
    console.log(
      'PASS regions save/restore exact coordinates, reuse original hardware, compact dark appearance',
    );
    await theme('浅色');
    win.setContentSize(1220, 810);
    await wait(210);
    await click('[data-nav=settings]');
    await run(
      '[...document.querySelectorAll(".settings-nav button")].find(b=>b.textContent==="地区与时区").click()',
    );
    await fill('.region-settings-find input', '台湾');
    await ready('.region-settings-list [data-region=TW][data-flag=CN] img');
    await flags();
    await shot('settings');
    await click('.region-settings-head .btn');
    await fill('.dialog .edit-form input', '本地位置测试');
    await fill('.dialog .edit-form input[type=number]', '25.001');
    await fill('.dialog .edit-form .field:nth-child(2) input[type=number]', '121.004');
    await click('.dialog .modal-foot .primary', 260);
    await click('[data-nav=spaces]');
    await create();
    await fp();
    await click('[data-picker=coordinates]');
    await search('本地位置测试');
    await located('本地位置测试');
    await click('.region-option');
    assert.equal(await run(q('.editor-pane input[type=number]') + '.value'), '25.001');
    await click('.container-editor .modal-head .icon');
    await create();
    await fp();
    await click('[data-picker=coordinates]');
    await search('本地位置测试');
    await located('本地位置测试');
    await click('.region-option');
    await click('#editor-tab-general', 200);
    await fill('#envName', '原样保存自定义坐标');
    await click('[data-action=save]', 300);
    const savedPosition = (await api('envList')).find((e) => e.name === '原样保存自定义坐标')?.fingerprint;
    assert.deepEqual([savedPosition?.latitude, savedPosition?.longitude], [25.001, 121.004]);
    console.log('PASS regions exact custom location survived, searchable from settings and coordinates');

    const goProxy = async () => {
      await click('[data-nav=more]');
      await click('[data-nav=proxy]');
    };
    const targetId = (await api('proxyNodes')).find((r) => r.name === entries[0])?.id;
    const cell = '.node-table tr[data-node="' + targetId + '"] .node-city-button';
    await goProxy();
    await until(
      () => run('document.querySelectorAll(".node-table .city-chip").length===15'),
      'table recommendations',
    );
    await flags();
    await shot('library');
    assert.match(await txt(cell), /台北/);
    await click(cell);
    await search('高雄');
    await located('高雄');
    await click('.region-option');
    await ready(cell + ' .city-pin');
    assert.ok((await txt(cell)).includes('高雄'));
    const onlyCity = '[aria-label=筛选字段]';
    await run(
      '(()=>{const select=' +
        q(onlyCity) +
        ';select.value="city";select.dispatchEvent(new Event("change",{bubbles:true}));})()',
    );
    await fill('[aria-label=节点关键词]', '高雄');
    assert.equal(await run('document.querySelectorAll(".node-table tr[data-node]").length'), 1);
    await fill('[aria-label=节点关键词]', 'Asia/Taipei');
    assert.equal(await run('document.querySelectorAll(".node-table tr[data-node]").length'), 1);
    await fill('[aria-label=节点关键词]', '');
    await click('[data-nav=spaces]');
    await create();
    await proxy();
    await click('.pick-method button:nth-child(2)');
    await choose(0);
    assert.ok((await txt('.region-advice')).includes('高雄'));
    assert.ok((await txt('.region-advice')).includes('手动指定'));
    await click('.container-editor .modal-head .icon');
    await goProxy();
    await ready(cell + ' .city-pin');
    await click(cell);
    await ready('.region-menu-bottom > button');
    await click('.region-menu-bottom > button');
    await until(async () => /台北/.test(await txt(cell)), 'automatic suggestion restored');
    win.setContentSize(920, 610);
    await wait(240);
    await shot('compact-list');
    assert.ok(
      await run(
        '[...document.querySelectorAll(".node-table,.table-area,.node-toolbar,.node-city-cell")].every(el=>el.scrollWidth<=el.clientWidth+1)',
      ),
    );
    const original = (await api('envList')).find((e) => e.id === entity.id);
    assert.deepEqual(original.fingerprint, after.fingerprint);
    console.log(
      'PASS regions table search, remembered correction, reset and no mutation of saved containers',
    );
    await click('[data-nav=spaces]');
    await api('envUpdate', entity.id, {
      proxyMode: '',
      proxySourceId: '',
      proxyNodeId: '',
      homePage: home,
    });
    await api('envLaunch', entity.id);
    const guest = () => win.contentView.children.find((c) => c.getVisible())?.webContents;
    await until(async () => guest()?.getTitle() === 'Local QA', 'offline browser');
    const actual = await guest().executeJavaScript(
      '({timezone:Intl.DateTimeFormat().resolvedOptions().timeZone,lang:navigator.language})',
    );
    assert.deepEqual(actual, { timezone: 'Asia/Tokyo', lang: 'ja-JP' });
    await api('envClose', entity.id);
    console.log('PASS regions actual local browser applied zone and language');
  } catch (err) {
    await shot('failure');
    const hint = await run('document.querySelector(".region-advice")?.innerText');
    console.log(
      'region fixture state:',
      hint,
      await run('document.querySelector(".region-message")?.innerText'),
    );
    throw err;
  }
};
