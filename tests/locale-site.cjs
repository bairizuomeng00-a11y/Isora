// All origins in this fixture are loopback. No cookies except the temporary
// test marker are read. No fingerprint, address, tokens or credential values
// are sent anywhere or written to the test report.
const sample = function () {
  const now = new Date('2026-11-23T14:27:00Z'),
    number = 12345.67;
  const date = Intl.DateTimeFormat(),
    num = new Intl.NumberFormat();
  const fixedDate = { timeZone: 'UTC', year: 'numeric', month: 'short', day: 'numeric' };
  const prefs = {
    language: navigator.language,
    languages: [...navigator.languages],
    date: date.resolvedOptions().locale,
    number: num.resolvedOptions().locale,
    timezone: date.resolvedOptions().timeZone,
    dateExample: now.toLocaleDateString(undefined, fixedDate),
    numberExample: number.toLocaleString(),
    bigint: BigInt(1000000).toLocaleString(),
    explicitDate: now.toLocaleDateString('de-DE', fixedDate),
    explicitNumber: number.toLocaleString('de-DE'),
    explicitTimezone: new Intl.DateTimeFormat('en-US', { timeZone: 'UTC' }).resolvedOptions().timeZone,
    fallbackIntl: new Intl.ListFormat().resolvedOptions().locale,
    emptyDate: new Intl.DateTimeFormat([]).resolvedOptions().locale,
    emptyNumber: new Intl.NumberFormat([]).resolvedOptions().locale,
    platform: navigator.platform,
    cpu: navigator.hardwareConcurrency,
    memory: navigator.deviceMemory,
    userAgent: navigator.userAgent,
    uaPlatform: navigator.userAgentData?.platform,
    uaSerialized: navigator.userAgentData?.toJSON().platform,
    mobile: navigator.userAgentData?.mobile,
    appPlatform: navigator.appVersion.includes('Macintosh')
      ? 'MacIntel'
      : navigator.appVersion.includes('Windows NT')
        ? 'Win32'
        : navigator.appVersion.includes('Linux')
          ? 'Linux'
          : 'other',
    secure: isSecureContext,
    origin: location.origin,
  };
  return prefs;
};
const fn =
  'const readPrefs=' +
  sample.toString() +
  '; const first=readPrefs();const metadata=navigator.userAgentData?.getHighEntropyValues(["architecture","bitness","platformVersion"]);';
function serve(req, res) {
  const u = new URL(req.url, 'http://127.0.0.1');
  const file = u.pathname.split('/').at(-1);
  if (process.env.ISORA_TRACE_LOCALE && ['shared.js', 'sw.js', 'frame'].includes(file))
    console.log('local fixture', file, req.headers.host);
  res.setHeader('Cache-Control', 'no-store');
  if (file.endsWith('.js')) {
    res.setHeader('Content-Type', 'application/javascript');
    const output =
      'Promise.resolve(metadata).then(high=>self.postMessage({first,now:readPrefs(),high}));';
    const report =
      'async function report(port){const request=await (await fetch("/locale/echo")).json();port.postMessage({first,now:readPrefs(),request,high:await metadata})};';
    if (file === 'shared.js') res.end(fn + report + 'self.onconnect=e=>report(e.ports[0])');
    else if (file === 'sw.js')
      res.end(fn + report + 'self.addEventListener("message",e=>e.waitUntil(report(e.ports[0])))');
    else if (file === 'nest.js')
      res.end(fn + 'const child=new Worker("/locale/thread.js");child.onmessage=e=>postMessage(e.data)');
    else res.end(fn + output);
    return;
  }
  if (file === 'echo') {
    const h = req.headers;
    res.setHeader('Content-Type', 'application/json');
    const marker = (h.cookie || '').match(/(?:^|; )localQA=([AB])(?:;|$)/)?.[1] || '';
    res.end(
      JSON.stringify({
        language: h['accept-language'],
        agent: h['user-agent'],
        hintPlatform: h['sec-ch-ua-platform']?.replaceAll('"', ''),
        hints: Object.keys(h)
          .filter((k) => k.startsWith('sec-ch-'))
          .sort(),
        marker,
        forward: ['forwarded', 'x-forwarded-for', 'x-real-ip', 'via'].filter((k) => k in h),
      }),
    );
    return;
  }
  if (file === 'bounce') {
    res.writeHead(302, { Location: '/locale/page' });
    res.end();
    return;
  }
  res.setHeader('Content-Type', 'text/html;charset=utf-8');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  const lang = JSON.stringify(
    String(req.headers['accept-language'] || '').replace(/[^a-zA-Z0-9,.;=\- ]/g, ''),
  );
  res.end(
    '<!doctype html><meta charset=utf-8><title>Local language checks</title><script>' +
      fn +
      ';window.navLang=' +
      lang +
      ';window.early=first;window.readPrefs=readPrefs;' +
      (file === 'frame'
        ? 'Promise.resolve(metadata).then(high=>parent.postMessage({test: true,first,now:readPrefs(),high},"*"));'
        : '') +
      '</script>Language fixture',
  );
}

async function threads() {
  const result = {};
  const tasks = {
    sameFrame: () => frame(location.origin),
    otherFrame: () => frame(location.origin.replace('127.0.0.1', 'localhost')),
    classic: () => worker('/locale/thread.js'),
    module: () => worker('/locale/module.js', { type: 'module' }),
    nested: () => worker('/locale/nest.js'),
    blob: () => {
      const url = URL.createObjectURL(
        new Blob(
          [
            'const x=(' +
              window.readPrefs.toString() +
              ')();navigator.userAgentData.getHighEntropyValues(["architecture","bitness","platformVersion"]).then(high=>postMessage({first:x,now:x,high}))',
          ],
          {
            type: 'text/javascript',
          },
        ),
      );
      return worker(url).finally(() => URL.revokeObjectURL(url));
    },
    shared: () =>
      new Promise((resolve, reject) => {
        const w = new SharedWorker('/locale/shared.js', { name: 'qa-language' });
        window.keptShared = w;
        w.port.onmessage = (e) => resolve(e.data);
        w.onerror = () => reject(Error('shared worker failed'));
      }),
    service: async () => {
      await navigator.serviceWorker.register('/locale/sw.js');
      const sw = await navigator.serviceWorker.ready;
      const ch = new MessageChannel();
      return new Promise((resolve) => {
        ch.port1.onmessage = (e) => resolve(e.data);
        sw.active.postMessage('read', [ch.port2]);
      });
    },
  };
  function frame(origin) {
    return new Promise((resolve) => {
      const f = document.createElement('iframe');
      f.src = origin + '/locale/frame';
      const onmessage = (e) => {
        if (e.source !== f.contentWindow || e.origin !== origin || !e.data?.test) return;
        removeEventListener('message', onmessage);
        f.remove();
        resolve(e.data);
      };
      addEventListener('message', onmessage);
      document.body.append(f);
    });
  }
  function worker(url, opts) {
    return new Promise((resolve, reject) => {
      const w = new Worker(url, opts);
      w.onmessage = (e) => {
        resolve(e.data);
        w.terminate();
      };
      w.onerror = () => {
        reject(Error('worker failed'));
        w.terminate();
      };
    });
  }
  await Promise.all(
    Object.entries(tasks).map(async ([key, run]) => {
      try {
        result[key] = await Promise.race([
          run(),
          new Promise((_, reject) => setTimeout(() => reject(Error('timeout')), 6000)),
        ]);
      } catch (e) {
        result[key] = { error: e.message };
      }
    }),
  );
  return result;
}
module.exports = { serve, threads };
