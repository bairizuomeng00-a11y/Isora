// Optional local integration test for Chrome compatibility mode. Do not attach
// to an existing browser or use any saved profile. Only loopback is accessible.
const fs = require('node:fs'),
  path = require('node:path'),
  http = require('node:http');
const { spawn } = require('node:child_process'),
  { setTimeout: wait } = require('node:timers/promises');
const assert = require('node:assert/strict');
const { serve, threads } = require('./locale-site.cjs');
const chrome =
  process.env.ISORA_TEST_CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const tmp = path.join(__dirname, '..', '.test');
fs.mkdirSync(tmp, { recursive: true });
const root = fs.mkdtempSync(path.join(tmp, 'chrome-'));
const entry = path.join(root, 'app.cjs');
require('esbuild').buildSync({
  stdin: {
    contents:
      'export {CdpClient} from "./src/main/cdp-client"; export {generateFingerprintWithOverride} from "./src/main/fingerprint";',
    resolveDir: path.resolve(__dirname, '..'),
  },
  bundle: true,
  platform: 'node',
  format: 'cjs',
  packages: 'external',
  outfile: entry,
});
const { CdpClient, generateFingerprintWithOverride } = require(entry);
const server = http.createServer(serve);
async function test() {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const page = 'http://127.0.0.1:' + server.address().port + '/locale/page';
  const custom = {
    hardwareConcurrency: 4,
    deviceMemory: 4,
    language: 'fr-FR',
    dateLocale: 'ja-JP',
    numberLocale: 'de-DE',
    workerLanguage: 'it-IT',
    workerFallbacks: ['fr-FR', 'en-US'],
    timezone: 'Europe/Paris',
    platform: 'Win32',
    screenPreset: '1366x768',
    devicePixelRatio: 1,
  };
  const def = process.env.ISORA_TEST_DEFAULT
    ? {
        language: 'en-US',
        timezone: 'America/Los_Angeles',
        platform: 'MacIntel',
        screenPreset: '1366x768',
        devicePixelRatio: 1,
      }
    : custom;
  const { fingerprint, userAgent } = generateFingerprintWithOverride(def);
  const proc = spawn(
    chrome,
    [
      '--headless=new',
      '--remote-debugging-port=0',
      '--remote-debugging-address=127.0.0.1',
      '--user-data-dir=' + root,
      '--lang=' + def.language,
      '--accept-lang=' + def.language,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-sync',
      '--disable-extensions',
      '--disable-component-update',
      '--disable-background-networking',
      '--disable-quic',
      '--force-webrtc-ip-handling-policy=disable_non_proxied_udp',
      '--metrics-recording-only',
      '--proxy-server=http://127.0.0.1:1',
      '--proxy-bypass-list=localhost;127.0.0.1',
      '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost',
      '--user-agent=' + userAgent,
      'about:blank',
    ],
    { stdio: 'ignore' },
  );
  const done = new Promise((resolve, reject) => {
    proc.once('exit', resolve);
    proc.once('error', reject);
  });
  let client;
  try {
    const portFile = path.join(root, 'DevToolsActivePort');
    for (let i = 0; i < 150 && !fs.existsSync(portFile); i++) await wait(75);
    const port = Number(fs.readFileSync(portFile, 'utf8').split('\n')[0]);
    assert.ok(port > 0 && port < 65536);
    client = new CdpClient(port, fingerprint, userAgent);
    if (process.env.ISORA_TRACE_LOCALE) {
      const handle = client.handleMessage.bind(client),
        send = client.send.bind(client);
      client.handleMessage = (m) => {
        if (m.method?.startsWith('Target.') || m.method?.startsWith('Inspector.'))
          console.log(
            'event',
            m.method,
            m.params?.targetInfo?.type,
            m.params?.targetInfo?.url?.slice(0, 40),
            m.params?.sessionId?.slice(0, 5),
            m.sessionId?.slice(0, 5),
            m.params?.waitingForDebugger,
          );
        handle(m);
      };
      client.send = async (...a) => {
        try {
          return await send(...a);
        } catch (e) {
          console.log('error', a[0], e.message);
          throw e;
        }
      };
    }
    await client.connect(page);
    const run = async (code) => (await client.runScript(code)).result;
    const problems = [];
    let count = 0;
    for (let round = 0; round < 2; round++) {
      const session = client.pageSessions.at(-1);
      if (round) await client.send('Page.reload', {}, session);
      await wait(200);
      let ready = false;
      for (let i = 0; i < 100; i++) {
        try {
          if (await run('document.readyState==="complete" && !!window.early')) {
            ready = true;
            break;
          }
        } catch {}
        await wait(60);
      }
      assert.ok(ready, 'Chrome test page unavailable');
      const top = await run('({first:window.early,now:window.readPrefs()})');
      const result = await run('(' + threads.toString() + ')()');
      const header = await run('window.navLang');
      const accepted = [def.language, def.language + ',' + def.language.split('-')[0] + ';q=0.9'];
      assert.ok(accepted.includes(header), 'Unexpected navigation language ' + header);
      console.log('Chrome Accept-Language', header);
      for (const [key, item] of Object.entries({ page: top, ...result })) {
        const worker = key !== 'page' && !key.endsWith('Frame');
        const lang = (worker && def.workerLanguage) || def.language;
        const expected = {
          language: lang,
          languages: [lang, ...((worker && def.workerFallbacks) || [])],
          date: def.dateLocale || def.language,
          number: def.numberLocale || def.language,
          timezone: def.timezone,
          cpu: fingerprint.hardwareConcurrency,
          memory: fingerprint.deviceMemory,
          platform: fingerprint.platform,
          uaPlatform: fingerprint.platform === 'Win32' ? 'Windows' : 'macOS',
          uaSerialized: fingerprint.platform === 'Win32' ? 'Windows' : 'macOS',
          appPlatform: fingerprint.platform,
          userAgent,
          mobile: false,
        };
        if (item.error) {
          problems.push([round, key, item.error]);
          continue;
        }
        for (const stage of ['first', 'now'])
          for (const [k, v] of Object.entries(expected)) {
            ++count;
            if (JSON.stringify(item[stage]?.[k]) !== JSON.stringify(v))
              problems.push([round, key, stage, k, item[stage]?.[k], v]);
          }
      }
    }
    console.log(
      'Chrome checks',
      count,
      'issues',
      problems.length,
      JSON.stringify(problems.slice(0, 18)),
    );
    assert.equal(problems.length, 0);
    assert.equal(count, 2 * 9 * 2 * 13);
    console.log('PASS Chrome compatibility mode, first navigation and refresh');
  } finally {
    if (client) {
      await client.send('Browser.close').catch(() => {});
      client.close();
    }
    if (proc.exitCode === null && proc.signalCode === null) {
      const ended = await Promise.race([done.then(() => true), wait(2000).then(() => false)]);
      if (!ended) proc.kill('SIGTERM');
    }
    await done;
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 3 });
  }
}
test()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => server.close());
