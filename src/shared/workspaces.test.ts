import { describe, it, expect } from 'vitest';
import {
  defaultWorkspace,
  reconcileWorkspaces,
  updateWorkspaces,
  validWorkspaceIndex,
  type WorkspaceIndex,
  type WorkspaceAction,
} from './workspaces';

const original = () => reconcileWorkspaces(defaultWorkspace(), ['legacy-a', 'legacy-b']);
const change = (i: WorkspaceIndex, a: WorkspaceAction) => updateWorkspaces(i, a, () => 'new');
const second = () => change(original(), { op: 'create', name: '   Projects ', color: 'purple' });
describe('folder index', () => {
  it('adopts old profile IDs without renaming or cloning them', () => {
    const initial = original();
    expect(initial.membership).toEqual({ 'legacy-a': 'default', 'legacy-b': 'default' });
    expect(reconcileWorkspaces(initial, Object.keys(initial.membership))).toEqual(initial);
    expect(validWorkspaceIndex(initial)).toBe(true);
  });
  it('selects a new empty folder and groups later creations or imports there', () => {
    const i = second();
    expect(i.items[1]).toEqual({ id: 'new', name: 'Projects', color: 'purple' });
    expect(i.selectedId).toBe('new');
    expect(i.membership).toEqual(original().membership);
    const after = reconcileWorkspaces(i, ['legacy-a', 'legacy-b', 'batch1', 'batch2']);
    expect(after.membership).toEqual({ ...i.membership, batch1: 'new', batch2: 'new' });
    expect(change(after, { op: 'select', id: 'default' }).membership.batch2).toBe('new');
  });
  it('can create and populate a folder in one transaction', () => {
    const moved = change(original(), {
      op: 'create',
      name: '读书',
      color: 'green',
      containers: ['legacy-b'],
    });
    expect(moved.membership).toEqual({ 'legacy-a': 'default', 'legacy-b': 'new' });
  });
  it('preserves membership on rename and color changes', () => {
    const i = change(second(), { op: 'edit', id: 'default', name: '日常', color: 'orange' });
    expect(i.items[0].name).toBe('日常');
    expect(i.membership).toEqual(original().membership);
  });
  it('moves a batch atomically and never assigns a container to multiple folders', () => {
    const i = second(),
      updated = change(i, { op: 'move', to: 'new', containers: ['legacy-a', 'legacy-b', 'legacy-a'] });
    expect(updated.membership).toEqual({ 'legacy-a': 'new', 'legacy-b': 'new' });
    expect(() => change(i, { op: 'move', to: 'new', containers: ['legacy-a', 'missing'] })).toThrow();
    expect(i.membership).toEqual(original().membership);
  });
  it('reassigns all children and keeps a valid selection when deleting a folder', () => {
    const i = change(second(), { op: 'delete', id: 'default', to: 'new' });
    expect(i.membership).toEqual({ 'legacy-a': 'new', 'legacy-b': 'new' });
    expect(i.items.map((f) => f.id)).toEqual(['new']);
    expect(i.selectedId).toBe('new');
    expect(change(second(), { op: 'delete', id: 'new', to: 'default' })).toEqual(original());
  });
  it('never deletes the final folder and rejects stale destinations', () => {
    expect(() => change(original(), { op: 'delete', id: 'default', to: 'new' })).toThrow();
    expect(() => change(second(), { op: 'delete', id: 'new', to: 'new' })).toThrow();
    expect(() => change(second(), { op: 'select', id: 'bad' })).toThrow();
    expect(() => change(second(), { op: 'move', to: 'bad', containers: ['legacy-a'] })).toThrow();
  });
  it.each(['', '     ', 'projects', 'Projects  ', 'a\nb', 'x'.repeat(49)])(
    'rejects invalid and duplicate names %j',
    (name) => {
      expect(() => change(second(), { op: 'edit', id: 'default', name, color: 'blue' })).toThrow();
    },
  );
  it('rejects unsupported schemas, invalid IDs and colors', () => {
    for (const value of [
      undefined,
      {},
      null,
      { ...original(), version: 2 },
      { ...original(), selectedId: 'bad' },
      { ...original(), items: [] },
      { ...original(), items: [{ id: '__proto__' }] },
    ])
      expect(validWorkspaceIndex(value)).toBe(false);
    expect(() => change(original(), { op: 'create', name: 'a', color: ('purple' + ';') as any })).toThrow();
  });
  it('cleans orphaned membership and stale deleted containers', () => {
    const base = second();
    base.membership['legacy-b'] = 'gone';
    expect(reconcileWorkspaces(base, ['legacy-b']).membership).toEqual({ 'legacy-b': 'new' });
  });
});

describe('workspace icon persistence', () => {
  const image =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAIAAAACACAMAAAD04JH5AAAAA1BMVEU4iPojMICzAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAJklEQVR4nO3BAQEAAACCIP+vbkhAAQAAAAAAAAAAAAAAAAAAAO8GQIAAAfnHrWYAAAAASUVORK5CYII=';
  it('keeps images and symbols across renames, moves and selections, clears only upon an explicit reset', () => {
    const created = change(original(), {
      op: 'create',
      name: '海边',
      color: 'blue',
      symbol: 'compass',
      image,
    });
    expect(created.items[1].image).toBe(image);
    const moved = change(created, { op: 'move', containers: ['legacy-a'], to: 'new' });
    const renamed = change(moved, { op: 'edit', id: 'new', name: '归档', color: 'purple' });
    const restored = change(renamed, { op: 'edit', id: 'new', name: '归档', color: 'purple', image: null });
    expect(renamed.items[1]).toMatchObject({ image, symbol: 'compass', name: '归档' });
    expect(restored.items[1].image).toBeUndefined();
    expect(restored.items[1].symbol).toBe('compass');
    expect(restored.membership).toEqual(moved.membership);
    expect(reconcileWorkspaces(JSON.parse(JSON.stringify(renamed)), Object.keys(moved.membership))).toEqual(
      renamed,
    );
  });
  it('repairs unknown symbols or corrupt local thumbnails without resetting a workspace', () => {
    const index = second();
    const item = index.items[1];
    item.image = 'https://example.org/private.png';
    item.symbol = 'mystery' as any;
    expect(validWorkspaceIndex(index)).toBe(true);
    expect(reconcileWorkspaces(index, Object.keys(index.membership))).toEqual(second());
  });
  it.each([
    'file:///Users/foo.png',
    'https://example.org',
    'data:image/svg+xml;base64,bm8=',
    image.slice(0, -16),
    image + 'a'.repeat(99000 + 1000),
  ])('rejects invalid image input %#', (input) => {
    expect(() => change(original(), { op: 'create', name: '图标', color: 'blue', image: input })).toThrow(
      '请重新选择空间图片',
    );
  });
  it('rejects a symbol outside the preset list', () => {
    expect(() =>
      change(original(), { op: 'create', name: '图标', color: 'blue', symbol: 'unsupported' as any }),
    ).toThrow();
  });
});
