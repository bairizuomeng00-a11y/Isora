const path = require('node:path'),
  fs = require('node:fs');
module.exports = async ({ app, win, ui, webContents, run, api, cmd, wait, dir, home, assert }) => {
  const root = path.join(__dirname, '../art');
  fs.mkdirSync(root, { recursive: true });
  const shot = async (name) => {
    await run('new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(()=>ok(true))))');
    await wait(470);
    const colors = await run(
      `[...document.querySelectorAll('.mac, .content, .browser-canvas')].map(el=>getComputedStyle(el).backgroundColor)`,
    );
    assert.equal(colors.length, 2);
    assert.equal(colors[0], colors[1]);
    if (name === 'light' || name === 'home') assert.equal(colors[0], 'rgb(255, 255, 255)');
    await require('./alignment.cjs')(run, name);
    const im = await win.capturePage();
    fs.writeFileSync(
      path.join(root, name + '.png'),
      im.resize({ width: Math.round(win.getContentSize()[0]) }).toPNG(),
    );
    const overflow = await run(
      `[...document.querySelectorAll('button,input,select,.nav,.dialog,.block,.heading,.footnote')].filter(e=>{const box=e.getBoundingClientRect();return box.width>0&&box.right>innerWidth+2}).map(e=>e.className+e.innerText.slice(0,18))`,
    );
    assert.deepEqual(overflow, [], name + ' offscreen controls');
  };
  const click = async (selector) => {
    const ok = await run(
      '(()=>{let e=document.querySelector(' +
        JSON.stringify(selector) +
        ');if(e){e.click();return true}return false})()',
    );
    if (!ok) throw Error('missing element ' + selector);
    await wait(135);
  };
  const text = async (label) => {
    const ok = await run(
      '(()=>{let e=[...document.querySelectorAll("button")].find(x=>x.innerText.trim()===' +
        JSON.stringify(label) +
        ');if(e){e.click();return true}return false})()',
    );
    if (!ok) throw Error('missing button ' + label);
    await wait(100);
  };
  const theme = async (name) => {
    await click('[data-nav="settings"]');
    await click('.settings-pane [title="' + name + '"]');
    await click('[data-nav="spaces"]');
  };
  for (let n = 0; n < 50; n++) {
    if (await run('!!document.querySelector(".sidebar")')) break;
    await wait(150);
  }
  console.log('layout', await run('document.body.innerText.slice(0,260)'));
  await theme('浅色');
  await shot('light');
  await click('[data-action="workspace"]');
  await shot('workspace-menu');
  await click('[data-folder="default"]');
  await click('[data-nav="dashboard"]');
  await shot('dashboard-empty');
  await click('[data-nav="more"]');
  await shot('more-menu');
  await click('[data-nav="proxy"]');
  await click('[data-action="core"]');
  await shot('core-new');
  await click('.modal-head .icon');
  await click('[data-nav="spaces"]');
  await theme('深色');
  await shot('dark');
  await theme('浅色');
  if (process.env.ISORA_UI === 'quick') return;
  await click('[data-action="create"]');
  await shot('create');
  await text('浏览器指纹');
  await shot('fp');
  await click('.modal-head .icon');
  await click('.cover');
  await wait(600);
  await shot('home');
  await click('[data-action="overview"]');
  await shot('preview-home');
  await click('.space-card:nth-child(2) .cover');
  await wait(400);
  await click('[data-action="overview"]');
  await shot('spaces');
  await click('.cover');
  await wait(300);
  await click('[data-action="newtab"]');
  await cmd('navigate', { url: home });
  await wait(450);
  await shot('tab');
  await require('./extension-menu.cjs')(click);
  await shot('extensions');
  await click('.modal-head .icon');
  await click('[data-action="overview"]');
  await shot('running');
  await click('[data-nav="more"]');
  await click('[data-nav="proxy"]');
  await shot('proxyEmpty');
  await click('[data-nav="settings"]');
  await shot('settings');
  await text('浏览器');
  await shot('kernel');
  await click('[data-nav="more"]');
  await click('[data-nav="scripts"]');
  await shot('scripts');
  await click('[data-nav="more"]');
  await click('[data-nav="extensions"]');
  await shot('ext');
  await click('[data-nav="spaces"]');
  await theme('深色');
  win.setContentSize(935, 625);
  await shot('small');
  await click('[data-action="create"]');
  await shot('small-create');
  await click('.modal-head .icon');
  await click('.cover');
  await wait(280);
  await shot('small-tab');
  await click('[data-action="overview"]');
  await theme('浅色');
  console.log('PASS UI');
};
