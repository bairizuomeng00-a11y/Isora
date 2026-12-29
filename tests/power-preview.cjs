// Optional QA capture of the real application transition, sampled from the Chromium timeline.
const fs = require('node:fs');
const path = require('node:path');
module.exports = async ({ win, run, wait, assert, dir, button, card }) => {
  const out = path.join(dir, 'frames');
  fs.mkdirSync(out, { recursive: true });
  const file = (i) => path.join(out, String(i).padStart(4, '0') + '.png');
  const box = await run(
    '(()=>{const rect=document.querySelector(' +
      JSON.stringify(card) +
      ').getBoundingClientRect();return {x:Math.round(rect.left-14),y:Math.round(rect.top-14),width:Math.ceil((rect.width+28)/2)*2,height:Math.ceil((rect.height+28)/2)*2}})()',
  );
  let i = 0;
  async function capture(ticks = 1) {
    await run('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true))))');
    const image = await win.capturePage(box);
    const p = file(i++);
    fs.writeFileSync(p, image.toPNG());
    for (let f = 1; f < ticks; f++) fs.linkSync(p, file(i++));
  }
  await capture(44);
  for (const action of ['stopContainer', 'startContainer']) {
    const times = await run(`(async()=>{
      const b=document.querySelector(${JSON.stringify(button)});
      b.click();
      for(let step=0;step<80;step++){
        await new Promise(resolve=>requestAnimationFrame(resolve));
        const anims=b.getAnimations({subtree:true});
        if(b.dataset.action==="${action}" && anims.some(a=>a.transitionProperty==='d')){
          window.demo=anims.filter(a=>!!a.transitionProperty);
          for(const item of window.demo){item.pause();item.currentTime=0;}
          return window.demo.map(a=>a.effect.getTiming().duration);
        }
      }
      return [];
    })()`);
    assert.ok(
      times.includes(240) && times.includes(285),
      'Missing real path and rotation transitions: ' + times,
    );
    await wait(95);
    const shapes = new Set();
    for (let t = 0; t < Math.max(...times); t += 1000 / 60) {
      shapes.add(
        await run(
          '(()=>{for(const item of window.demo)item.currentTime=' +
            t +
            ';return getComputedStyle(document.querySelector(' +
            JSON.stringify(button + ' path') +
            ')).d})()',
        ),
      );
      await capture();
    }
    assert.ok(shapes.size > 9);
    await run('for(const item of window.demo)item.finish();delete window.demo;');
    await capture(action === 'stopContainer' ? 62 : 26);
  }
  console.log('PASS captured power toggle at 60 fps', i, 'frames');
};
