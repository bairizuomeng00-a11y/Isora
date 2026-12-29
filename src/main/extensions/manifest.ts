import { tr } from '../../shared/i18n';
import path from 'node:path';
import fs from 'node:fs';
import { hash, safeRelative } from './package';

export type ExtensionEntry = {
  id: string;
  name: string;
  version: string;
  folder: string;
  popup: string;
  options: string;
};
export type InstalledExtension = ExtensionEntry & { enabled: boolean; manifestHash?: string };
export type LibraryEntry = ExtensionEntry & { defaultEnabled: boolean; manifestHash: string };

// Match Chromium's unpacked-extension identifiers without starting background
// scripts during import. A path-derived ID uses the final folder, not staging.
// https://chromium.googlesource.com/chromium/src/+/main/components/crx_file/id_util.cc
export function extensionID(key: unknown, folder: string) {
  let input: Buffer | string = folder;
  if (key !== undefined) {
    if (typeof key !== 'string') throw Error(tr('扩展公钥格式不支持'));
    const encoded = key.replace(
      /-----BEGIN (?:RSA )?PUBLIC KEY-----|-----END (?:RSA )?PUBLIC KEY-----|\s/g,
      '',
    );
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) throw Error(tr('扩展公钥格式不支持'));
    input = Buffer.from(encoded, 'base64');
    if (input.length === 0 || input.toString('base64').replace(/=+$/, '') !== encoded.replace(/=+$/, ''))
      throw Error(tr('扩展公钥无效'));
  }
  return hash(input)
    .slice(0, 32)
    .replace(/./g, (s) => String.fromCharCode(97 + parseInt(s, 16)));
}

function readSmallFile(folder: string, source: string, max: number) {
  let file = folder;
  for (const segment of safeRelative(source)) {
    file = path.join(file, segment);
    if (fs.lstatSync(file).isSymbolicLink()) throw Error(tr('不支持符号链接'));
  }
  const info = fs.statSync(file);
  if (!info.isFile() || info.size > max) throw Error(tr('无效的扩展资源'));
  return fs.readFileSync(file);
}
function iconData(folder: string, icons: unknown) {
  if (!icons || typeof icons !== 'object') return '';
  const keys = Object.keys(icons).sort((a, b) => Math.abs(Number(a) - 64) - Math.abs(Number(b) - 64));
  for (const key of keys.slice(0, 5)) {
    const file = icons[key];
    if (typeof file !== 'string' || !/\.png$/i.test(file)) continue;
    try {
      const bytes = readSmallFile(folder, file, 200 * 1024);
      if (
        bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a' &&
        bytes.readUInt32BE(16) <= 512 &&
        bytes.readUInt32BE(20) <= 512
      )
        return 'data:image/png;base64,' + bytes.toString('base64');
    } catch {
      /* Optional icons may be missing. */
    }
  }
  return '';
}
function localPage(value: unknown) {
  if (value == null || value === '') return '';
  if (
    typeof value !== 'string' ||
    value.length > 2048 ||
    /^(?:[a-z][a-z0-9+.-]*:|\/\/)|[\\\0-\x1f]/i.test(value)
  )
    throw Error(tr('扩展页面必须为本地文件'));
  return value;
}

export function readManifest(folder: string, destination = folder, withIcon = false) {
  if (!path.isAbsolute(folder) || !fs.lstatSync(folder).isDirectory())
    throw Error(tr('找不到扩展文件夹'));
  const bytes = readSmallFile(folder, 'manifest.json', 1024 * 1024);
  let m: any;
  try {
    m = JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/, ''));
  } catch {
    throw Error(tr('manifest.json 格式无效'));
  }
  if (
    ![2, 3].includes(m?.manifest_version) ||
    typeof m.name !== 'string' ||
    !m.name.trim() ||
    m.name.length > 180 ||
    typeof m.version !== 'string' ||
    !/^\d+(?:\.\d+){0,3}$/.test(m.version)
  )
    throw Error(tr('请选择包含有效 Chrome 扩展清单的文件夹或 ZIP'));
  const clean = (text: string) => text.replace(/[\0-\x1f\u202a-\u202e\u2066-\u2069]/g, ' ').trim();
  const entry: LibraryEntry = {
    id: extensionID(m.key, destination),
    folder: destination,
    name: clean(m.name),
    version: m.version,
    popup: localPage(m.action?.default_popup || m.browser_action?.default_popup),
    options: localPage(m.options_ui?.page || m.options_page),
    manifestHash: hash(bytes),
    defaultEnabled: false,
  };
  const values = (v: any) =>
    Array.isArray(v) ? v.filter((x: any) => typeof x === 'string').map(clean) : [];
  const permissions = Array.from(
    new Set([
      ...values(m.permissions),
      ...values(m.host_permissions),
      ...(Array.isArray(m.content_scripts)
        ? m.content_scripts.flatMap((s: any) => values(s?.matches))
        : []),
    ]),
  );
  return {
    entry,
    permissions,
    icon: withIcon ? iconData(folder, m.icons || m.action?.default_icon) : '',
  };
}

export function checkManifest(row: LibraryEntry | InstalledExtension, withIcon = false) {
  const result = readManifest(row.folder, row.folder, withIcon);
  if (result.entry.id !== row.id || result.entry.manifestHash !== row.manifestHash)
    throw Error(tr('扩展清单已变更，请核对权限并重新导入'));
  return result;
}

export function asInstalled(entry: LibraryEntry): InstalledExtension {
  const { id, name, version, folder, popup, options, manifestHash } = entry;
  return { id, name, version, folder, popup, options, manifestHash, enabled: true };
}
