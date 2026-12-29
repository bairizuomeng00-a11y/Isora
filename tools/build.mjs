import * as esbuild from 'esbuild';
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const dir = 'dist/';
fs.mkdirSync(dir, { recursive: true });
const { name, version, license } = require('../package.json');
// Keep the same Electron data and cookie store for users upgrading from earlier versions.
const { electronName: productName } = require('../src/shared/compatibility.json');
fs.writeFileSync(
  dir + 'package.json',
  JSON.stringify({ name, productName, version, license, main: 'main.cjs' }),
);
for (const target of ['main', 'preload'])
  await esbuild.build({
    entryPoints: ['src/' + target + '.ts'],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node22',
    outfile: dir + target + '.cjs',
    external: ['electron', 'bufferutil', 'utf-8-validate'],
    legalComments: 'eof',
  });
await esbuild.build({
  entryPoints: ['src/ui/ui.tsx'],
  bundle: true,
  platform: 'browser',
  target: 'chrome145',
  outfile: dir + 'ui.js',
  jsx: 'automatic',
  minify: true,
  legalComments: 'eof',
  define: { 'process.env.NODE_ENV': '"production"' },
});
const brand = require('../src/shared/brand.json');
const template = fs.readFileSync('src/ui/index.html', 'utf8');
const title = brand.name.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
fs.writeFileSync(dir + 'index.html', template.replace('{{applicationName}}', title));
for (const file of ['LICENSE', 'NOTICE.md']) fs.copyFileSync(file, dir + file);
// Stage just the assets from this source tree, even after an incremental build.
fs.rmSync(dir + 'assets', { recursive: true, force: true });
fs.cpSync('assets', dir + 'assets', { recursive: true });
await esbuild.build({
  entryPoints: ['src/ui/region-worker.ts'],
  bundle: true,
  platform: 'browser',
  target: 'chrome145',
  minify: true,
  loader: { '.gz': 'binary' },
  outfile: dir + 'assets/region-worker.js',
});
