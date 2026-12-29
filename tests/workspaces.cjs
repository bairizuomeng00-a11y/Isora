const fs = require('node:fs');
const path = require('node:path');

module.exports = async ({ win, run, api, cmd, wait, dir, home, assert, releaseCheck }) => {
  const art = path.resolve(__dirname, '../art');
  const ask = JSON.stringify;
  const until = async (fn, reason) => {
    for (let i = 0; i < 60; i++) {
      const r = await fn();
      if (r) return r;
      await wait(75);
    }
    throw Error(reason + ' timed out: ' + (await run('document.body.innerText.slice(0,360)')));
  };
  const query = (sel) => 'document.querySelector(' + ask(sel) + ')';
  const exists = (sel) => run('!!' + query(sel));
  const ready = (sel) => until(() => exists(sel), sel);
  const click = async (sel) => {
    await ready(sel);
    await run(query(sel) + '.click()');
    await wait(95);
  };
  const fill = async (sel, value) => {
    await ready(sel);
    await run(
      '(()=>{const e=' +
        query(sel) +
        ';Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(e,' +
        ask(value) +
        ');e.dispatchEvent(new Event("input",{bubbles:true}))})()',
    );
    await wait(55);
  };
  const select = async (sel, value) => {
    await ready(sel);
    await run(
      '(()=>{const e=' +
        query(sel) +
        ';e.value=' +
        ask(value) +
        ';e.dispatchEvent(new Event("change",{bubbles:true}))})()',
    );
    await wait(115);
  };
  const text = (sel) => run(query(sel) + '?.innerText');
  const names = () => run('Array.from(document.querySelectorAll(".side-env"),b=>b.innerText.trim())');
  const folders = async () => (await cmd('library')).index;
  const switchTo = async (id) => {
    await click('[data-action="workspace"]');
    await click('[data-folder="' + id + '"]');
    await until(async () => (await folders()).selectedId === id, 'folder switch');
  };
  const createFolder = async (name) => {
    await click('[data-action="workspace"]');
    await click('[data-action="newWorkspace"]');
    await fill('#folder-name', name);
    await click('[data-action="saveFolder"]');
    await until(async () => !(await exists('.dialog')), 'create folder');
    return (await folders()).selectedId;
  };
  const openEditor = async (id = 'default') => {
    await click('[data-action="workspace"]');
    await click('[data-folder="' + id + '"] + .edit-folder');
    await ready('#folder-name');
  };
  const imageSource = (selector = '.mark-preview img') => run(query(selector) + '?.src');
  const uploadIcon = async (filename, drop = false) => {
    const bad = filename === 'bad' || filename === 'huge';
    const content = bad
      ? ''
      : fs.readFileSync(path.join(__dirname, '../assets', filename)).toString('base64');
    const old = await imageSource();
    await run(
      '(' +
        function place(bytes, name, asDrop) {
          const transfer = new DataTransfer();
          const file = new File(
            [
              name === 'huge'
                ? new Uint8Array(10485761)
                : Uint8Array.from(atob(bytes), (c) => c.charCodeAt(0)),
            ],
            name,
            { type: name.endsWith('.png') ? 'image/png' : 'image/jpeg' },
          );
          transfer.items.add(file);
          if (asDrop)
            document
              .querySelector('.space-design')
              .dispatchEvent(
                new DragEvent('drop', { dataTransfer: transfer, bubbles: true, cancelable: true }),
              );
          else {
            const input = document.querySelector('[data-action=iconFile]');
            input.files = transfer.files;
            input.dispatchEvent(new Event('change', { bubbles: true }));
          }
        }.toString() +
        ')(' +
        [ask(content), ask(filename), ask(drop)].join(',') +
        ')',
    );
    if (bad) {
      await ready('.dialog [role="alert"]');
      assert.equal(await imageSource(), old);
    } else {
      await until(async () => (await imageSource()) && (await imageSource()) !== old, 'new thumbnail');
      await until(
        () => run('document.querySelector(".mark-preview img")?.naturalWidth===128'),
        'thumbnail decode',
      );
      assert.equal(await exists('.dialog [role="alert"]'), false);
      await ready('.crop-window');
    }
  };
  const shot = async (name, waitToast = false) => {
    if (waitToast) await until(async () => !(await exists('.toast')), 'waiting for message to clear');
    await run('new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(()=>ok(true))))');
    await wait(275);
    const bad = await run(
      'Array.from(document.querySelectorAll(".sidebar, .content, .popup, .dialog, .metric-strip, .site-grid, .dashboard .page-scroll, .heading, .multi, .side-base, .workspace-switch")).filter(el=>{const b=el.getBoundingClientRect();return b.width>0&&(b.right>innerWidth+1||b.left<0||el.scrollWidth>el.clientWidth+2)}).map(el=>el.className)',
    );
    assert.deepEqual(bad, [], 'layout overflow on ' + name);
    await require('./alignment.cjs')(run, name);
    const image = await win.capturePage();
    fs.mkdirSync(art, { recursive: true });
    fs.writeFileSync(
      path.join(art, name + '.png'),
      image.resize({ width: win.getContentSize()[0] }).toPNG(),
    );
  };
  const visit = async (url, newTab = false) => {
    await cmd(newTab ? 'new' : 'navigate', { url });
    await until(async () => {
      const a = await cmd('init'),
        s = a.spaces.find((x) => x.id === a.active),
        tab = s?.tabs.find((t) => t.id === s.selected);
      return tab?.url === url && !tab?.loading && tab.title === 'Local QA';
    }, 'local navigation');
    await wait(100);
  };
  const now = () => cmd('dashboard', { scope: 'current', days: 7 }),
    all = () => cmd('dashboard', { scope: 'all', days: 7 });
  const closeModal = () => click('.modal-head .icon');
  await ready('.workspace-switch');
  assert.equal(releaseCheck.requests, 1);
  if (process.env.ISORA_WORKSPACES === 'read') {
    const index = await folders();
    assert.equal(index.items.length, 2);
    assert.equal(index.items.find((f) => f.id === index.selectedId).name, '日常');
    assert.deepEqual(await names(), ['个人容器', '工作容器', '资料整理']);
    assert.equal((await now()).containers, 3);
    assert.equal((await now()).tabs, 0);
    assert.equal((await now()).bookmarks, 1);
    const icon = index.items.find((f) => f.id === index.selectedId);
    assert.ok(icon.image.startsWith('data:image/png;base64,'));
    assert.equal(icon.symbol, 'compass');
    assert.equal(await imageSource('.workspace-switch img'), icon.image);
    await openEditor();
    await click('[data-action="restoreSymbol"]');
    await click('[data-action="saveFolder"]');
    assert.equal((await folders()).items[0].image, undefined);
    assert.equal(await exists('.workspace-switch .lucide-compass'), true);
    console.log('PASS saved thumbnail persisted offline, original symbol and color restored');
    console.log('PASS folder selection, container list and dashboard persisted across a full quit');
    return;
  }
  if (process.env.ISORA_WORKSPACES === 'preview') {
    await previews();
    return;
  }
  assert.deepEqual(await names(), ['个人容器', '工作容器']);
  await click('[data-nav="more"]');
  await run("window.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true}))");
  assert.ok(await run('!!document.activeElement.closest(".popup")'));
  await run("window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))");
  await until(async () => !(await exists('.popup')), 'keyboard close menu');
  assert.deepEqual(
    await run('Array.from(document.querySelectorAll(".sidebar nav button"),b=>b.innerText)'),
    ['仪表盘', '空间总览', '更多'],
  );
  assert.equal(
    await exists('.sidebar .brand,.sidebar em,.side-theme,.heading .count,.side-group,.footnote'),
    false,
  );
  assert.equal(await text('[data-nav="settings"]'), '设置');
  const [one, two] = await api('envList');
  assert.deepEqual((await folders()).membership, { [one.id]: 'default', [two.id]: 'default' });
  await ready('.core-notice');
  assert.ok((await text('.core-notice')).includes('v1.20.0'));
  await shot('update-notice');
  await click('.core-notice');
  assert.equal(await text('.heading h1'), '代理与订阅');
  await ready('[data-action="installCore"]');
  assert.equal(releaseCheck.requests, 1);
  releaseCheck.fail = true;
  await assert.rejects(api('mihomoCheckUpdate'));
  await until(async () => (await text('.dialog')).includes('6 小时后重试'), 'offline feedback');
  assert.ok(await exists('.core-notice'));
  releaseCheck.fail = false;
  releaseCheck.version = 'v1.19.36';
  await click('[data-action="checkCore"]');
  await until(async () => !(await exists('.core-notice')), 'reminder clears');
  assert.equal(releaseCheck.requests, 3);
  assert.equal(releaseCheck.api, 0);
  releaseCheck.interruptions = 1;
  const latest = await api('mihomoCheckUpdate');
  assert.equal(latest.version, 'v1.19.36');
  assert.equal(releaseCheck.requests, 5);
  assert.deepEqual(releaseCheck.routes.slice(-2), ['PROXY 127.0.0.1:7897', 'SOCKS5 127.0.0.1:7897']);
  assert.equal(releaseCheck.api, 0);
  await assert.rejects(api('mihomoDownload', latest.downloadUrl), /请求额度暂时用尽/);
  assert.equal(releaseCheck.api, 1);
  assert.equal(releaseCheck.requests, 5);
  console.log(
    'PASS HEAD-only version lookup, transient retry on same port, quota response stops installation',
  );
  assert.equal((await api('mihomoStatus')).version, 'v1.19.36');
  assert.equal(await text('.github-route'), '127.0.0.1:7897');
  const source = await api('proxyAddSub', home + 'to-github', 'route');
  assert.equal(source.nodeCount, 1);
  assert.equal(releaseCheck.subscriptions, 1);
  await api('proxyDeleteSource', source.id);
  assert.equal((await api('appCheckUpdate')).latestVersion, '9.0.0');
  console.log(
    'PASS 7897 isolated route for releases, app check, release redirects and GitHub subscription',
  );
  await closeModal();
  await click('[data-nav="settings"]');
  assert.equal((await text('.settings-pane')).includes('Mihomo'), false);
  assert.equal(await exists('.settings-pane [title="跟随系统"]'), true);
  await click('.settings-pane .block .btn');
  await ready('.keys');
  await closeModal();
  console.log('PASS navigation order, settings and update notice, no automatic install, offline cache');
  await click('[data-nav="spaces"]');
  await click('[data-action="workspace"]');
  await click('.edit-folder');
  assert.equal(await exists('[data-action="deleteFolder"]'), false);
  await fill('#folder-name', '日常');
  assert.equal(await run('document.querySelectorAll("[data-symbol]").length'), 16);
  assert.equal(await exists('.dialog .lucide-folder,.sidebar .lucide-folder'), false);
  await click('[data-symbol="compass"]');
  await click('.folder-color[title="绿色"]');
  await click('[data-action="saveFolder"]');
  assert.equal((await folders()).items[0].color, 'green');
  assert.equal(await exists('.workspace-switch .lucide-compass'), true);
  await openEditor();
  await uploadIcon('cover2.jpg');
  const first = await imageSource();
  await fill('.crop-options input', '1.6');
  assert.notEqual(await imageSource(), first);
  await run(
    'document.querySelector(".crop-window").dispatchEvent(new KeyboardEvent("keydown",{key:"ArrowDown",bubbles:true}))',
  );
  await wait(50);
  await click('[title="重置裁剪"]');
  assert.ok((await imageSource()) === first, 'reset returns to the original centered crop');
  await uploadIcon('bad');
  assert.match(await text('.dialog [role="alert"]'), /PNG/);
  await uploadIcon('huge', true);
  assert.match(await text('.dialog [role="alert"]'), /10 MB/);
  await uploadIcon('mark.png', true);
  await closeModal();
  assert.equal((await folders()).items[0].image, undefined);
  await openEditor();
  await uploadIcon('cover1.jpg', true);
  const stored = await imageSource();
  assert.ok(stored.length < 100000);
  await click('[data-action="saveFolder"]');
  assert.equal((await folders()).items[0].image, stored);
  assert.equal(await imageSource('.workspace-switch img'), stored);
  await openEditor();
  await uploadIcon('cover0.jpg');
  await closeModal();
  assert.equal((await folders()).items[0].image, stored);
  console.log(
    'PASS presets, upload, drag and drop, zoom/reset, invalid/oversize rejection, cancel and replace',
  );
  const group = await createFolder('项目资料');
  assert.deepEqual(await names(), []);
  assert.equal(await exists('.space-card'), false);
  await click('[data-action="create"]');
  await fill('#envName', '资料整理');
  await click('[data-action="save"]');
  const third = (await api('envList')).find((e) => e.name === '资料整理');
  assert.equal((await folders()).membership[third.id], group);
  assert.deepEqual(await names(), ['资料整理']);
  await click('.side-env');
  await ready('.browser');
  await visit(home + 'A');
  await cmd('bookmark');
  await cmd('reload');
  await until(async () => (await now()).visits === 2, 'second real load');
  await api('scriptRun', third.id, 'localStorage.moved="yes";true');
  await cmd('editExt', { id: third.id, action: 'add' });
  await visit(home + 'child', true);
  await click('[data-action="overview"]');
  await ready('.overview');
  assert.equal((await now()).visits, 3);
  assert.equal((await now()).bookmarks, 1);
  assert.equal((await now()).tabs, 2);
  await switchTo('default');
  assert.deepEqual(await names(), ['个人容器', '工作容器']);
  await click('[data-nav="dashboard"]');
  await ready('[data-metric="网站"]');
  assert.equal(await text('[data-metric="访问次数"]'), '0');
  assert.equal((await now()).sites.length, 0);
  assert.equal((await all()).sites[0].host, '127.0.0.1');
  await click('[title="所有空间"]');
  await ready('.site-tr');
  assert.equal(await text('[data-metric="容器"]'), '3 个容器');
  assert.equal(await text('[data-metric="访问次数"]'), '3');
  assert.equal(await text('[data-metric="网页标签"]'), '2');
  assert.equal(await text('[data-metric="书签"]'), '1');
  await select('.dashboard select', '30');
  assert.equal(await run('document.querySelectorAll(".chart-point").length'), 30);
  await fill('#site-search', 'no-site');
  assert.equal(await exists('.site-tr'), false);
  await fill('#site-search', '资料整理');
  await click('[title="已收藏"]');
  await click('.site-tr');
  await click('[data-locate="' + third.id + '"]');
  await ready('.browser');
  assert.equal((await folders()).selectedId, group);
  const meta = await cmd('init'),
    s = meta.spaces.find((t) => t.id === third.id);
  assert.equal(meta.active, third.id);
  assert.equal(s.tabs.find((t) => t.id === s.selected).url, home + 'A');
  assert.equal(win.contentView.children.filter((v) => v.getVisible()).length, 1);
  console.log('PASS real visits, bookmark/tab totals, period, search, cross-folder jump to exact tab');

  await click('[data-action="overview"]');
  await ready('.side-env');
  await click('.env-more');
  await click('[data-action="moveContainer"]');
  await ready('[data-to="default"] .workspace-mark img');
  assert.equal(await imageSource('[data-to="default"] img'), stored);
  await click('[data-to="default"]');
  assert.equal((await folders()).membership[third.id], 'default');
  assert.equal((await api('envStatusAll'))[third.id].running, true);
  assert.deepEqual(await names(), []);
  await switchTo('default');
  assert.deepEqual(await names(), ['个人容器', '工作容器', '资料整理']);
  await click('[data-container="' + third.id + '"]');
  await ready('.browser');
  assert.equal((await api('scriptRun', third.id, 'localStorage.moved')).result, 'yes');
  await api('envClose', third.id);
  await ready('.overview');
  assert.equal((await now()).visits, 3);
  assert.equal((await now()).tabs, 0);
  assert.equal((await now()).bookmarks, 1);
  await click('[data-container="' + third.id + '"]');
  await ready('.browser');
  await until(async () => {
    const reopened = (await cmd('init')).spaces.find((t) => t.id === third.id);
    return reopened.tabs[0].title === 'Local QA' && !reopened.tabs[0].loading && reopened.ext[0]?.loaded;
  }, 'restored tab and extension');
  assert.deepEqual(
    (await api('scriptRun', third.id, '[localStorage.moved,document.querySelector("h1").textContent]'))
      .result,
    ['yes', 'Local session A'],
  );
  await cmd('clearHistory');
  assert.equal((await now()).visits, 0);
  assert.equal((await now()).bookmarks, 1);
  await api('settingsSave', { ...(await api('settingsGet')), history: false });
  await visit(home + 'disabled');
  assert.equal((await now()).visits, 0);
  await api('envClose', third.id);
  await ready('.overview');
  console.log(
    'PASS moving a running container keeps its ID, session, storage, bookmarks, extension and existing tabs',
  );
  await click('[title="批量选择"]');
  await click('.multi input');
  await click('[data-action="moveBatch"]');
  await click('[data-to="' + group + '"]');
  assert.deepEqual(await names(), []);
  assert.equal((await now()).containers, 0);
  await switchTo(group);
  assert.deepEqual(await names(), ['个人容器', '工作容器', '资料整理']);
  await click('[data-action="workspace"]');
  await click('[data-folder="' + group + '"] + .edit-folder');
  await click('[data-action="deleteFolder"]');
  assert.ok((await text('.folder-prompt')).includes('3 个容器'));
  await click('[data-action="saveFolder"]');
  assert.equal((await folders()).selectedId, 'default');
  assert.equal((await folders()).items.length, 1);
  assert.equal((await now()).containers, 3);
  assert.equal((await now()).bookmarks, 1);
  assert.equal((await now()).visits, 0);
  await createFolder('另一个空间');
  await switchTo('default');
  assert.equal((await now()).containers, 3);
  console.log('PASS clearing history, disabled history, batch move and non-destructive workspace deletion');

  async function previews() {
    // This suite is restricted to synthetic, temporary fixtures. The installed app never seeds a dashboard.
    assert.ok(dir.startsWith(path.resolve(__dirname, '../.test') + path.sep));
    const initial = await api('envList');
    const a = initial[0].id,
      b = initial[1].id;
    await api('envUpdate', b, { proxyMode: 'simple', proxySimple: 'http://127.0.0.1:39472' });
    const c = (await api('envCreate', { name: '阅读收藏', cover: 2 })).id;
    const project = await createFolder('项目协作');
    const d = (await api('envCreate', { name: '设计资料', cover: 3 })).id;
    await openEditor(project);
    await click('[data-symbol="orbit"]');
    await shot('workspace-icons', true);
    await uploadIcon('cover3.jpg');
    await fill('.crop-options input', '1.32');
    await shot('workspace-picture');
    await click('[data-action="saveFolder"]');
    await ready('.workspace-switch img');
    await switchTo('default');
    const seed = (id, rows, star) => {
      const base = path.join(dir, 'profiles', id, 'chrome_data');
      fs.mkdirSync(base, { recursive: true });
      const toUrl = (host) => 'https://' + host + '/';
      const when = (i) => {
        const date = new Date();
        date.setDate(date.getDate() + i - 6);
        date.setMinutes(date.getMinutes() - 13);
        return date;
      };
      const key = (date) =>
        [
          date.getFullYear(),
          String(date.getMonth() + 1).padStart(2, '0'),
          String(date.getDate()).padStart(2, '0'),
        ].join('-');
      const history = rows.map(([host, values], j) => {
        const last = values.findLastIndex((v) => v > 0);
        return {
          url: toUrl(host),
          title: host,
          time: when(last).getTime() - j * 1000000,
          days: Object.fromEntries(values.map((v, i) => [key(when(i)), v])),
        };
      });
      const bookmarks = star.map((host) => ({ url: toUrl(host), title: host }));
      fs.writeFileSync(
        path.join(base, 'space-state.json'),
        JSON.stringify({ history, bookmarks, pages: [], index: 0 }),
      );
    };
    seed(
      a,
      [
        ['developer.apple.com', [2, 5, 2, 4, 3, 7, 4]],
        ['github.com', [1, 2, 3, 5, 2, 4, 3]],
        ['linear.app', [0, 1, 0, 2, 2, 0, 2]],
      ],
      ['github.com', 'developer.apple.com'],
    );
    seed(
      b,
      [
        ['figma.com', [1, 3, 1, 5, 2, 3, 3]],
        ['github.com', [1, 2, 1, 3, 0, 3, 2]],
        ['notion.so', [1, 0, 0, 0, 1, 0, 0]],
      ],
      ['figma.com', 'linear.app'],
    );
    seed(
      c,
      [
        ['developer.mozilla.org', [1, 1, 0, 2, 1, 4, 0]],
        ['wikipedia.org', [0, 1, 0, 1, 1, 1, 0]],
      ],
      ['developer.mozilla.org'],
    );
    seed(
      d,
      [
        ['github.com', [1, 2, 2, 2, 1, 4, 1]],
        ['design.apple.com', [1, 0, 0, 0, 1, 0, 0]],
      ],
      ['design.apple.com'],
    );
    await api('envLaunch', a, false, true);
    await api('envLaunch', b, false, true);
    await click('[data-nav="dashboard"]');
    await ready('.site-tr');
    await shot('dashboard', true);
    await click('[title="所有空间"]');
    await until(async () => (await text('[data-metric="容器"]')) === '4 个容器', 'all containers');
    await shot('dashboard-all');
    await click('[data-host="github.com"]');
    await shot('dashboard-site');
    await closeModal();
    await click('[data-nav="settings"]');
    await click('.settings-pane [title="深色"]');
    await click('[data-nav="dashboard"]');
    await ready('.site-tr');
    await shot('dashboard-dark');
    await select('.dashboard select', '30');
    win.setContentSize(920, 610);
    await wait(280);
    await shot('dashboard-narrow');
    await openEditor();
    await shot('workspace-icons-dark');
    await uploadIcon('cover0.jpg');
    await shot('workspace-picture-dark');
    await closeModal();
    await click('[data-nav="spaces"]');
    await click('[title="批量选择"]');
    await click('.multi input');
    await shot('narrow-batch');
    win.setContentSize(1320, 850);
    await wait(260);
    await click('[data-nav="settings"]');
    await click('.settings-pane [title="浅色"]');
    await click('[data-nav="spaces"]');
    await shot('workspace-overview');
    await click('[data-action="workspace"]');
    await shot('workspace-picker');
    await click('[data-folder="' + project + '"]');
    await click('[data-action="workspace"]');
    await click('[data-action="newWorkspace"]');
    await shot('new-workspace');
    await fill('#folder-name', '项目协作');
    await click('[data-action="saveFolder"]');
    await ready('.dialog [role="alert"]');
    await fill('#folder-name', '跨团队项目·资料归档与技术文档检索工作区'.repeat(2));
    await click('[data-action="saveFolder"]');
    await ready('.side-create');
    await click('[data-action="create"]');
    await fill('#envName', '海外开发和应用测试浏览器容器-项目文档-二十六号');
    await fill('.dialog input[type=number]', '24');
    await click('[data-action="save"]');
    await until(async () => (await names()).length === 24, 'long scroll list');
    win.setContentSize(920, 610);
    await wait(260);
    await shot('stress-compact', true);
    assert.deepEqual(
      await run('Array.from(document.querySelectorAll(".side-env .batch-suffix"),el=>el.textContent)'),
      Array.from({ length: 24 }, (_, i) => '-' + String(i + 1).padStart(3, '0')),
    );
    assert.ok(
      await run(
        'Array.from(document.querySelectorAll(".side-env .batch-suffix,.card-label .batch-suffix")).every(el=>el.getBoundingClientRect().right<=el.parentElement.getBoundingClientRect().right+0.5)',
      ),
    );
    assert.ok(
      await run(
        'document.querySelector(".side-lower").scrollHeight>document.querySelector(".side-lower").clientHeight',
      ),
    );
    await click('[data-action="workspace"]');
    await shot('stress-folders');
    await click('[data-folder="default"]');
    win.setContentSize(1700, 980);
    await wait(260);
    await shot('wide-overview');
    console.log('PASS synthetic screenshots, all scopes and narrow screen alignment');
  }
};
