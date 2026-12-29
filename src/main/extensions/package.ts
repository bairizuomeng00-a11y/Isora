import { tr } from '../../shared/i18n';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { crc32 } from 'node:zlib';
import type { Readable } from 'node:stream';
import * as yauzl from 'yauzl';

// The installed yauzl v3 exposes lazy async iteration. The community
// declarations still cover v2's callback interface.
type Zip = yauzl.ZipFile & {
  eachEntry(): AsyncIterable<yauzl.Entry>;
  openReadStreamPromise(entry: yauzl.Entry): Promise<Readable>;
};
const { openPromise } = yauzl as unknown as {
  openPromise(file: string, opts: yauzl.Options): Promise<Zip>;
};

const MiB = 1024 * 1024,
  maxEntries = 8192,
  maxTotal = 128 * MiB,
  maxFile = 32 * MiB;
export const hash = (bytes: Buffer | string) => createHash('sha256').update(bytes).digest('hex');

export function safeRelative(name: string) {
  const parts = name.split('/');
  if (
    !name ||
    name.length > 1024 ||
    parts.length > 40 ||
    /[\0-\x1f\\:]/.test(name) ||
    parts.some((s) => !s || s === '.' || s === '..' || s.toLowerCase().endsWith('.asar'))
  )
    throw Error(tr('扩展包含不安全的文件路径'));
  return parts;
}

function ignored(name: string) {
  return name
    .split('/')
    .some((s) => s === '__MACOSX' || s === '.DS_Store' || s === '.git' || s.startsWith('._'));
}

function checkSize(size: number) {
  if (!Number.isSafeInteger(size) || size < 0 || size > maxFile)
    throw Error(tr('扩展内单个文件不能超过 32 MB'));
}

export function directoryDigest(records: Map<string, string>) {
  const rows = Array.from(records).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return hash(JSON.stringify(rows));
}

// Never unpack links, directory traversal, device entries or duplicate paths.
// Files are created exclusively in a fresh, private directory. Each archive
// entry must match its declared length and checksum.
export async function stagePackage(source: string, staging: string) {
  const stat = await fs.promises.lstat(source);
  const records = new Map<string, string>();
  const names = new Set<string>();
  let total = 0,
    entries = 0;
  function count() {
    if (++entries > maxEntries) throw Error(tr('扩展文件数量超过限制'));
  }
  function reserve(relative: string, size: number) {
    safeRelative(relative);
    const normalized = relative.normalize('NFC').toLowerCase();
    if (names.has(normalized)) throw Error(tr('扩展包含同名文件'));
    names.add(normalized);
    checkSize(size);
    total += size;
    if (total > maxTotal) throw Error(tr('扩展解压后不能超过 128 MB'));
  }
  async function write(relative: string, bytes: Buffer) {
    const file = path.join(staging, relative);
    await fs.promises.mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
    await fs.promises.writeFile(file, bytes, { flag: 'wx', mode: 0o600 });
    records.set(relative, hash(bytes));
  }
  async function copyFolder(relative: string) {
    const children = await fs.promises.readdir(path.join(source, relative), { withFileTypes: true });
    for (const item of children) {
      count();
      const name = relative ? relative + '/' + item.name : item.name;
      safeRelative(name);
      if (ignored(name)) continue;
      if (item.isDirectory()) await copyFolder(name);
      else if (item.isFile()) {
        const file = path.join(source, name);
        const handle = await fs.promises.open(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
        try {
          const info = await handle.stat();
          if (!info.isFile()) throw Error(tr('扩展只能包含普通文件'));
          reserve(name, info.size);
          const body = await handle.readFile();
          if (body.length !== info.size) throw Error(tr('文件正在更新，请稍后重试'));
          await write(name, body);
        } finally {
          await handle.close();
        }
      } else throw Error(tr('扩展目录不能包含符号链接或特殊文件'));
    }
  }
  if (stat.isDirectory()) {
    if (!(await fs.promises.lstat(path.join(source, 'manifest.json')).catch(() => undefined))?.isFile())
      throw Error(tr('请选择直接包含 manifest.json 的扩展文件夹'));
    const rel = path.relative(await fs.promises.realpath(source), await fs.promises.realpath(staging));
    if (!rel.startsWith('..' + path.sep) && rel !== '..') throw Error(tr('不能从扩展库上级目录导入'));
    await copyFolder('');
  } else if (stat.isFile() && path.extname(source).toLowerCase() === '.zip') {
    if (stat.size > maxTotal) throw Error(tr('ZIP 文件不能超过 128 MB'));
    const zip = await openPromise(source, {
      autoClose: false,
      strictFileNames: true,
      validateEntrySizes: true,
    }).catch(() => {
      throw Error(tr('无法打开 ZIP，请检查文件是否完整'));
    });
    try {
      for await (const entry of zip.eachEntry()) {
        count();
        const dir = entry.fileName.endsWith('/');
        const name = dir ? entry.fileName.slice(0, -1) : entry.fileName;
        safeRelative(name);
        const type = (entry.externalFileAttributes >>> 16) & 0o170000;
        if (entry.isEncrypted() || (type && type !== (dir ? 0o040000 : 0o100000)))
          throw Error(tr('不支持加密文件、符号链接或特殊文件'));
        if (dir || ignored(name)) continue;
        reserve(name, entry.uncompressedSize);
        const chunks: Buffer[] = [];
        let length = 0;
        for await (const buf of await zip.openReadStreamPromise(entry)) {
          length += buf.length;
          if (length > entry.uncompressedSize) throw Error(tr('ZIP 解压长度异常'));
          chunks.push(buf);
        }
        const bytes = Buffer.concat(chunks);
        if (length !== entry.uncompressedSize || crc32(bytes) !== entry.crc32)
          throw Error(tr('ZIP 文件校验失败'));
        await write(name, bytes);
      }
    } finally {
      zip.close();
    }
  } else throw Error(tr('请选择 ZIP 或已解压的扩展文件夹'));

  // Accept the manifest at the root or in one unambiguous wrapper folder.
  let prefix = '';
  if (!records.has('manifest.json')) {
    const options = [...records.keys()].filter((n) => n.endsWith('/manifest.json'));
    if (options.length !== 1)
      throw Error(tr('请选择只包含一个扩展的 ZIP，或选择含 manifest.json 的文件夹'));
    prefix = options[0].slice(0, -'manifest.json'.length);
    if ([...records.keys()].some((n) => !n.startsWith(prefix)))
      throw Error(tr('ZIP 内包含其他文件，请单独选择扩展文件夹'));
  }
  const files = new Map([...records].map(([n, d]) => [n.slice(prefix.length), d]));
  return {
    directory: path.join(staging, prefix),
    digest: directoryDigest(files),
    size: total,
    count: files.size,
  };
}
