const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
module.exports = async ({ win, ui, run, api, cmd, wait, home, assert, dir }) => {
  const art = path.resolve(__dirname, '../art');
  fs.mkdirSync(art, { recursive: true });
  const until = async (fn, label) => {
    for (let i = 0; i < 140; i++) {
      const result = await fn();
      if (result) return result;
      await wait(65);
    }
    throw Error('Timed out ' + label + ': ' + (await run('document.body.innerText.slice(0,300)')));
  };
  const el = (s) => 'document.querySelector(' + JSON.stringify(s) + ')';
  const ready = (s) => until(() => run('!!' + el(s)), s);
  const click = async (s) => {
    await ready(s);
    await run(el(s) + '.click()');
    await wait(85);
  };
  const center = (s) =>
    run(`(()=>{
      const {left,top,width,height}=${el(s)}.getBoundingClientRect();
      return {x:Math.round(left+width/2),y:Math.round(top+height/2)};
    })()`);
  const move = async (p = { x: 205, y: 105 }) => {
    ui.sendInputEvent({ type: 'mouseMove', ...p });
    await wait(200);
  };
  const press = async (s, count = 1) => {
    await ready(s);
    const p = await center(s);
    await move(p);
    for (const type of ['mouseDown', 'mouseUp'])
      ui.sendInputEvent({ type, button: 'left', clickCount: count, ...p });
    await wait(75);
  };
  const theme = async (t) => {
    await click('[data-nav="settings"]');
    await click('.settings-pane [title="' + t + '"]');
    await click('[data-nav="spaces"]');
  };
  const size = async (w, h) => {
    win.setContentSize(w, h);
    await wait(220);
  };
  const shot = async (name) => {
    await wait(290);
    if (name === 'hover') {
      const region = await run(`(()=>{
        const first=document.querySelector('.space-card.tile').getBoundingClientRect();
        const next=document.querySelectorAll('.space-card.tile')[1].getBoundingClientRect();
        return {x:Math.floor(first.left-18),y:Math.floor(first.top-18),width:Math.ceil(next.right-first.left+36),height:Math.ceil(first.height+36)};
      })()`);
      const cards = await win.capturePage(region);
      fs.writeFileSync(path.join(art, 'power-cards.png'), cards.toPNG());
    }
    const im = await win.capturePage();
    fs.writeFileSync(
      path.join(art, 'power-' + name + '.png'),
      im.resize({ width: win.getContentSize()[0] }).toPNG(),
    );
    await require('./alignment.cjs')(run, name);
  };
  const [a, b] = await api('envList');
  const card = (e) => '[data-id="' + e.id + '"]';
  const power = (e) => card(e) + ' .container-power';
  const cover = (e) => card(e) + ' .cover';
  const front = async (id) => until(async () => (await cmd('init')).active === id, 'front ' + id);
  const check = async (e, on) => {
    const action = on ? 'stopContainer' : 'startContainer';
    await ready(card(e) + '[aria-busy=false] [data-action="' + action + '"]');
    const uiState = await run(`(()=>{
      const node=${el(card(e))}, btn=node.querySelector('.container-power');
      const status=node.querySelector('.container-state'), r=btn.getBoundingClientRect();
      const boxes=[r,status.getBoundingClientRect()];
      const parent=(node.querySelector('.tile .cover-frame')||node).getBoundingClientRect();
      return [
        status.innerText.trim(),btn.getAttribute('aria-label').split(' ')[0],btn.disabled,btn.closest('.cover')===null,
        node.classList.contains('line')? btn.innerText.trim().length===2 :
          r.width===30 && r.height===30 && getComputedStyle(btn).borderRadius==='50%' && !btn.innerText.trim(),
        getComputedStyle(btn.querySelector('path')).d.startsWith('path('),
        document.elementFromPoint(r.left+r.width/2,r.top+r.height/2).closest('button')===btn,
        boxes.every(p=>p.left>=parent.left-.1&&p.top>=parent.top-.1&&p.right<=parent.right+.1&&p.bottom<=parent.bottom+.1),
        boxes[1].right+4<r.left, getComputedStyle(btn).opacity,
        !!document.querySelector('[data-container="${e.id}"] .dot.'+(node.classList.contains('running')?'green':'idle'))
      ];
    })()`);
    assert.deepEqual(uiState, [
      on ? '运行中' : '已关闭',
      on ? '关闭' : '开启',
      false,
      true,
      true,
      true,
      true,
      true,
      true,
      '1',
      true,
    ]);
    const live = await api('envStatusAll');
    assert.equal(!!live[e.id], on);
    assert.equal((await cmd('init')).active, '', 'power stole focus');
    assert.equal(win.contentView.children.filter((v) => v.getVisible()).length, 0);
    return center(power(e));
  };
  const dismiss = async () => {
    if (await run('!!' + el('.toast .icon'))) await click('.toast .icon');
  };
  await size(1320, 850);
  await theme('浅色');
  await move();
  const stopped = await check(a, false);
  if (process.env.ISORA_POWER_MOVIE) {
    await require('./power-preview.cjs')({ win, run, wait, assert, dir, button: power(a), card: card(a) });
    return;
  }
  await run(`(()=>{
    const p=${el(power(b))}.querySelector('path');
    window.powerFrames=new Set();
    const sample=()=>window.powerFrames.add(getComputedStyle(p).d);
    function capture() {
      sample();
      if (performance.now()<window.powerEnd) requestAnimationFrame(capture);
    }
    window.powerEnd=performance.now()+1300;
    requestAnimationFrame(capture);
  })()`);
  await press(power(b));
  await check(b, true);
  assert.match(await run(el('.toast') + '.innerText'), /后台开启/);
  await dismiss();
  await move();
  await shot('light');
  if (!(await run('matchMedia("(prefers-reduced-motion: reduce)").matches'))) {
    const frames = await run('window.powerFrames.size');
    assert.ok(frames > 3, 'Power button must continuously morph its icon');
    console.log('PASS power animated shape frames', frames);
  }
  await move(await center(cover(a)));
  await shot('hover');
  await press(power(a));
  const started = await check(a, true);
  assert.deepEqual(stopped, started, 'power button moved on launch');
  await press(power(a), 2);
  await check(a, true);
  await dismiss();
  await press(cover(a));
  await front(a.id);
  await click('[data-action="overview"]');
  await check(a, true);
  await ready(card(a) + ' .snapshot');
  await move();
  await shot('preview');
  // In this test the new tab has a blue mountain background. The overview has
  // a white lower half, so it cannot pass as the new tab's thumbnail.
  const blue = await run(`(async()=>{
    const image=${el(card(a) + ' .snapshot')};
    await image.decode();
    const canvas=document.createElement('canvas');
    canvas.width=100;canvas.height=60;
    const ctx=canvas.getContext('2d');
    ctx.drawImage(image,0,0,100,60);
    const pixels=ctx.getImageData(40,40,40,12).data;
    let n=0;
    for(let i=0;i<pixels.length;i+=4) if(pixels[i+2]-pixels[i]>15)n++;
    return n/480;
  })()`);
  assert.ok(blue > 0.7, 'overview captured inside thumbnail: ' + blue);
  await press(power(a));
  assert.deepEqual(await check(a, false), stopped);
  await check(b, true);
  assert.equal(await run('!!' + el(card(a) + ' .snapshot')), false);
  await dismiss();
  await size(986, 650);
  await theme('深色');
  await check(a, false);
  await check(b, true);
  await move();
  await shot('dark');
  await size(920, 610);
  await click('[title="列表"]');
  await check(a, false);
  await check(b, true);
  await move();
  await shot('list');
  await press(power(b));
  await check(b, false);
  await dismiss();
  await press(power(a));
  await check(a, true);
  await press(power(a));
  await check(a, false);
  await dismiss();
  for (const view of ['列表', '网格']) {
    await click('[title="' + view + '"]');
    await click('[title="批量选择"]');
    assert.equal(await run('document.querySelectorAll(".container-power").length'), 0);
    await click(cover(a));
    assert.equal((await cmd('init')).active, '');
    await click('[title="取消选择"]');
    await check(a, false);
  }
  await size(1320, 850);
  await theme('浅色');
  console.log(
    'PASS power fixed position and state, preview, multi-select, list, pointer and dark/light modes',
  );
  const subscription = await api('proxyAddSub', home + 'sub', 'Local');
  const nodes = await api('proxyNodes', subscription.id);
  const config = async (e, i) =>
    api('envUpdate', e.id, {
      proxyMode: 'mihomo',
      proxySourceId: subscription.id,
      proxyNodeId: nodes[i].id,
      homePage: home,
    });
  for (const [i, e] of [a, b].entries()) await config(e, i);
  const portOpen = (port) =>
    new Promise((resolve) => {
      const socket = net.createConnection({ port, host: '127.0.0.1' });
      const done = (value) => {
        socket.destroy();
        resolve(value);
      };
      socket.setTimeout(750);
      socket.once('connect', () => done(true));
      socket.once('error', () => done(false));
      socket.once('timeout', () => done(false));
    });
  const scene = async (e) => (await cmd('init')).spaces.find((s) => s.id === e.id);
  const loaded = async (e, url = home) =>
    until(async () => {
      const t = (await scene(e))?.tabs[0];
      return t?.url === url && !t.loading && t.title === 'Local QA' && t;
    }, 'loaded ' + url);
  const script = async (e, js) => (await api('scriptRun', e.id, js)).result;
  // Start two cards in the same event loop, without activating either tab.
  await run(el(power(a)) + '.click();' + el(power(b)) + '.click()');
  await check(a, true);
  await check(b, true);
  await loaded(a);
  await loaded(b);
  const before = await api('envStatusAll');
  assert.notEqual(before[a.id].proxyPort, before[b.id].proxyPort);
  for (const e of [a, b]) assert.ok(await portOpen(before[e.id].proxyPort));
  const bTab = (await scene(b)).tabs[0].id;
  await script(b, 'window.inMemory="second";true');
  await click(cover(a));
  await front(a.id);
  await cmd('editExt', { id: a.id, action: 'add' });
  for (const page of [home + 'A', home]) {
    await cmd('navigate', { url: page });
    await loaded(a, page);
    await until(
      async () => (await script(a, 'document.documentElement.dataset.ext')) === 'A',
      'extension data',
    );
  }
  await cmd('bookmark');
  await script(a, 'localStorage.marker="first"; window.inMemory="open";true');
  const state =
    '[document.querySelector("h1")?.textContent,localStorage.marker||"-",document.documentElement.dataset.ext||"-",window.inMemory||"-"]';
  const aTab = (await scene(a)).tabs[0].id;
  await click('[data-action="overview"]');
  await check(a, true);
  assert.deepEqual(await script(a, state), ['Local session A', 'first', 'A', 'open']);
  assert.equal((await scene(a)).tabs[0].id, aTab);
  await click(power(a));
  await check(a, false);
  await check(b, true);
  assert.equal(await scene(a), undefined);
  await until(async () => !(await portOpen(before[a.id].proxyPort)), 'proxy A released');
  assert.equal((await api('envStatusAll'))[b.id].proxyPort, before[b.id].proxyPort);
  assert.ok(await portOpen(before[b.id].proxyPort));
  assert.equal((await scene(b)).tabs[0].id, bTab);
  assert.deepEqual(await script(b, state), ['Local session -', '-', '-', 'second']);
  await dismiss();
  await click(power(a));
  await check(a, true);
  await loaded(a);
  await until(
    async () => (await script(a, 'document.documentElement.dataset.ext')) === 'A',
    'extension recovered',
  );
  assert.notEqual((await scene(a)).tabs[0].id, aTab);
  assert.deepEqual(await script(a, state), ['Local session A', 'first', 'A', '-']);
  assert.equal((await scene(a)).bookmarks.length, 1);
  assert.equal((await scene(a)).ext[0].loaded, true);
  console.log(
    'PASS power simultaneous independent proxies, return keeps memory, stop releases only A, reopen restores cookie, localStorage, extension and bookmark',
  );
  await click(power(a));
  await check(a, false);
  await dismiss();
  await api('envUpdate', a.id, { proxyNodeId: 'missing-qa-node' });
  await click(power(a));
  await ready('.toast.bad');
  await check(a, false);
  await check(b, true);
  assert.match(await run('document.querySelector(".toast.bad").innerText'), /节点已不存在|代理节点/);
  await dismiss();
  await config(a, 0);
  await click(card(a) + ' .tile-more');
  await ready('.menu-item');
  const choose = (label) =>
    run(
      `[...document.querySelectorAll('.popup .menu-item')].find(btn=>btn.innerText.trim()===${JSON.stringify(label)}).click()`,
    );
  await choose('后台开启');
  await check(a, true);
  await loaded(a);
  await click(card(a) + ' .tile-more');
  await choose('关闭并保留数据');
  await check(a, false);
  await dismiss();
  await click(cover(a));
  await front(a.id);
  await loaded(a);
  await click('[data-action="overview"]');
  await check(a, true);
  await check(b, true);
  await click(power(b));
  await check(b, false);
  await check(a, true);
  console.log('PASS power missing node leaves card restartable, menu paths, and direct launch via cover');
};
