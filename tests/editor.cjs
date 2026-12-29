const fs = require('node:fs');
const path = require('node:path');

module.exports = async ({ win, ui, run, api, wait, assert, dir, dialog }) => {
  const art = path.resolve(__dirname, '../art');
  fs.mkdirSync(art, { recursive: true });
  const query = (selector) => 'document.querySelector(' + JSON.stringify(selector) + ')';
  const ready = async (selector) => {
    for (let i = 0; i < 60; i++) {
      if (await run('!!' + query(selector))) return;
      await wait(65);
    }
    throw Error('Missing ' + selector);
  };
  const click = async (selector, ms = 80) => {
    await ready(selector);
    await run(query(selector) + '.click()');
    await wait(ms);
  };
  const theme = async (name) => {
    await click('[data-nav="settings"]');
    await click('.settings-pane [title="' + name + '"]');
    await click('[data-nav="spaces"]');
  };
  const shot = async (name) => {
    await wait(110);
    const im = await win.capturePage();
    fs.writeFileSync(
      path.join(art, 'editor-' + name + '.png'),
      im.resize({ width: win.getContentSize()[0] }).toPNG(),
    );
  };
  const size = async (w, h) => {
    win.setContentSize(w, h);
    await wait(240);
    assert.deepEqual(win.getContentSize(), [w, h]);
  };
  const geometry = () =>
    run(`(()=>{
    const rect = e=>{const {x,y,width,height}=e.getBoundingClientRect(); return [x,y,width,height]};
    const all = s=>[...document.querySelectorAll(s)].map(rect);
    const pane=document.querySelector('.editor-pane');
    return {
      fixed: all('.container-editor, .container-editor .modal-head, .container-editor .modal-head .icon, .editnav .segments, .editnav button, .editnav button svg, .editnav button span, .editor-pane, .container-editor .modal-foot, .container-editor .modal-foot button.btn'),
      bar:rect(document.querySelector('.editnav .segments')),
      thumb:rect(document.querySelector('.editor-slider')),
      selected:rect(document.querySelector('.editnav .selected')),
      first:rect(pane.firstElementChild),
      scroll:[pane.scrollTop,pane.scrollHeight,pane.clientHeight,pane.scrollWidth,pane.clientWidth],
      active:document.querySelector('.editnav .selected').id
    };
  })()`);
  const open = async (sel = '[data-action="create"]') => {
    await click(sel, 300);
    await ready('.editor-pane');
    return (await geometry()).fixed;
  };
  const close = () => click('.container-editor .modal-head .icon');
  const tab = (name) => '#editor-tab-' + name;
  const fill = async (selector, value) => {
    await ready(selector);
    await run(`(()=>{
      const el=${query(selector)};
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),'value').set.call(el,${JSON.stringify(value)});
      el.dispatchEvent(new Event("input",{bubbles:true}));
    })()`);
    await wait(80);
  };
  const check = async (baseline, name) => {
    const g = await geometry();
    assert.deepEqual(g.fixed, baseline, name + ' moved the dialog, tabs, form or actions');
    assert.equal(g.active, 'editor-tab-' + name);
    assert.equal(g.first[0], g.bar[0], 'form left edge');
    assert.equal(g.first[2], g.bar[2], 'form width with/without scrollbar');
    assert.equal(g.scroll[3], g.scroll[4], 'unexpected horizontal overflow');
    assert.ok(
      g.thumb.every((v, i) => Math.abs(v - g.selected[i]) < 0.05),
      'slider missed its target',
    );
    return g;
  };
  // Sample actual rendered frames. The slider may move but the dialog and controls must not.
  const transition = async (baseline, to, selector = tab(to)) => {
    const frames = await run(`(async()=>{
      const thumb=document.querySelector('.editor-slider');
      const bounds=()=>[...document.querySelectorAll('.container-editor, .editnav button, .modal-foot button.btn')].map(el=>{
        const {x,y,width,height}=el.getBoundingClientRect(); return [x,y,width,height];
      });
      const initial=JSON.stringify(bounds());
      const positions=[thumb.getBoundingClientRect().x];
      ${query(selector)}.click();
      const start=performance.now();
      do {
        await new Promise(requestAnimationFrame);
        if (initial!==JSON.stringify(bounds())) throw Error('geometry drift during slide');
        positions.push(thumb.getBoundingClientRect().x);
      } while(performance.now()-start<340);
      return {positions,reduce:matchMedia('(prefers-reduced-motion: reduce)').matches};
    })()`);
    const g = await check(baseline, to);
    const { positions: p, reduce } = frames;
    const mid = p.filter((x) => x > Math.min(p[0], p.at(-1)) + 0.05 && x < Math.max(p[0], p.at(-1)) - 0.05);
    if (reduce) assert.equal(mid.length, 0);
    else assert.ok(mid.length >= 2, 'no intermediate frames ' + p.join(' '));
    assert.ok(
      p.slice(1).every((x, i) => (x - p[i]) * Math.sign(p.at(-1) - p[0]) >= -0.01),
      'slider reversed',
    );
    console.log('Slide', to, 'intermediate frames', mid.length, 'bounds', g.fixed[0]);
    return g;
  };
  const scrollEnd = async (selector) => {
    await run(query(selector) + '.scrollTop=100000');
    await wait(90);
    const y = await run(query(selector) + '.scrollTop');
    assert.ok(y > 0, selector + ' should scroll');
    return y;
  };
  const pointer = async (selector) => {
    const point = await run(`(()=>{
      const r=${query(selector)}.getBoundingClientRect();
      return {x:Math.round(r.left+r.width/2),y:Math.round(r.top+r.height/2)};
    })()`);
    ui.sendInputEvent({ type: 'mouseMove', ...point });
    for (const type of ['mouseDown', 'mouseUp'])
      ui.sendInputEvent({ type, button: 'left', clickCount: 1, ...point });
    ui.sendInputEvent({ type: 'mouseMove', x: 100, y: 105 });
    await wait(310);
  };
  const key = async (keyCode) => {
    ui.sendInputEvent({ type: 'keyDown', keyCode });
    ui.sendInputEvent({ type: 'keyUp', keyCode });
    await wait(320);
  };
  await size(1320, 850);
  await theme('浅色');
  const baseline = await open();
  assert.deepEqual(baseline[0], [325, 110, 670, 630]);
  assert.equal(await run('document.activeElement.id'), 'envName');
  const general = await check(baseline, 'general');
  assert.equal(general.scroll[1], general.scroll[2], 'general content fits at full height');
  await pointer('.covers button:nth-child(2)');
  await pointer(tab('fp'));
  await check(baseline, 'fp');
  await pointer(tab('general'));
  await check(baseline, 'general');
  assert.equal(
    await run('getComputedStyle(document.querySelector(".editor-slider")).outlineStyle'),
    'none',
  );
  await transition(baseline, 'proxy', '.go-row');
  await click('.pick-method button:nth-child(2)');
  await check(baseline, 'proxy');
  await transition(baseline, 'general');
  await shot('general');
  await transition(baseline, 'proxy');
  await shot('proxy');
  await transition(baseline, 'fp');
  await shot('fp');
  await transition(baseline, 'general');
  if (process.env.ISORA_CAPTURE_EDITOR) await require('./editor-preview.cjs')({ win, dir, run, wait, assert });
  await fill('#envName', '保留名称');
  await fill('.editor-pane textarea', '切换前的备注');
  await click(tab('fp'), 310);
  const fpEnd = await scrollEnd('.editor-pane');
  await check(baseline, 'fp');
  await click(tab('proxy'), 310);
  assert.equal((await check(baseline, 'proxy')).scroll[0], 0);
  await click('.pick-method button:last-child');
  await fill('.editor-pane input', '127.0.0.1:7897');
  await click(tab('fp'), 310);
  assert.equal((await check(baseline, 'fp')).scroll[0], fpEnd, 'restore long form position');
  await click(tab('general'), 310);
  assert.equal(await run('document.querySelector("#envName").value'), '保留名称');
  assert.equal(await run('document.querySelector(".editor-pane textarea").value'), '切换前的备注');
  // Verify focus-visible in an active renderer even when another app owns OS focus.
  const emulateFocus = !(await run('document.hasFocus()'));
  if (emulateFocus) {
    ui.debugger.attach();
    await ui.debugger.sendCommand('Emulation.setFocusEmulationEnabled', { enabled: true });
  }
  await run(query(tab('general')) + '.focus()');
  await key('Right');
  await check(baseline, 'proxy');
  console.log(
    'Keyboard focus',
    emulateFocus ? 'emulated' : 'active',
    await run(
      '[document.hasFocus(),document.activeElement.id,document.activeElement.matches(":focus-visible")]',
    ),
  );
  assert.equal(await run('document.activeElement.id'), 'editor-tab-proxy');
  assert.equal(
    await run('getComputedStyle(document.querySelector(".editor-slider")).outlineStyle'),
    'solid',
  );
  assert.equal(await run('document.querySelector(".editor-pane input").value'), '127.0.0.1:7897');
  await key('Left');
  await check(baseline, 'general');
  assert.equal(await run('document.activeElement.id'), 'editor-tab-general');
  await key('End');
  await check(baseline, 'fp');
  await key('Home');
  await check(baseline, 'general');
  if (emulateFocus) ui.debugger.detach();
  // Interrupt an in-flight transition. Only the final choice should remain active.
  for (const name of ['fp', 'proxy', 'general', 'fp', 'proxy']) await click(tab(name), 45);
  await wait(315);
  await check(baseline, 'proxy');
  await fill('.editor-pane input', 'invalid');
  await click(tab('fp'), 310);
  await click('[data-action="save"]', 310);
  await check(baseline, 'proxy');
  await ready('.toast.bad');
  await click('.toast .icon');
  await close();
  assert.equal((await api('envList')).length, 2);
  console.log('PASS editor animation, keyboard navigation, input and scroll retention, invalid form');
  await theme('深色');
  await size(920, 610);
  const small = await open();
  assert.deepEqual(small[0], [125, 35, 670, 540]);
  const generalEnd = await scrollEnd('.editor-pane');
  await transition(small, 'proxy', '.go-row');
  for (const n of [2, 3, 1]) {
    await click('.pick-method button:nth-child(' + n + ')');
    await check(small, 'proxy');
  }
  await pointer(tab('fp'));
  await check(small, 'fp');
  await shot('narrow-dark');
  await scrollEnd('.editor-pane');
  await check(small, 'fp');
  await transition(small, 'general');
  assert.equal((await geometry()).scroll[0], generalEnd);
  await click(tab('proxy'), 310);
  await click('.pick-method button:nth-child(2)');
  await click('[data-action="save"]');
  await ready('.toast.bad');
  assert.ok(
    await run(
      'document.querySelector(".toast").getBoundingClientRect().top > document.querySelector(".modal-foot button.btn").getBoundingClientRect().bottom',
    ),
    'validation hides action buttons',
  );
  await check(small, 'proxy');
  await click('.toast .icon');
  await close();
  for (const title of ['编辑容器', '复制配置']) {
    const fixed = await open('.space-card [title="' + title + '"]');
    assert.deepEqual(fixed[0], small[0]);
    await check(fixed, 'general');
    for (const name of ['proxy', 'fp', 'general']) await transition(fixed, name);
    await close();
  }
  console.log('PASS editor compact window, dark mode, create/edit/copy');
  const fixture = path.join(dir, 'nodes.yaml');
  fs.writeFileSync(
    fixture,
    'proxies:\n' +
      Array.from(
        { length: 45 },
        (_, i) => '  - { name: QA-' + i + ', type: http, server: 127.0.0.1, port: 39472 }',
      ).join('\n'),
  );
  const pick = dialog.showOpenDialog;
  dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [fixture] });
  try {
    const fixed = await open();
    await click(tab('proxy'), 310);
    await click('.pick-method button:nth-child(2)');
    await click('.editor-pane [data-action="importFile"]');
    await ready('.pick-nodes button:nth-child(45)');
    const last = await scrollEnd('.pick-nodes');
    await click('.pick-nodes button:last-child');
    await check(fixed, 'proxy');
    await click(tab('fp'), 310);
    await click(tab('proxy'), 310);
    await check(fixed, 'proxy');
    assert.equal(await run(query('.pick-nodes') + '.scrollTop'), last);
    await ready('.pick-nodes button:last-child.selected');
    await fill('.editor-pane .searchbox input', 'QA-1');
    assert.equal(await run(query('.pick-nodes') + '.scrollTop'), 0);
    await close();
  } finally {
    dialog.showOpenDialog = pick;
  }
  console.log('PASS editor long subscription list, node selection and scroll restoration');
};
