// Exercise the editor in an isolated profile. No live user environments.
const fs = require('node:fs'),
  path = require('node:path');
module.exports = async ({ win, ui, run, api, wait, dir, assert }) => {
  const q = (s) => 'document.querySelector(' + JSON.stringify(s) + ')';
  const until = async (code) => {
    for (let i = 0; i < 70; i++) {
      if (await run(code)) return;
      await wait(65);
    }
    console.log('UI state:', (await run('document.body.innerText')).slice(-640));
    throw Error('missing ' + code);
  };
  const click = async (s, t = 120) => {
    await until('!!' + q(s));
    await run(q(s) + '.click()');
    await wait(t);
  };
  const fill = async (s, v) => {
    await until('!!' + q(s));
    await run(
      '(()=>{const el=' +
        q(s) +
        ';el.focus();Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),"value").set.call(el,' +
        JSON.stringify(v) +
        ');el.dispatchEvent(new Event("input",{bubbles:true}));})()',
    );
    await wait(110);
  };
  const pick = async (sel, tag) => {
    await click(sel);
    await fill('.region-search input', tag);
    await until('!!' + q('.region-results[aria-busy=false]'));
    await click('.region-option[data-value="' + tag + '"]');
  };
  const loc = (key) => '[data-locale=' + key + ']';
  const measure = () =>
    run(
      '(()=>{const el=' +
        q('.container-editor') +
        ';const b=el.getBoundingClientRect();return [b.left,b.top,b.width,b.height]})()',
    );
  const fp = async () => {
    const before = await measure();
    await click('#editor-tab-fp', 325);
    await until('!!' + q('.locale-grid'));
    assert.deepEqual(await measure(), before);
  };
  const screenshot = async (name) => {
    await run(q('.locale-options') + '.scrollIntoView({block:"center",behavior:"instant"})');
    if (await run('!!' + q('.toast .icon'))) await click('.toast .icon');
    ui.sendInputEvent({ type: 'mouseMove', x: 18, y: 115 });
    await wait(265);
    const bad = await run(
      '(' +
        function () {
          const nodes = [
            ...document.querySelectorAll(
              '.locale-option,.locale-option label,.locale-entry,.locale-head,.locale-head button,.locale-option small,.locale-options,.container-editor .modal-foot,.editor-pane',
            ),
          ];
          const overflow = nodes
            .filter(
              (n) =>
                n.scrollWidth > n.clientWidth + 2 ||
                n.getBoundingClientRect().right > innerWidth ||
                n.getBoundingClientRect().left < 0,
            )
            .map((n) => n.className);
          for (const el of document.querySelectorAll('.locale-grid input')) {
            const ctx = document.createElement('canvas').getContext('2d'),
              css = getComputedStyle(el);
            ctx.font = css.font;
            if (
              ctx.measureText(el.value || el.placeholder).width >
              el.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight) + 2
            )
              overflow.push(el.dataset.locale);
          }
          const fields = [...document.querySelectorAll('.locale-entry')].map((e) =>
            e.getBoundingClientRect(),
          );
          if (
            fields.length !== 4 ||
            fields[0].width !== fields[1].width ||
            fields[2].top !== fields[3].top
          )
            overflow.push('layout');
          return overflow;
        }.toString() +
        ')()',
    );
    const pic = await win.capturePage();
    fs.writeFileSync(
      path.join(dir, name + '.png'),
      pic.resize({ width: win.getContentSize()[0] }).toPNG(),
    );
    assert.deepEqual(bad, [], name);
  };
  const texts = () =>
    run('[...document.querySelectorAll(".locale-option label")].map(e=>e.textContent)');
  const values = () => run('[...document.querySelectorAll(".locale-grid input")].map(e=>e.value)');
  const close = () => click('.container-editor .modal-head .icon', 240);
  const save = () => click('[data-action=save]', 300);
  win.setContentSize(1220, 816);
  await wait(300);
  await click('[data-nav=settings]');
  await click('.settings-pane [title="浅色"]');
  await click('[data-nav=spaces]');
  await click('[data-action=create]', 290);
  await fill('#envName', 'Locale Test');
  await fp();
  assert.deepEqual(await texts(), [
    'JavaScript 日期格式',
    'JavaScript 数字格式',
    'Web Worker 语言',
    'Web Worker 语言列表',
  ]);
  await pick('[data-picker=zone]', 'America/Los_Angeles');
  await pick('[data-picker=language]', 'en-US');
  assert.deepEqual(await values(), ['', '', '', '']);
  assert.equal(await run(q('[data-action=localeReset]') + '.disabled'), true);
  assert.ok((await run(q('.locale-grid') + '.innerText')).includes('12,345.67'));
  await screenshot('zh-recommended');
  await pick('[data-locale-menu=dateLocale]', 'ja-JP');
  await fill(loc('numberLocale'), 'de-DE');
  await pick('[data-locale-menu=workerLanguage]', 'it-IT');
  await pick('[data-locale-menu=workerFallbacks]', 'fr-FR');
  await fill(loc('workerFallbacks'), 'fr-FR, en-US');
  const custom = ['ja-JP', 'de-DE', 'it-IT', 'fr-FR, en-US'];
  assert.deepEqual(await values(), custom);
  assert.ok((await run(q('.locale-grid') + '.innerText')).includes('it-IT → fr-FR → en-US'));
  await click('#editor-tab-proxy', 300);
  await fp();
  assert.deepEqual(await values(), custom);
  await screenshot('zh-custom');
  await fill(loc('numberLocale'), 'not valid!');
  await save();
  assert.equal(await run('document.activeElement?.dataset.locale'), 'numberLocale');
  assert.equal(
    (await api('envList')).some((e) => e.name === 'Locale Test'),
    false,
  );
  await fill(loc('numberLocale'), 'de-DE');
  await save();
  const entity = () => api('envList').then((list) => list.find((e) => e.name === 'Locale Test'));
  const id = (await entity()).id;
  const get = async () => {
    const f = (await entity()).fingerprint;
    return [f.dateLocale, f.numberLocale, f.workerLanguage, f.workerFallbacks?.join(', ')];
  };
  assert.deepEqual(await get(), custom);
  const edit = async (title) => {
    await click('[data-id="' + id + '"] [title="' + title + '"]', 300);
    await fp();
  };
  await edit('编辑容器');
  assert.deepEqual(await values(), custom);
  await close();
  await click('[data-nav=settings]');
  await click('.settings-pane [title="深色"]');
  await run(
    '(()=>{const e=document.getElementById("ui-language");e.value="en";e.dispatchEvent(new Event("change",{bubbles:true}))})()',
  );
  await until('document.documentElement.lang==="en"');
  await click('[data-nav=spaces]');
  const editBtn = await run(
    'Array.from(document.querySelectorAll(' +
      JSON.stringify('[data-id="' + id + '"] [title]') +
      ')).find(e=>e.title.startsWith("Edit"))?.title',
  );
  await edit(editBtn);
  assert.deepEqual(await texts(), [
    'JavaScript date format',
    'JavaScript number format',
    'Web Worker language',
    'Web Worker language list',
  ]);
  await screenshot('en-custom');
  await click('[data-action=localeReset]');
  assert.deepEqual(await values(), ['', '', '', '']);
  await screenshot('en-recommended');
  win.setContentSize(920, 610);
  await wait(300);
  await screenshot('en-compact');
  await save();
  assert.deepEqual(await get(), [undefined, undefined, undefined, undefined]);
  await edit(editBtn);
  assert.deepEqual(await values(), ['', '', '', '']);
  await close();
  console.log(
    'PASS bilingual web locales: layout, previews, picker, typing, tabs, validation, save, edit, reset and readback',
  );
};
