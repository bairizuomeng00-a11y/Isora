const fs = require('node:fs'),
  path = require('node:path');
const { surface, storage } = require('./locale-audit.cjs');
const { threads } = require('./locale-site.cjs');
module.exports = async ({ webContents, api, cmd, wait, assert, dir, home }) => {
  const log = { contexts: {}, checks: 0, issues: [], headers: {}, environment: {} };
  const init = await cmd('init');
  assert.equal(init.sharedStartupReady, true, 'the shared-worker startup channel is not active');
  const page = home + 'locale/page';
  const userAgents = new Map();
  const baseline = {
    language: 'en-US',
    timezone: 'America/Los_Angeles',
    platform: 'MacIntel',
    architecture: 'arm',
    deviceMemory: 8,
    hardwareConcurrency: 8,
    screenPreset: '1440x900',
    devicePixelRatio: 2,
    geoLatitude: 37.77,
    geoLongitude: -122.42,
  };
  const custom = {
    ...baseline,
    hardwareConcurrency: 4,
    deviceMemory: 4,
    platform: 'Win32',
    architecture: 'x86',
    language: 'fr-FR',
    timezone: 'Europe/Paris',
    dateLocale: 'ja-JP',
    numberLocale: 'de-DE',
    workerLanguage: 'it-IT',
    workerFallbacks: ['fr-FR', 'en-US'],
  };
  const read = process.env.ISORA_STAGE === 'read';
  const definitions = [baseline, custom];
  const profiles = [];
  const markerFile = path.join(dir, 'qa-environments.json');
  if (read) profiles.push(...JSON.parse(fs.readFileSync(markerFile)));
  else {
    for (const [i, fpOverride] of definitions.entries()) {
      const env = await api('envCreate', {
        name: 'Locale fixture ' + i,
        homePage: home + 'locale/bounce',
        fpOverride,
      });
      await api('envUpdate', env.id, { fingerprint: { ...env.fingerprint, canvasSeed: 27 } });
      profiles.push(env.id);
    }
    fs.writeFileSync(markerFile, JSON.stringify(profiles));
  }
  const run = async (id, code) => (await api('scriptRun', id, code)).result;
  const ready = async (id) => {
    for (let i = 0; i < 90; i++) {
      try {
        if (
          await run(
            id,
            'location.href===' +
              JSON.stringify(page) +
              ' && document.readyState==="complete" && !!window.early',
          )
        )
          return;
      } catch {}
      await wait(80);
    }
    throw Error('Test document did not finish loading');
  };
  function check(label, actual, expected) {
    log.checks++;
    if (JSON.stringify(actual) !== JSON.stringify(expected)) {
      log.issues.push({ label, actual, expected });
    }
  }
  function inspect(name, record, def, worker) {
    if (!record?.first) {
      log.issues.push({ label: name, actual: record?.error || 'missing' });
      return;
    }
    const d = def.dateLocale || def.language,
      n = def.numberLocale || def.language;
    const tag = (worker && def.workerLanguage) || def.language;
    const languages = [tag, ...((worker && def.workerFallbacks) || [])];
    const date = new Date('2026-11-23T14:27:00Z');
    const opt = { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' };
    const want = {
      language: tag,
      languages,
      date: d,
      number: n,
      timezone: def.timezone,
      cpu: def.hardwareConcurrency,
      memory: def.deviceMemory,
      platform: def.platform,
      uaPlatform: def.platform === 'Win32' ? 'Windows' : 'macOS',
      uaSerialized: def.platform === 'Win32' ? 'Windows' : 'macOS',
      mobile: false,
      appPlatform: def.platform,
      dateExample: date.toLocaleDateString(d, opt),
      numberExample: (12345.67).toLocaleString(n),
      bigint: BigInt(1000000).toLocaleString(n),
      explicitTimezone: 'UTC',
      fallbackIntl: def.language,
      explicitDate: date.toLocaleDateString('de-DE', opt),
      explicitNumber: (12345.67).toLocaleString('de-DE'),
      emptyDate: d,
      emptyNumber: n,
    };
    for (const [k, value] of Object.entries(want))
      for (const when of ['first', 'now']) check(name + '/' + when + '/' + k, record[when]?.[k], value);
    {
      check(name + '/metadata/platform', record.high?.platform, want.uaPlatform);
      check(
        name + '/metadata/version',
        record.high?.platformVersion,
        def.platform === 'Win32' ? '15.0.0' : '14.0.0',
      );
      check(name + '/metadata/arch', record.high?.architecture, def.architecture);
      check(name + '/metadata/bitness', record.high?.bitness, '64');
    }
    if (record.request?.hintPlatform !== undefined)
      check(name + '/header/platform', record.request.hintPlatform, want.uaPlatform);
    const {
      language,
      date: dateTag,
      number,
      timezone,
      platform,
      cpu,
      memory,
      uaPlatform,
    } = record.first;
    log.contexts[name] = {
      language,
      languages: record.first.languages,
      date: dateTag,
      number,
      timezone,
      platform,
      cpu,
      memory,
      uaPlatform,
    };
  }
  async function probe(i, label) {
    const id = profiles[i],
      def = definitions[i];
    await ready(id);
    const header = await run(id, 'window.navLang');
    check(label + '/navigation', header, def.language);
    const top = await run(id, 'metadata.then(high=>({first:window.early,now:window.readPrefs(),high}))');
    inspect(label + '/page', top, def, false);
    check(label + '/page/UA', top.first.userAgent === userAgents.get(id), true);
    const result = await run(id, '(' + threads.toString() + ')()');
    for (const [name, rec] of Object.entries(result)) {
      inspect(label + '/' + name, rec, def, !name.endsWith('Frame'));
      check(label + '/' + name + '/UA', rec.first?.userAgent === userAgents.get(id), true);
      if (rec.request) {
        const { agent, language, forward } = rec.request;
        log.headers[label + '/' + name] = {
          language,
          forward,
          jsFirst: rec.first?.userAgent === userAgents.get(id),
          jsNow: rec.now?.userAgent === userAgents.get(id),
          requestMatches: agent === userAgents.get(id),
          engineInUA: /Electron/i.test(rec.first.userAgent),
        };
        check(label + '/' + name + '/no forwarded', forward, []);
        check(label + '/' + name + '/request UA', agent === userAgents.get(id), true);
        check(label + '/' + name + '/current UA', rec.now?.userAgent === userAgents.get(id), true);
        const tags = [def.workerLanguage || def.language, ...(def.workerFallbacks || [])];
        check(
          label + '/' + name + '/HTTP languages',
          language.split(',').map((v) => v.split(';')[0].trim()),
          tags,
        );
      }
    }
    const echo = await run(id, 'fetch("/locale/echo").then(r=>r.json())');
    if (echo.hintPlatform !== undefined)
      check(label + '/page/header/platform', echo.hintPlatform, top.first.uaPlatform);
    check(label + '/request-language', echo.language, def.language);
    check(label + '/request-user-agent', echo.agent === top.first.userAgent, true);
    check(label + '/forwarded', echo.forward, []);
    log.headers[label] = {
      navigation: header,
      fetch: echo.language,
      clientHints: echo.hints,
      forwarded: echo.forward,
    };
    console.log(
      'Locale check',
      label,
      'page +',
      Object.keys(result).length,
      'contexts, issues',
      log.issues.length,
      JSON.stringify(log.issues.slice(0, 2)),
    );
  }
  for (const env of await api('envList'))
    if (profiles.includes(env.id)) userAgents.set(env.id, env.userAgent);
  await api('envLaunch', profiles[0]);
  await ready(profiles[0]);
  await api('envLaunch', profiles[1]);
  await ready(profiles[1]);
  for (const [i, id] of profiles.entries()) {
    const expected = 'AB'[i];
    const stored = await run(id, '(' + storage.toString() + ')("' + expected + '",true)');
    check('initial indexedDB ' + i, stored.db, read ? expected : '');
    check('initial CacheStorage ' + i, stored.cache, read ? expected : '');
    check('initial sessionStorage ' + i, stored.tab, '');
    const was = await run(id, 'localStorage.getItem("localeQA")');
    check('initial storage ' + i, was, read ? expected : null);
    check(
      'initial session ' + i,
      await run(id, 'fetch("/locale/echo").then(r=>r.json()).then(x=>x.marker)'),
      read ? expected : '',
    );
    if (!read)
      await run(
        id,
        'document.cookie="localQA=' +
          expected +
          '; Path=/; Max-Age=86400; SameSite=Lax"; localStorage.setItem("localeQA","' +
          expected +
          '");true',
      );
  }
  await probe(0, 'A');
  await probe(1, 'B');
  if (process.env.ISORA_LOCALE_STRESS) {
    const exercise = async (i, blob) => {
      const source =
        'const readPrefs=' +
        window.readPrefs.toString() +
        ';const first=readPrefs();const metadata=navigator.userAgentData.getHighEntropyValues(["architecture","bitness","platformVersion"]);self.onconnect=async e=>{e.ports[0].postMessage({first,now:readPrefs(),high:await metadata});self.close()}';
      const path = blob
        ? URL.createObjectURL(new Blob([source], { type: 'text/javascript' }))
        : '/locale/shared.js?test=' + i;
      try {
        return await new Promise((resolve) => {
          const w = new SharedWorker(path, {
            name: 'Shared' + i,
            type: i % 4 >= 2 ? 'module' : 'classic',
          });
          w.port.onmessage = (e) => {
            resolve(e.data);
            w.port.close();
          };
          w.onerror = () => resolve({ error: 'error' });
          setTimeout(() => resolve({ error: 'timeout' }), 2600);
        });
      } finally {
        if (blob) URL.revokeObjectURL(path);
      }
    };
    for (let j = 0; j < 32; j++) {
      const kind = ['classic', 'blob', 'module', 'module-blob'][j % 4];
      const rec = await run(
        profiles[1],
        '(' + exercise.toString() + ')(' + j + ',' + (j % 2 === 1) + ')',
      );
      inspect('stress/' + kind + '/' + j, rec, custom, true);
    }
    console.log('Stress shared workers', log.issues.length, 'differences');
  }
  for (const [i, id] of profiles.entries()) {
    const name = 'AB'[i],
      info = await run(id, '(' + surface.toString() + ')()');
    log.environment[name] = info;
    check(name + '/Canvas source', info.canvasUnchanged, true);
    check(name + '/Canvas repeat export', info.canvasStable, true);
    check(
      name + '/no local UDP candidates',
      info.ice.filter((v) => v.includes('/udp/')),
      [],
    );
    check(
      name + '/worker fetch language',
      info.worker.header,
      i ? 'it-IT,fr-FR;q=0.9,en-US;q=0.8' : 'en-US',
    );
    check(name + '/worker request forwarded', info.worker.forwarded, []);
    check(name + '/worker request agent', info.worker.agentMatches, true);
    check(
      name + '/worker language',
      info.worker.language,
      definitions[i].workerLanguage || definitions[i].language,
    );
    for (const prop of ['plural', 'collator']) {
      check(name + '/page/' + prop, info[prop], definitions[i].language);
      check(name + '/worker/' + prop, info.worker[prop], definitions[i].language);
    }
    check(name + '/screen', info.screen.slice(0, 3), [1440, 900, 2]);
    check(name + '/no hidden grants', Object.values(info.permissions).includes('granted'), false);
    check(name + '/no host API', info.isolation, {
      node: 'undefined',
      bridge: 'undefined',
      process: 'undefined',
    });
    check(name + '/tab state', (await run(id, '(' + storage.toString() + ')("",false)')).tab, name);
    console.log(
      'Web surface',
      name,
      'permission grants',
      Object.values(info.permissions).filter((v) => v === 'granted').length,
      'ICE candidate types',
      info.ice.length,
    );
  }
  await cmd('reload');
  await wait(500);
  await probe(1, 'B-reload');
  await api('envClose', profiles[0]);
  await wait(150);
  await api('envLaunch', profiles[0]);
  await ready(profiles[0]);
  await probe(0, 'A-reopen');
  for (const [i, id] of profiles.entries()) {
    const recheck = await run(id, '(' + storage.toString() + ')("",false)');
    check('retained indexedDB ' + i, recheck.db, 'AB'[i]);
    check('retained CacheStorage ' + i, recheck.cache, 'AB'[i]);
    check('tab lifetime ' + i, recheck.tab, i ? 'B' : '');
    check(
      'retained session ' + i,
      await run(id, 'fetch("/locale/echo").then(r=>r.json()).then(x=>x.marker)'),
      'AB'[i],
    );
    check('isolated storage ' + i, await run(id, 'localStorage.getItem("localeQA")'), 'AB'[i]);
  }
  // A separate tab reuses the container's shared worker. A link opening a
  // new window must also inherit language on its very first script.
  await cmd('new', { url: page });
  await wait(220);
  await probe(0, 'A-new-tab');
  await cmd('close');
  await wait(160);
  await run(
    profiles[0],
    '(()=>{const a=document.createElement("a");a.href="/locale/page?popup";a.target="_blank";document.body.append(a);a.click();return true})()',
  );
  for (let j = 0; j < 60; j++) {
    if (await run(profiles[0], 'location.search==="?popup"&&!!window.early').catch(() => false)) break;
    await wait(70);
  }
  const popup = await run(
    profiles[0],
    'metadata.then(high=>({first:window.early,now:window.readPrefs?.(),header:window.navLang,search:location.search,high}))',
  );
  check('A-popup/url', popup.search, '?popup');
  check('A-popup/navigation', popup.header, baseline.language);
  inspect('A-popup/page', popup, baseline, false);
  if (popup.search === '?popup') await cmd('close');
  await wait(130);
  if (process.env.ISORA_LOCALE_EDIT) {
    // Change an existing profile rather than creating a fresh worker store.
    await api('envClose', profiles[1]);
    await wait(200);
    const env = (await api('envList')).find((x) => x.id === profiles[1]);
    const replacement = {
      ...env.fingerprint,
      language: 'de-DE',
      timezone: 'Europe/Berlin',
      workerLanguage: 'es-ES',
      workerFallbacks: ['de-DE'],
      dateLocale: 'en-GB',
      numberLocale: 'fr-CA',
    };
    await api('envUpdate', profiles[1], { fingerprint: replacement });
    definitions[1] = replacement;
    await api('envLaunch', profiles[1]);
    await probe(1, 'B-changed');
    await api('envClose', profiles[1]);
    await wait(130);
    await api('envUpdate', profiles[1], { fingerprint: env.fingerprint });
  }
  const out = path.join(dir, 'language-' + (read ? 'read' : 'write') + '.json');
  fs.writeFileSync(out, JSON.stringify(log, null, 2));
  console.log('Web locale checks:', log.checks, 'issues', log.issues.length);
  for (const id of profiles) await api('envClose', id);
  assert.deepEqual(log.issues.slice(0, 5), []);
  console.log('PASS isolated locale', read ? 'read' : 'write', log.checks);
};
