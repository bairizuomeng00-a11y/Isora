// Optional, test profile only. Sample Chromium's actual CSS timeline at 60 fps,
// so compression or a slow screenshot cannot cause dropped frames in the preview.
const fs = require('node:fs');
const path = require('node:path');

module.exports = async ({ win, dir, run, wait, assert }) => {
  const out = path.join(dir, 'frames');
  fs.mkdirSync(out, { recursive: true });
  const frame = (n) => path.join(out, String(n).padStart(4, '0') + '.png');
  const region = { x: 284, y: 72, width: 752, height: 706 };
  let i = 0;
  const capture = async (ticks = 1) => {
    await run('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))');
    const image = await win.capturePage(region);
    const first = frame(i++);
    fs.writeFileSync(first, image.toPNG());
    for (let j = 1; j < ticks; j++) fs.linkSync(first, frame(i++));
  };
  await capture(48);
  for (const name of ['proxy', 'fp', 'general']) {
    const duration = await run(`(async()=>{
      document.querySelector('#editor-tab-${name}').click();
      await Promise.resolve();
      const nav=document.querySelector('.editnav');
      const all=nav.getAnimations({subtree:true});
      for(const a of all) {a.pause(); a.currentTime=0;}
      window.previewAnimations=all;
      return all.find(a=>a.transitionProperty==='transform')?.effect.getTiming().duration;
    })()`);
    assert.equal(duration, 240);
    for (let t = 0; t < duration; t += 1000 / 60) {
      await run('for(const a of window.previewAnimations) a.currentTime=' + t);
      await capture();
    }
    await run('for(const a of window.previewAnimations) a.finish(); delete window.previewAnimations;');
    await wait(45);
    await capture(name === 'general' ? 28 : 62);
  }
  console.log('Captured editor frames at 60 fps', i);
};
