// Real renderer and application menu, always using the isolated local.cjs profile.
const { Menu } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

module.exports = async function localeTest({
  app,
  win,
  run,
  api,
  cmd,
  wait,
  assert,
  dir,
  setSystem,
  nativeLanguages,
}) {
  const phase = process.env.ISORA_LOCALE;
  const root = path.join(dir, 'views');
  if (process.env.ISORA_CAPTURE) fs.mkdirSync(root, { recursive: true });
  const ready = async (js) => {
    for (let i = 0; i < 100; i++) {
      if (await run(js)) return;
      await wait(45);
    }
    throw Error('Timed out waiting for ' + js);
  };
  const click = async (selector) => {
    const el = 'document.querySelector(' + JSON.stringify(selector) + ')';
    await ready('!!' + el);
    await run(el + '.click()');
    await wait(110);
  };
  const nav = (name) => click('[data-nav="' + name + '"]');
  const expectLocale = async (lang) => {
    await ready('document.documentElement.lang === ' + JSON.stringify(lang));
    const english = lang === 'en';
    assert.equal(await run('document.title'), english ? 'Isora' : '屿间');
    assert.equal((await cmd('init')).uiLocale, lang);
    assert.equal(
      await run('document.querySelector("[data-nav=settings]").innerText.trim()'),
      english ? 'Settings' : '设置',
    );
    const labels = Menu.getApplicationMenu().items.map((x) => x.label);
    assert.ok(labels.includes(english ? 'Spaces' : '空间'), labels.join('/'));
    assert.ok(labels.includes(english ? 'Help' : '帮助'));
  };
  const setLanguage = async (pref, expected) => {
    await run(
      '(()=>{const e=document.getElementById("ui-language");e.value=' +
        JSON.stringify(pref) +
        ';e.dispatchEvent(new Event("change",{bubbles:true}))})()',
    );
    await wait(90);
    await expectLocale(expected);
    assert.equal(await run('document.getElementById("ui-language").value'), pref);
    assert.equal((await api('settingsGet')).uiLanguage, pref);
  };
  async function view(name) {
    await wait(135);
    if (await run('!!document.querySelector(".sidebar")')) await require('./alignment.cjs')(run, name);
    const issues = await run(
      '(' +
        function measure() {
          const labels = [];
          const selector =
            'button, input, select, .dialog, .heading, .toolbar, .page, .side-lower, .setting-row, .block, .modal-foot, .segments, .filters, .form-grid';
          const overflow = [];
          const clipped = [];
          const context = document.createElement('canvas').getContext('2d');
          for (const el of document.querySelectorAll(
            'input[placeholder],select, .workspace-switch > .fill, .chart-title h3, .modal-foot small, .menu-item .fill, .node-table th, .btn, .site-th span, .filters button',
          )) {
            const box = el.getBoundingClientRect();
            if (!box.width || !box.height) continue;
            const style = getComputedStyle(el);
            context.font = [style.fontStyle, style.fontWeight, style.fontSize, style.fontFamily].join(
              ' ',
            );
            context.letterSpacing = style.letterSpacing === 'normal' ? '0px' : style.letterSpacing;
            const text = el.selectedOptions
              ? el.selectedOptions[0]?.text
              : el.placeholder || el.innerText;
            if (!text || (el.matches('input') && el.value)) continue;
            const glyphs = context.measureText(text).width;
            const space =
              box.width -
              parseFloat(style.paddingLeft) -
              parseFloat(style.paddingRight) -
              parseFloat(style.borderLeftWidth) -
              parseFloat(style.borderRightWidth);
            if (
              glyphs - space > 2 &&
              (style.textOverflow !== 'ellipsis' || el.matches('.route-choice select'))
            )
              clipped.push([text.slice(0, 42), Math.round(glyphs - space)]);
          }
          const sourceText = document.querySelector('.source-description');
          const controls = document.querySelector('.sourcebar .row:first-child');
          if (sourceText && controls) {
            const gap =
              sourceText.getBoundingClientRect().left -
              controls.lastElementChild.getBoundingClientRect().right;
            if (gap < 5) overflow.push(['source controls', gap]);
          }
          for (const el of document.querySelectorAll(selector)) {
            const b = el.getBoundingClientRect();
            if (!b.width || !b.height || !el.getClientRects().length) continue;
            const label = (
              el.innerText ||
              el.title ||
              el.placeholder ||
              el.getAttribute('aria-label') ||
              ''
            ).trim();
            if (
              b.right > innerWidth + 2 ||
              b.left < -2 ||
              (el.scrollWidth > el.clientWidth + 2 && !el.matches('input, select, .cut'))
            ) {
              overflow.push([
                el.tagName,
                el.className,
                label.slice(0, 36),
                Math.round(b.x),
                Math.round(b.width),
                el.scrollWidth - el.clientWidth,
              ]);
            }
          }
          for (const e of document.querySelectorAll('body *:not(option):not(script):not(style)')) {
            if (!e.getClientRects().length) continue;
            // A localized date is sample data. Verify it in the selected locale;
            // all static UI copy must still match the UI language.
            if (e.matches('.locale-option small[data-example="date"][lang]')) {
              const expected = new Intl.DateTimeFormat(e.lang, {
                dateStyle: 'medium',
                timeZone: 'UTC',
              }).format(new Date(Date.UTC(2026, 10, 23)));
              if (e.title !== expected || e.textContent !== expected)
                labels.push('Incorrect locale sample');
              continue;
            }
            const entries = [
              e.getAttribute('title'),
              e.getAttribute('placeholder'),
              e.getAttribute('aria-label'),
              ...[...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.nodeValue),
            ];
            for (const v of entries)
              if (v && /\p{Script=Han}/u.test(v)) labels.push(v.trim().slice(0, 70));
          }
          return { labels, overflow, clipped };
        }.toString() +
        ')()',
    );
    if (issues.labels.length || issues.overflow.length || issues.clipped.length)
      console.log('Layout', name, JSON.stringify(issues));
    if (process.env.ISORA_CAPTURE) {
      const im = await win.capturePage();
      fs.writeFileSync(
        path.join(root, name + '.png'),
        im.resize({ width: win.getContentSize()[0], quality: 'best' }).toPNG(),
      );
    }
    assert.deepEqual(
      issues,
      { labels: [], overflow: [], clipped: [] },
      'Untranslated text or horizontal overflow in ' + name,
    );
    return issues;
  }
  await ready('!!document.querySelector(".sidebar")');
  if (phase === 'native') {
    const real = nativeLanguages()[0] || app.getLocale();
    await expectLocale(/^(zh|cmn|yue)([-_]|$)/i.test(real) ? 'zh-CN' : 'en');
    console.log('PASS native language', real, (await cmd('init')).uiLocale);
    return;
  }
  await expectLocale('en');
  const before = await api('envList');
  const initial = await api('settingsGet');
  const snap = path.join(dir, 'locale-snapshot.json');
  if (phase === 'read') {
    assert.equal(initial.uiLanguage, 'en');
    assert.deepEqual(before, JSON.parse(fs.readFileSync(snap, 'utf8')));
    await nav('settings');
    await setLanguage('system', 'zh-CN');
    setSystem('de-DE');
    await expectLocale('en');
    await setLanguage('zh-CN', 'zh-CN');
    setSystem('en-US');
    await expectLocale('zh-CN');
    assert.deepEqual(await api('envList'), before);
    console.log('PASS saved UI language overrides a different OS after relaunch');
    return;
  }
  assert.equal(initial.uiLanguage, 'system');
  assert.equal(before.length, 2);
  assert.ok(before.every((e) => e.fingerprint.language === 'zh-CN'));
  assert.deepEqual(before.map((e) => e.name).sort(), ['Personal', 'Work']);
  fs.writeFileSync(snap, JSON.stringify(before));
  await nav('settings');
  assert.deepEqual(await run('[...document.querySelectorAll("#ui-language option")].map(o=>o.text)'), [
    'Follow System',
    '简体中文',
    'English',
  ]);
  await setLanguage('zh-CN', 'zh-CN');
  assert.deepEqual(await run('[...document.querySelectorAll("#ui-language option")].map(o=>o.text)'), [
    '跟随系统',
    '简体中文',
    'English',
  ]);
  await setLanguage('system', 'en');
  setSystem('zh-Hant');
  await expectLocale('zh-CN');
  await setLanguage('en', 'en');
  setSystem('zh-Hans');
  await expectLocale('en');
  assert.deepEqual(await api('envList'), before);
  assert.deepEqual(await api('settingsGet'), { ...initial, uiLanguage: 'en' });
  await view('settings');
  await nav('spaces');
  for (const [width, height] of [
    [1280, 820],
    [920, 610],
  ]) {
    win.setContentSize(width, height);
    await wait(100);
    await view(width + '-overview');
    await run(
      'document.querySelector(".space-card").dispatchEvent(new MouseEvent("contextmenu",{bubbles:true,clientX:415,clientY:170}))',
    );
    await ready('!!document.querySelector(".pop-layer")');
    await view(width + '-card-menu');
    await run(
      'document.querySelector(".pop-layer").dispatchEvent(new MouseEvent("mousedown",{bubbles:true}))',
    );
    await ready('!document.querySelector(".pop-layer")');
    await click('[data-action=workspace]');
    await view(width + '-switch');
    await click('[data-action=newWorkspace]');
    await view(width + '-workspace');
    await click('.modal-head .icon');
    await nav('dashboard');
    await view(width + '-dashboard');
    await nav('more');
    await view(width + '-more');
    await nav('proxy');
    await ready('!!document.querySelector(".node-city-button .city-chip")');
    await view(width + '-proxy');
    const pickSource = async (index) => {
      await run(
        '(()=>{const sel=document.querySelector(".sourcebar select");sel.selectedIndex=' +
          index +
          ';sel.dispatchEvent(new Event("change",{bubbles:true}))})()',
      );
      await wait(140);
    };
    await pickSource(1);
    await view(width + '-source');
    await click('.sourcebar button.icon');
    await view(width + '-edit-source');
    await click('.modal-head .icon');
    await pickSource(0);
    await click('.node-table tbody tr:first-child td:last-child button:last-child');
    await view(width + '-edit-node');
    await click('.modal-head .icon');
    await click('[data-action=addSub]');
    await view(width + '-add');
    await click('.modal-head .icon');
    await click('[data-action=core]');
    await view(width + '-core');
    await click('.modal-head .icon');
    await nav('more');
    await nav('extensions');
    await view(width + '-extensions');
    await click('.extension-tools .segments button:nth-child(2)');
    await view(width + '-library');
    await nav('more');
    await nav('scripts');
    await view(width + '-scripts');
    await nav('settings');
    for (let i = 1; i <= 5; i++) {
      await click('.settings-nav button:nth-child(' + i + ')');
      await view(width + '-settings' + i);
      if (i === 1) {
        await click('.settings-pane .block:first-of-type .setting-row .btn');
        await view(width + '-shortcuts');
        await click('.modal-head .icon');
      }
      if (i === 3) {
        await click('.region-settings-head button:nth-child(2)');
        await view(width + '-zones');
      }
    }
    await nav('settings');
    await click('.settings-nav button:first-child');
    await click('.settings-pane button[title=Dark]');
    await view(width + '-dark');
    await click('.settings-pane button[title=Light]');
    await nav('spaces');
    await click('[data-action=create]');
    let bounds;
    for (const id of ['general', 'proxy', 'fp']) {
      await click('#editor-tab-' + id);
      await view(width + '-editor-' + id);
      if (id === 'proxy') {
        await click('.pick-method button:nth-child(2)');
        await view(width + '-editor-nodes');
        await click('.pick-nodes button[data-node]');
        await ready('!!document.querySelector(".region-advice:not([data-hint=loading])")');
        await view(width + '-editor-chosen');
        await click('[data-action=previewRegion]');
        await view(width + '-editor-preview');
        await click('.region-review-sheet .modal-head .icon');
        await click('[data-action=nodeRoute]');
        await ready('!!document.querySelector(".route-dialog .route-options")');
        await view(width + '-route');
        await click('.route-dialog .modal-head .icon');
        await click('.pick-method button:nth-child(3)');
        await view(width + '-manual');
      }
      if (id === 'fp') {
        await click('[data-picker=region]');
        await ready('!!document.querySelector(".region-option")');
        await view(width + '-editor-region');
        await click('.region-option');
        await view(width + '-editor-selected');
      }
      const rect = await run(
        '(()=>{const {x,y,width,height}=document.querySelector(".dialog").getBoundingClientRect();return [x,y,width,height]})()',
      );
      if (bounds) assert.deepEqual(rect, bounds, 'tab switch shifted editor');
      bounds = rect;
    }
    await click('.modal-head .icon');
  }
  // Populate the dashboard with only local test data, without loading those hosts.
  assert.ok(dir.startsWith(path.resolve(__dirname, '../.test') + path.sep));
  for (const env of before) {
    const folder = path.join(dir, 'profiles', env.id, 'chrome_data');
    fs.mkdirSync(folder, { recursive: true });
    const date = new Date();
    const day = [
      date.getFullYear(),
      String(date.getMonth() + 1).padStart(2, '0'),
      String(date.getDate()).padStart(2, '0'),
    ].join('-');
    const history = ['notes.example', 'docs.example'].map((host, i) => ({
      url: 'https://' + host + '/',
      title: host,
      time: date.getTime() - i * 3000,
      days: { [day]: i + 1 },
    }));
    fs.writeFileSync(
      path.join(folder, 'space-state.json'),
      JSON.stringify({ history, bookmarks: [history[0]], pages: [], index: 0 }),
    );
  }
  await nav('dashboard');
  await ready('!!document.querySelector(".site-tr")');
  await view('dashboard-table');
  await click('.site-tr');
  await view('site');
  await click('.modal-head .icon');
  await nav('spaces');
  await click('.cover');
  await ready('!!document.querySelector("[data-action=overview]")');
  await view('browser');
  const live = await cmd('init');
  const current = live.spaces.find((space) => space.id === live.active);
  assert.ok(current);
  const selectedTab = current.selected;
  const appConfig = await api('settingsGet');
  // App menu changes should also update an open start page in place.
  await api('settingsSave', { ...appConfig, uiLanguage: 'zh-CN' });
  await ready('document.documentElement.lang==="zh-CN" && !!document.querySelector(".new-tab")');
  assert.equal(await run('document.querySelector(".tab.selected .fill").textContent'), '新标签页');
  await api('settingsSave', appConfig);
  await ready('document.documentElement.lang==="en"');
  await view('browser-live');
  assert.equal(
    (await cmd('init')).spaces.find((space) => space.id === live.active).selected,
    selectedTab,
  );
  for (const [selector, name] of [
    ['.switch-space', 'switch-container'],
    ['.browser-bottom .row button:nth-child(1)', 'bookmarks'],
    ['.browser-bottom .row button:nth-child(2)', 'history'],
    ['.browser-bottom .row button:nth-child(3)', 'downloads'],
    ['.browse-top > button:last-of-type', 'browser-menu'],
  ]) {
    await click(selector);
    await ready('!!document.querySelector(".dialog")');
    await view(name);
    await click('.modal-head .icon');
  }
  await click('[data-action=overview]');
  await nav('settings');
  await setLanguage('zh-CN', 'zh-CN');
  await setLanguage('en', 'en');
  await nav('spaces');
  await click('.cover');
  await view('browser-after');
  await click('[data-action=overview]');
  await api('envClose', before[0].id);
  await wait(200);
  assert.equal((await api('settingsGet')).uiLanguage, 'en');
  console.log('PASS English UI and menu, persisted settings, system fallback, 2 sizes');
};

// Reserved example names and in-memory test profiles only. No proxy requests.
module.exports.seed = function seed(dir) {
  const { randomUUID } = require('node:crypto');
  const proxy = path.join(dir, 'data', 'proxy');
  fs.mkdirSync(path.join(proxy, 'nodes'), { recursive: true });
  const sources = ['Coast', 'Summit'].map((name, i) => {
    const id = randomUUID();
    const nodes = (i ? ['Seattle', 'New York', 'Frankfurt'] : ['Tokyo', 'Singapore', 'Sydney']).map(
      (name, k) => {
        const server = name.replaceAll(' ', '').toLowerCase() + '.example';
        const endpoint = { name, server, type: 'http', port: 443 };
        return {
          ...endpoint,
          id: randomUUID(),
          sourceId: id,
          delay: 30 + i * 70 + k * 11,
          delayInterface: 'en0',
          delayCheckedAt: Date.now(),
          rawYaml: JSON.stringify(endpoint),
        };
      },
    );
    fs.writeFileSync(path.join(proxy, 'nodes', id + '.json'), JSON.stringify(nodes));
    return {
      id,
      name,
      type: 'file',
      url: '',
      nodeCount: nodes.length,
      lastUpdated: new Date().toISOString(),
      createdAt: new Date().toISOString(),
    };
  });
  fs.writeFileSync(path.join(proxy, 'sources.json'), JSON.stringify(sources));
};
