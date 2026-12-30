// Terminate the two test nodes' CONNECT tunnels in-process. The reserved name
// must reach us verbatim; the fixture never performs DNS or forwards a socket.
const http = require('node:http');
const { WebSocketServer } = require('ws');
const fs = require('node:fs'),
  path = require('node:path');
const name = 'language-test.invalid';
const tunnels = [];
const fields = (req, node) => ({
  node,
  language: req.headers['accept-language'],
  host: req.headers.host,
  marker: (req.headers.cookie || '').match(/(?:^|; )qaRoute=([AB])(?:;|$)/)?.[1] || '',
  forwarded: ['x-forwarded-for', 'forwarded', 'x-real-ip', 'via'].filter((x) => x in req.headers),
  hints: Object.keys(req.headers).filter((k) => k.startsWith('sec-ch-')),
});
function tunnel(req, socket, head, node) {
  if (req.url !== name + ':80') return false;
  tunnels.push({ node, kind: 'CONNECT', destination: req.url });
  const origin = http.createServer((request, response) => {
    const record = JSON.stringify(fields(request, node));
    response.setHeader('Cache-Control', 'no-store');
    if (request.url === '/') {
      response.setHeader('Content-Type', 'text/html; charset=utf-8');
      return response.end(
        '<!doctype html><title>Local node</title><script>window.nav=' +
          record +
          ';window.initial=[navigator.language,Intl.DateTimeFormat().resolvedOptions().locale,Intl.NumberFormat().resolvedOptions().locale]</script>',
      );
    }
    if (request.url === '/worker.js') {
      response.setHeader('Content-Type', 'application/javascript');
      return response.end(
        'const script=' +
          record +
          ';fetch("/echo").then(r=>r.json()).then(request=>postMessage({script,request,language:navigator.language,languages:[...navigator.languages]}))',
      );
    }
    response.setHeader('Content-Type', 'application/json');
    response.end(record);
  });
  const ws = new WebSocketServer({ noServer: true });
  origin.on('upgrade', (request, s, h) =>
    ws.handleUpgrade(request, s, h, (w) => {
      w.send(JSON.stringify(fields(request, node)));
      w.close();
    }),
  );
  socket.on('error', () => {});
  socket.write('HTTP/1.1 200 Connection established\r\n\r\n');
  if (head?.length) socket.unshift(head);
  origin.emit('connection', socket);
  return true;
}
async function receive(marker) {
  const site = window.nav;
  document.cookie = 'qaRoute=' + marker + '; SameSite=Lax; Path=/';
  const page = await fetch('/echo').then((r) => r.json());
  const [ws, worker] = await Promise.all([
    new Promise((ok, fail) => {
      const w = new WebSocket('ws://' + location.host + '/socket');
      w.onmessage = (e) => {
        ok(JSON.parse(e.data));
        w.close();
      };
      w.onerror = () => fail(Error('local WS test failed'));
    }),
    new Promise((ok, fail) => {
      const w = new Worker('/worker.js');
      w.onmessage = (e) => {
        ok(e.data);
        w.terminate();
      };
      w.onerror = () => fail(Error('worker test failed'));
    }),
  ]);
  return { site, initial: window.initial, page, ws, worker };
}
async function test({ cmd, api, home, dir, wait, assert }) {
  const source = await api('proxyAddSub', home + 'sub', 'Local network test');
  const nodes = await api('proxyNodes', source.id);
  const defs = [
    { language: 'en-US', timezone: 'America/Los_Angeles' },
    {
      language: 'fr-FR',
      timezone: 'Europe/Paris',
      dateLocale: 'ja-JP',
      numberLocale: 'de-DE',
      workerLanguage: 'it-IT',
      workerFallbacks: ['fr-FR', 'en-US'],
    },
  ];
  const profiles = [],
    report = { tunnels, results: [] };
  const run = async (id, code) => (await api('scriptRun', id, code)).result;
  for (const [i, fpOverride] of defs.entries()) {
    const env = await api('envCreate', {
      name: 'QA local ' + i,
      homePage: 'http://' + name + '/',
      proxyMode: 'mihomo',
      proxySourceId: source.id,
      proxyNodeId: nodes.find((n) => n.name === 'QA-' + 'AB'[i]).id,
      proxyInterface: '',
      fpOverride,
    });
    profiles.push(env.id);
    await api('envLaunch', env.id);
  }
  for (const [i, id] of profiles.entries()) {
    const marker = 'AB'[i],
      def = defs[i];
    for (let j = 0; j < 80; j++) {
      if (await run(id, '!!window.nav').catch(() => false)) break;
      await wait(90);
    }
    assert.equal(await run(id, '!!window.nav'), true, 'Mihomo did not reach the local fixture');
    const v = await run(id, '(' + receive.toString() + ')("' + marker + '")');
    report.results.push(v);
    console.log('Route measurements', marker, JSON.stringify(v));
    fs.writeFileSync(path.join(dir, 'network.json'), JSON.stringify(report, null, 2));
    assert.deepEqual(v.initial, [
      def.language,
      def.dateLocale || def.language,
      def.numberLocale || def.language,
    ]);
    for (const item of [v.site, v.page, v.ws, v.worker.script, v.worker.request]) {
      assert.equal(item.node, marker);
      assert.equal(item.host, name);
      assert.equal(item.marker, item === v.site ? '' : marker);
      assert.deepEqual(item.forwarded, []);
      assert.ok(item.language);
    }
    assert.equal(v.site.language, def.language);
    assert.equal(v.page.language, def.language);
    assert.equal(v.ws.language, def.language);
    assert.equal(v.worker.script.language, def.language);
    assert.equal(v.worker.language, def.workerLanguage || def.language);
    assert.equal(v.worker.request.language, i ? 'it-IT,fr-FR;q=0.9,en-US;q=0.8' : 'en-US');
  }
  for (const id of profiles) await api('envClose', id);
  assert.ok(tunnels.some((t) => t.node === 'A') && tunnels.some((t) => t.node === 'B'));
  assert.equal((await cmd('init')).spaces.length, 0);
  console.log(
    'PASS dual Mihomo isolated navigation, fetch, worker script, worker fetch, WebSocket and cookies',
  );
}
module.exports = { tunnel, test };
