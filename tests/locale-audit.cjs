// These functions run on a loopback test origin with fresh profiles.
// Store only synthetic 'A' / 'B' markers. Never return raw ICE addresses, device
// identifiers, downloaded resources, website contents or permission credentials.
async function storage(marker, write) {
  const open = () =>
    new Promise((resolve, reject) => {
      const r = indexedDB.open('local-isolation-test', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('sample');
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(Error('database open'));
    });
  const db = await open();
  const cache = await caches.open('local-isolation-test');
  const key = '/locale/mock-cache-entry';
  const tx = db.transaction('sample', 'readwrite');
  const store = tx.objectStore('sample');
  const prior = store.get('id');
  if (write) store.put(marker, 'id');
  await new Promise((resolve, reject) => {
    tx.oncomplete = resolve;
    tx.onabort = tx.onerror = () => reject(Error('transaction'));
  });
  db.close();
  const old = await cache.match(key);
  const previous = {
    db: prior.result || '',
    cache: old ? await old.text() : '',
    tab: sessionStorage.getItem('qa-tab') || '',
  };
  if (write) {
    await cache.put(key, new Response(marker));
    sessionStorage.setItem('qa-tab', marker);
  }
  return previous;
}

async function surface() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 12;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#184380';
  ctx.fillRect(0, 0, 12, 12);
  const read = () => Array.from(ctx.getImageData(0, 0, 1, 1).data).join(',');
  const before = read(),
    first = canvas.toDataURL(),
    second = canvas.toDataURL();
  const canvasUnchanged = before === read();
  const gl = document.createElement('canvas').getContext('webgl');
  const x = gl?.getExtension('WEBGL_debug_renderer_info');
  const permissions = {};
  for (const name of [
    'geolocation',
    'notifications',
    'microphone',
    'camera',
    'clipboard-read',
    'local-fonts',
  ]) {
    permissions[name] = await navigator.permissions
      .query({ name })
      .then((v) => v.state)
      .catch(() => 'unavailable');
  }
  const ice = [];
  if (typeof RTCPeerConnection === 'function') {
    const rtc = new RTCPeerConnection({ iceServers: [] });
    try {
      const completed = new Promise((resolve) => {
        rtc.onicecandidate = (e) => {
          if (!e.candidate) return resolve();
          const c = e.candidate;
          ice.push(
            [
              c.type,
              c.protocol,
              /.local$/i.test(c.address)
                ? 'mdns'
                : c.address?.includes(':')
                  ? 'v6'
                  : c.address
                    ? 'v4'
                    : 'no-address',
            ].join('/'),
          );
        };
        rtc.onicegatheringstatechange = () => {
          if (rtc.iceGatheringState === 'complete') resolve();
        };
      });
      rtc.createDataChannel('local');
      await rtc.setLocalDescription(await rtc.createOffer());
      await Promise.race([completed, new Promise((r) => setTimeout(r, 1250))]);
    } finally {
      rtc.close();
    }
  }
  const receive = async () => {
    const source =
      'Promise.all([fetch(' +
      JSON.stringify(location.origin + '/locale/echo') +
      ').then(r=>r.json()), Promise.resolve(navigator.userAgent)]).then(([r,agent])=>postMessage({header:r.language,forwarded:r.forward,agentMatches:r.agent===agent,clientHints:r.hints,language:navigator.language,languages:[...navigator.languages],date:Intl.DateTimeFormat().resolvedOptions().locale,number:Intl.NumberFormat().resolvedOptions().locale,collator:Intl.Collator().resolvedOptions().locale,plural:new Intl.PluralRules().resolvedOptions().locale,timezone:Intl.DateTimeFormat().resolvedOptions().timeZone}))';
    const url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
    const w = new Worker(url);
    try {
      return await new Promise((resolve, reject) => {
        w.onmessage = (e) => resolve(e.data);
        w.onerror = () => reject(Error('worker request failed'));
        setTimeout(() => reject(Error('worker request timeout')), 4000);
      });
    } finally {
      w.terminate();
      URL.revokeObjectURL(url);
    }
  };
  const ua = navigator.userAgentData;
  const high = await ua
    ?.getHighEntropyValues?.(['architecture', 'bitness', 'platformVersion'])
    .catch(() => null);
  const battery = await navigator.getBattery?.().catch(() => null);
  const hints = await fetch('/locale/echo').then((r) => r.json());
  return {
    canvasUnchanged,
    canvasStable: first === second,
    worker: await receive(),
    headers: { clientHints: hints.hints, forwarded: hints.forward, language: hints.language },
    collator: Intl.Collator().resolvedOptions().locale,
    plural: new Intl.PluralRules().resolvedOptions().locale,
    dateSample: new Date(2026, 10, 23, 14, 21).toLocaleString(),
    screen: [screen.width, screen.height, devicePixelRatio, screen.colorDepth],
    viewport: [innerWidth, innerHeight],
    touch: navigator.maxTouchPoints,
    media: {
      dark: matchMedia('(prefers-color-scheme: dark)').matches,
      reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
      hover: matchMedia('(hover:hover)').matches,
    },
    battery: !!battery,
    networkInformation: !!navigator.connection,
    hints: {
      available: !!ua,
      brands: ua?.brands?.length ?? 0,
      platform: ua?.platform || '',
      architecturePresent: !!high?.architecture,
      versionPresent: !!high?.platformVersion,
    },
    webgl: !!gl,
    rendererReadable: !!x && !!gl.getParameter(x.UNMASKED_RENDERER_WEBGL),
    fonts: typeof document.fonts?.check === 'function',
    offlineAudio: typeof OfflineAudioContext !== 'undefined',
    webgpu: !!navigator.gpu,
    webRTC: typeof RTCPeerConnection === 'function',
    ice,
    permissions,
    isolation: {
      node: typeof window.require,
      bridge: typeof window.api,
      process: typeof window.process,
    },
  };
}
module.exports = { surface, storage };
