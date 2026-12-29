import { tr } from './i18n';
/** Workspaces are folders. The browser profile remains keyed by its immutable container id. */
export const folderColors = ['blue', 'purple', 'pink', 'orange', 'green', 'slate'] as const;
export type FolderColor = (typeof folderColors)[number];
export const workspaceSymbols = [
  'layers',
  'orbit',
  'sparkles',
  'compass',
  'globe',
  'briefcase',
  'code',
  'book',
  'coffee',
  'leaf',
  'heart',
  'music',
  'camera',
  'mountain',
  'rocket',
  'lightning',
] as const;
export type WorkspaceSymbol = (typeof workspaceSymbols)[number];
export type WorkspaceAppearance = { color: FolderColor; symbol?: WorkspaceSymbol; image?: string };
export type Workspace = { id: string; name: string } & WorkspaceAppearance;
type AppearancePatch = { symbol?: WorkspaceSymbol; image?: string | null };

// Only the small, metadata-free PNG rendered by the editor can enter the index.
// In particular, never resolve a filename or network URL stored as a space icon.
export const workspaceImageSize = 128;
export function validWorkspaceImage(value: unknown): value is string {
  if (
    typeof value !== 'string' ||
    value.length > 100_000 ||
    !value.startsWith('data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAIAAAACA')
  )
    return false;
  const bytes = value.slice(22);
  if (bytes.length % 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(bytes)) return false;
  return atob(bytes.slice(-20)).endsWith('\x00\x00\x00\x00IEND\xaeB\x60\x82');
}
function cleanAppearance(item: Workspace): Workspace {
  const result: Workspace = { id: item.id, name: item.name, color: item.color };
  if (workspaceSymbols.includes(item.symbol)) result.symbol = item.symbol;
  if (validWorkspaceImage(item.image)) result.image = item.image;
  return result;
}
export type WorkspaceIndex = {
  version: 1;
  selectedId: string;
  items: Workspace[];
  membership: Record<string, string>;
};
export type WorkspaceAction =
  | { op: 'select'; id: string }
  | ({ op: 'create'; name: string; color: FolderColor; containers?: string[] } & AppearancePatch)
  | ({ op: 'edit'; id: string; name: string; color: FolderColor } & AppearancePatch)
  | { op: 'move'; containers: string[]; to: string }
  | { op: 'delete'; id: string; to: string };

function validId(id: unknown): id is string {
  return typeof id === 'string' && /^[\w-]{1,64}$/.test(id) && !Object.hasOwn(Object.prototype, id);
}
function nameOf(input: unknown) {
  if (typeof input !== 'string') throw Error(tr('请输入空间名称'));
  const name = input.trim().normalize('NFC');
  if (!name || name.length > 48 || /[\x00-\x1f\x7f]/.test(name))
    throw Error(tr('空间名称需为 1–48 个字符'));
  return name;
}
function validateColor(color: FolderColor) {
  if (!folderColors.includes(color)) throw Error(tr('请选择空间颜色'));
  return color;
}
export function defaultWorkspace(): WorkspaceIndex {
  return {
    version: 1,
    selectedId: 'default',
    items: [{ id: 'default', name: tr('默认空间'), color: 'blue' }],
    membership: {},
  };
}

export function validWorkspaceIndex(v: any): v is WorkspaceIndex {
  if (
    !v ||
    v.version !== 1 ||
    !Array.isArray(v.items) ||
    !v.items.length ||
    !v.membership ||
    typeof v.membership !== 'object' ||
    Array.isArray(v.membership)
  )
    return false;
  const seen = new Set<string>();
  for (const folder of v.items) {
    if (
      !folder ||
      !validId(folder.id) ||
      seen.has(folder.id) ||
      typeof folder.name !== 'string' ||
      !folder.name.trim() ||
      !folderColors.includes(folder.color)
    )
      return false;
    seen.add(folder.id);
  }
  return seen.has(v.selectedId);
}

/** Upgrade an ungrouped library in place, or attach newly imported containers. */
export function reconcileWorkspaces(index: WorkspaceIndex, ids: string[]): WorkspaceIndex {
  const folders = new Set(index.items.map((f) => f.id));
  const membership: Record<string, string> = {};
  for (const id of ids) {
    if (!validId(id)) continue;
    const current = index.membership[id];
    membership[id] = folders.has(current) ? current : index.selectedId;
  }
  return { ...index, items: index.items.map(cleanAppearance), membership };
}

export function updateWorkspaces(
  index: WorkspaceIndex,
  action: WorkspaceAction,
  newId: () => string,
): WorkspaceIndex {
  const next = { ...index, items: index.items.slice(), membership: { ...index.membership } };
  const find = (id: string) => {
    const folder = next.items.find((f) => f.id === id);
    if (!folder) throw Error(tr('找不到该空间，请刷新后重试'));
    return folder;
  };
  const move = (ids: string[], to: string) => {
    find(to);
    if (!Array.isArray(ids) || !ids.length) throw Error(tr('请选择要移动的容器'));
    for (const id of new Set(ids)) {
      if (!validId(id) || !Object.hasOwn(next.membership, id))
        throw Error(tr('容器已不存在，请刷新后重试'));
      next.membership[id] = to;
    }
  };
  switch (action.op) {
    case 'create':
    case 'edit': {
      const previous = action.op === 'edit' ? find(action.id) : undefined;
      const id = previous?.id ?? newId();
      const name = nameOf(action.name);
      const color = validateColor(action.color);
      const item: Workspace = { id, name, color };
      const symbol = action.symbol === undefined ? previous?.symbol : action.symbol;
      const image = action.image === undefined ? previous?.image : action.image;
      if (symbol !== undefined) {
        if (!workspaceSymbols.includes(symbol)) throw Error(tr('请选择有效的空间图标'));
        item.symbol = symbol;
      }
      if (image != null) {
        if (!validWorkspaceImage(image)) throw Error(tr('请重新选择空间图片'));
        item.image = image;
      }
      if (next.items.some((f) => f.id !== id && f.name.toLowerCase() === name.toLowerCase()))
        throw Error(tr('已存在同名空间'));
      if (action.op === 'edit') next.items = next.items.map((f) => (f.id === id ? item : f));
      else {
        if (!validId(id) || next.items.some((f) => f.id === id)) throw Error(tr('无法创建空间，请重试'));
        next.items.push(item);
        next.selectedId = id;
        if (action.containers?.length) move(action.containers, id);
      }
      break;
    }
    case 'select':
      next.selectedId = find(action.id).id;
      break;
    case 'move':
      move(action.containers, action.to);
      break;
    case 'delete': {
      if (next.items.length === 1) throw Error(tr('请至少保留一个空间'));
      const id = find(action.id).id,
        target = find(action.to).id;
      if (id === target) throw Error(tr('请指定另一个空间'));
      for (const [container, folder] of Object.entries(next.membership)) {
        if (folder === id) next.membership[container] = target;
      }
      next.items = next.items.filter((f) => f.id !== id);
      if (next.selectedId === id) next.selectedId = target;
      break;
    }
    default:
      throw Error(tr('未知的空间操作'));
  }
  return next;
}
