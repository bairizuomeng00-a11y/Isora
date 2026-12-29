import { listSeparator, tr } from '../../shared/i18n';
import { app, dialog } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { shellWindow } from '../trust';
import { stagePackage } from './package';
import { asInstalled, checkManifest, readManifest, type LibraryEntry } from './manifest';

const root = () => path.join(app.getPath('userData'), 'Local Extensions');
const file = () => path.join(app.getPath('userData'), 'data', 'extension-library.json');
const damaged = () => Error(tr('扩展库清单异常，未覆盖原设置'));

export function readCatalog(): LibraryEntry[] {
  if (!fs.existsSync(file())) return [];
  let content: any;
  try {
    if (!fs.lstatSync(file()).isFile()) throw damaged();
    content = JSON.parse(fs.readFileSync(file(), 'utf8'));
  } catch {
    throw damaged();
  }
  if (content?.version !== 1 || !Array.isArray(content.items)) throw damaged();
  const ids = new Set<string>();
  for (const x of content.items) {
    if (
      !x ||
      typeof x.id !== 'string' ||
      !/^[a-p]{32}$/.test(x.id) ||
      ids.has(x.id) ||
      typeof x.folder !== 'string' ||
      path.dirname(x.folder) !== root() ||
      !/^[a-zA-Z0-9_-][a-zA-Z0-9_.-]+$/.test(path.basename(x.folder)) ||
      typeof x.defaultEnabled !== 'boolean' ||
      !/^[a-f0-9]{64}$/.test(x.manifestHash) ||
      ![x.name, x.version, x.popup, x.options].every((v) => typeof v === 'string')
    )
      throw damaged();
    ids.add(x.id);
  }
  return content.items;
}
function saveCatalog(items: LibraryEntry[]) {
  const dest = file(),
    tmp = dest + '.' + randomUUID() + '.tmp';
  try {
    fs.writeFileSync(tmp, JSON.stringify({ version: 1, items }), { mode: 0o600, flag: 'wx' });
    fs.renameSync(tmp, dest);
  } finally {
    fs.rmSync(tmp, { force: true });
  }
}
export function findCandidate(id: string) {
  const item = readCatalog().find((v) => v.id === id);
  if (!item) throw Error(tr('扩展已从库中移除'));
  return item;
}

// The library is shared, installation choices and extension data are not.
// Snapshot only once, at creation, so a later opt-out is never reversed.
export function newProfileExtensions() {
  let catalog: LibraryEntry[];
  try {
    catalog = readCatalog();
  } catch {
    return [];
  }
  return catalog.flatMap((item) => {
    if (!item.defaultEnabled) return [];
    try {
      return [asInstalled(checkManifest(item).entry)];
    } catch {
      return [];
    }
  });
}

export function catalogView() {
  return readCatalog().map((row) => {
    const { id, name, version, defaultEnabled } = row;
    try {
      const { permissions, icon } = checkManifest(row, true);
      return { id, name, version, defaultEnabled, permissions, icon, available: true };
    } catch {
      return { id, name, version, defaultEnabled, permissions: [], icon: '', available: false };
    }
  });
}
export function editCatalog(action: string, id: string, enabled?: boolean) {
  const rows = readCatalog(),
    row = rows.find((x) => x.id === id);
  if (!row) throw Error(tr('扩展已从库中移除'));
  if (action === 'default' && typeof enabled === 'boolean') {
    if (enabled) checkManifest(row);
    row.defaultEnabled = enabled;
    saveCatalog(rows);
  } else if (action === 'remove') {
    // Existing registrations can still point at this directory.
    saveCatalog(rows.filter((x) => x.id !== id));
  } else throw Error(tr('无效的扩展库操作'));
}

let importing = false;
export async function importCandidate() {
  if (importing) throw Error(tr('请等待当前导入完成'));
  importing = true;
  let scratch: string | undefined;
  try {
    const win = shellWindow();
    const choice = await dialog.showOpenDialog(win, {
      title: tr('添加到扩展库'),
      message: tr('选择扩展 ZIP 或直接包含 manifest.json 的文件夹'),
      properties: ['openFile', 'openDirectory'],
      filters: [{ name: tr('扩展压缩包'), extensions: ['zip'] }],
    });
    if (choice.canceled || choice.filePaths.length !== 1) return;
    await fs.promises.mkdir(root(), { recursive: true, mode: 0o700 });
    if (!(await fs.promises.lstat(root())).isDirectory()) throw Error(tr('扩展库文件夹不可用'));
    scratch = await fs.promises.mkdtemp(path.join(root(), '.import-'));
    const staging = path.join(scratch, 'source');
    await fs.promises.mkdir(staging, { mode: 0o700 });
    const { directory, digest } = await stagePackage(choice.filePaths[0], staging);
    const destination = path.join(root(), digest);
    const { entry, permissions } = readManifest(directory, destination);
    const duplicate = () => readCatalog().some((x) => x.id === entry.id || x.folder === entry.folder);
    if (duplicate()) throw Error(tr('扩展库中已有「{0}」', entry.name));
    const result = await dialog.showMessageBox(win, {
      type: 'question',
      message: tr('将「{0}」加入扩展库？', entry.name),
      detail: tr(
        '版本 {0} · 导入后可在各容器单独启用。请只导入可信扩展。\n\n所请求的权限或网站\n{1}',
        entry.version,
        permissions.join(listSeparator()) || tr('无'),
      ),
      buttons: [tr('取消'), tr('加入扩展库')],
      defaultId: 0,
      cancelId: 0,
    });
    if (result.response !== 1) return;
    // A previous library removal might have preserved files still used by
    // some profiles. Reuse only a byte-for-byte matching managed copy.
    if (fs.existsSync(destination)) {
      const verify = path.join(scratch, 'verify');
      await fs.promises.mkdir(verify, { mode: 0o700 });
      if ((await stagePackage(destination, verify)).digest !== digest)
        throw Error(tr('扩展目录已变更，已保留原副本'));
    } else await fs.promises.rename(directory, destination);
    checkManifest(entry);
    if (duplicate()) throw Error(tr('扩展库中已有「{0}」', entry.name));
    saveCatalog([...readCatalog(), entry]);
    return { id: entry.id, name: entry.name };
  } finally {
    importing = false;
    if (scratch) await fs.promises.rm(scratch, { force: true, recursive: true }).catch(() => {});
  }
}
