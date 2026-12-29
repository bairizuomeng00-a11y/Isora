import sharp from 'sharp';
import fs from 'node:fs';
const mkdir = (p) => fs.mkdirSync(p, { recursive: true });
mkdir('assets');
mkdir('art/Isora.iconset');
const svg = (w, h, inner) =>
  Buffer.from(
    '<svg xmlns="http://www.w3.org/2000/svg" width="' +
      w +
      '" height="' +
      h +
      '" viewBox="0 0 ' +
      w +
      ' ' +
      h +
      '">' +
      inner +
      '</svg>',
  );
const icon = (pad = 100) =>
  svg(
    1024,
    1024,
    '<defs>' +
      '<linearGradient id="a" x2=".4" y2="1"><stop stop-color="#7acbff"/><stop offset=".43" stop-color="#577bff"/><stop offset="1" stop-color="#2431ae"/></linearGradient>' +
      '<linearGradient id="b" x2="0" y2="1"><stop stop-color="#fff"/><stop offset="1" stop-color="#e1f5ff"/></linearGradient>' +
      '<linearGradient id="c" x2="0" y2="1"><stop stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity=".28"/></linearGradient>' +
      '<clipPath id="mask"><rect width="1024" height="1024" rx="234"/></clipPath></defs>' +
      '<g transform="translate(' +
      pad +
      ' ' +
      pad +
      ') scale(' +
      (1024 - pad * 2) / 1024 +
      ')">' +
      '<g clip-path="url(#mask)"><rect width="1024" height="1024" fill="url(#a)"/>' +
      '<path fill="#9ff6ff" opacity=".17" d="M-20 645L380 53Q420 -10 480 -30H-20Z"/>' +
      '<path fill="#3c2eae" opacity=".34" d="M440 1100L1060 150L1030 1040Z"/>' +
      '<path fill="#16298d" opacity=".3" d="M706 1100L1130 443L1030 1040Z"/>' +
      '<path fill="url(#b)" d="M95 731L364 312Q406 248 468 289Q528 327 488 391L304 681Q271 731 202 731Z"/>' +
      '<path fill="url(#b)" d="M354 731L622 312Q662 250 725 287Q783 324 746 385L561 679Q527 731 466 731Z"/>' +
      '<path fill="url(#c)" d="M619 731L736 541Q772 485 817 554L929 731Z"/>' +
      '<rect x="3" y="3" width="1018" height="1018" fill="none" stroke="#fff" stroke-opacity=".34" stroke-width="6" rx="232"/></g></g>',
  );
for (const sz of [16, 32, 128, 256, 512]) {
  for (const r of [1, 2])
    await sharp(icon())
      .resize(sz * r)
      .png()
      .toFile('art/Isora.iconset/icon_' + sz + 'x' + sz + (r === 2 ? '@2x' : '') + '.png');
}
await sharp(icon(0)).resize(196).png().toFile('assets/mark.png');
const palettes = [
  '6381d6 9cb9f6 fde2df fff9ec afafdf 818ccc 586fb6 304e91 172f6a 0f1c48',
  'bc7e9d f5a696 ffd797 fffff2 f59d75 dc7363 b65253 8a4052 5d2e49 351d3b',
  '325a71 73b6b1 fde5b2 fffaf0 98c3b1 66a9a0 377f80 276467 123947 0a263a',
  '281f65 6656b9 e6a2cf ffeef8 b781cf 6f58b3 5145a3 362f89 1c1e59 121532',
  '74aedc a4dcdf fef2cb ffffff 86bdd4 61a8c8 388db8 175c89 0d3961 092746',
  'c3a380 f3c991 fff4d3 ffffff d8b183 b58a60 966c53 765046 4e3b36 2f2528',
].map((p) => p.split(' ').map((h) => [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16))));
const W = 1800,
  H = 1120,
  clamp = (v) => Math.max(0, Math.min(1, v)),
  smooth = (t) => t * t * (3 - 2 * t),
  lerp = (a, b, t) => a + (b - a) * t;
let seed = 9387023;
const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
const n = Float32Array.from({ length: 65536 }, () => rand() - 0.5);
function noise(x, y) {
  const i = Math.floor(x),
    j = Math.floor(y),
    u = smooth(x - i),
    v = smooth(y - j),
    s = (i & 255) + ((j & 255) << 8);
  return lerp(lerp(n[s], n[(s + 1) & 65535], u), lerp(n[(s + 256) & 65535], n[(s + 257) & 65535], u), v);
}
const fbm = (x, y) =>
  noise(x, y) +
  noise(x * 2.08, y * 2.08) * 0.5 +
  noise(x * 4.2, y * 4.2) * 0.22 +
  noise(x * 8.7, y * 8.7) * 0.13 +
  noise(x * 17, y * 17) * 0.065;
const mix = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const wave = (v, p) => Math.sin(v * p * Math.PI);
for (const [idx, C] of palettes.entries()) {
  const img = Buffer.alloc(W * H * 3);
  const sunX = [0.685, 0.332, 0.55, 0.7, 0.28, 0.79][idx],
    sunY = [0.34, 0.39, 0.34, 0.31, 0.37, 0.365][idx];
  const flat = idx % 3 === 1,
    horizon = 0.754;
  const floor = Array.from({ length: 6 }, (_, i) =>
    Array.from({ length: W }, (_, j) => {
      const x = j / W,
        p = idx * 17 + i * 25;
      const pattern = i % 2 ? x : 1 - x;
      const ang = idx % 2 === 1 ? pattern : 1 - pattern;
      const h =
        0.46 + 0.076 * i + (0.15 + i * 0.031) * (ang - 0.44) + 0.06 * wave(x + idx * 0.17 + i * 1.2, 2.8);
      const edge =
        fbm(x * (3.3 + i * 0.33), p) * 0.13 + 0.009 * fbm(x * 73, p) + 0.0013 * noise(x * 611, p);
      return h + edge * (flat ? 0.43 : 1) + (rand() - 0.5) * 0.0018;
    }),
  );
  for (let y = 0; y < H; y++) {
    const v = y / H;
    for (let x = 0; x < W; x++) {
      const u = x / W;
      const dist = Math.hypot(((u - sunX) * W) / H, v - sunY);
      let col = v < 0.25 ? mix(C[0], C[1], v * 4) : mix(C[1], C[2], smooth(clamp((v - 0.25) / 0.31)));
      const cloud = fbm(u * 2 + 40 * idx, v * 11 + 4) + 0.3 * fbm(u * 11, v * 73);
      col = mix(col, C[2], 0.07 + clamp(cloud + 0.02) * 0.28);
      col = mix(col, C[3], 0.38 * Math.exp(-dist * 4) + 0.51 * Math.exp(-dist * 13));
      const radius = [0.049, 0.07, 0.044, 0.041, 0.059, 0.057][idx];
      if (dist < radius + 0.001) col = mix(col, C[3], clamp((radius + 0.001 - dist) * 740));
      if (idx === 3 && v < 0.35 && rand() > 0.99955) col = mix(col, C[3], 0.3 + rand() * 0.7);
      for (let i = 0; i < 6; i++) {
        const k = floor[i][x];
        if (v < k) continue;
        const d = v - k;
        const soft = Math.min(1, d * H * 1.1);
        const glow = 0.3 * Math.exp(-Math.abs(u - sunX) * 4) * (1 - i * 0.145);
        const shade = mix(
          C[4 + i],
          C[Math.min(9, 5 + i)],
          0.2 + 0.3 * clamp(d * 7) + 0.14 * wave(u + i * 0.27, 4),
        );
        let c = mix(shade, C[2], glow + clamp(d * 4.3) * 0.16 + clamp(v - 0.5) * 0.18);
        if (!flat && i < 3) {
          const nx = fbm(u * 32 - v * 6 + i * 5, v * 4.5);
          c = mix(c, C[3], clamp((nx - d * 2 + 0.02) * 0.45) * (0.58 - i * 0.13));
        }
        if (flat) c = mix(c, C[2], Math.exp(-d * 22) * 0.23);
        col = mix(col, c, soft);
      }
      if ((idx === 0 || idx === 2 || idx === 3 || idx === 4) && v > horizon) {
        const pos = (v - horizon) / (1 - horizon);
        const perspective = Math.max(0, 1 - Math.abs(u - (sunX + Math.sin(pos * 4) * 0.06)) / 0.63);
        const r = fbm(u * 13 + 5, v * 370);
        const sky = mix(C[5], C[1], 0.74 - 0.4 * pos + r * 0.36);
        const glint = clamp(1 - Math.abs(u - sunX + 0.12 * (pos + 0.12) * r) / (pos * 0.04 + 0.06));
        let water = mix(sky, C[2], clamp(glint * 0.73 * (1.2 - pos) + perspective * 0.2 + r * 0.21));
        water = mix(water, C[8], clamp((pos - 0.46) * 1.55));
        const bank = Math.abs(u - 0.55 + 0.1 * wave(pos, 2) + r * 0.025);
        const limit = 0.16 + 0.41 * pos + 0.13 * noise(v * 20, idx * 20);
        if (bank < limit || v < horizon + 0.018) col = mix(water, C[9], clamp((pos - 0.67) * 3.6));
        if ((v > horizon + 0.01 && v < 0.79 && bank < 0.25) || (v > 0.79 && bank < limit)) {
          const reflect = Math.floor((horizon - (v - horizon) * 0.95) * H) * W * 3 + x * 3;
          col = mix(col, [img[reflect], img[reflect + 1], img[reflect + 2]], 0.12 + 0.12 * r);
        }
        if (v > 0.81 && v > floor[5][x] + 0.019)
          col = mix(C[9], C[8], clamp(1 - (v - floor[5][x]) * 5) * 0.45);
      }
      const g = (rand() + rand() - 1) * 8.5;
      const off = (y * W + x) * 3;
      for (let k = 0; k < 3; k++) img[off + k] = Math.min(255, Math.max(0, Math.round(col[k] + g)));
    }
  }
  const birds = Array.from({ length: 6 }, (_, j) => {
    const x = (idx % 2 ? 0.69 : 0.27) * W + [0, 47, 78, 130, 168, -40][j];
    const y = (0.268 + 0.04 * (idx % 3)) * H + [8, 25, -23, -10, -40, 37][j];
    return (
      '<path transform="translate(' +
      x +
      ' ' +
      y +
      ') rotate(' +
      (-19 + rand() * 33) +
      ') scale(' +
      (0.5 + rand() * 0.68) +
      ')" fill="#152246" opacity="0.64" d="M-14 -5 Q-5 -5 0 0 Q5 -5 14 -6 Q5 -3 0 3 Q-6 -3 -14 -5Z"/>'
    );
  }).join('');
  await sharp(img, { raw: { width: W, height: H, channels: 3 } })
    .composite([{ input: svg(W, H, birds) }])
    .jpeg({ quality: 88, mozjpeg: true })
    .toFile('assets/cover' + idx + '.jpg');
}
