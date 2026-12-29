import { tr, isEnglish } from '../shared/i18n';
import { useEffect, useState } from 'react';
import {
  LayoutDashboard,
  LayoutGrid,
  Ellipsis,
  Settings,
  Globe2,
  Puzzle,
  CodeXml,
  ChevronsUpDown,
  ChevronRight,
  ChevronDown,
  Check,
  Pencil,
  Trash2,
  ArrowUpCircle,
  Plus,
  LoaderCircle,
  MoveRight,
} from 'lucide-react';
import {
  Dialog,
  Icon,
  Button,
  Field,
  Select,
  Popover,
  MenuItem,
  ContainerName,
  cover,
  useApp,
  error,
} from './common';
import { CardMenu } from './overview';
import {
  folderColors,
  workspaceSymbols,
  type WorkspaceAppearance,
  type Workspace,
} from '../shared/workspaces';
import { WorkspaceIconEditor, WorkspaceMark } from './workspace-icon';

const moreItems = () =>
  [
    ['proxy', tr('代理与订阅'), Globe2],
    ['extensions', tr('扩展管理'), Puzzle],
    ['scripts', tr('脚本'), CodeXml],
  ] as const;

function FolderPicker({ close }: { close: () => void }) {
  const a = useApp();
  const edit = (folder?: Workspace) => {
    close();
    a.show('folder', { folder });
  };
  return (
    <>
      <div className="folder-scroll">
        {a.index.items.map((f: Workspace) => (
          <div className="folder-choice row" key={f.id}>
            <button
              className="fill row"
              data-folder={f.id}
              title={f.name}
              aria-pressed={a.workspace.id === f.id}
              onClick={() => {
                close();
                a.chooseWorkspace(f.id);
              }}
            >
              <WorkspaceMark value={f} />
              <span className="fill cut">{f.name}</span>
              {a.workspace.id === f.id && <Check size={15} className="tinted" />}
            </button>
            <Icon
              title={tr('编辑空间 · {0}', f.name)}
              className="edit-folder"
              size={14}
              icon={Pencil}
              onClick={() => edit(f)}
            />
          </div>
        ))}
      </div>
      <hr />
      <MenuItem icon={Plus} label={tr('新建空间')} data-action="newWorkspace" onClick={() => edit()} />
    </>
  );
}
export function Sidebar() {
  const a = useApp(),
    [menu, setMenu] = useState<any>();
  const close = () => setMenu(undefined);
  const folders = menu?.type === 'folders',
    more = menu?.type === 'more';
  function open(type: string, event: React.MouseEvent, e?: any) {
    event.preventDefault();
    const b = event.currentTarget.getBoundingClientRect();
    const pos =
      event.type === 'contextmenu'
        ? { x: event.clientX, y: event.clientY }
        : type === 'container'
          ? { x: b.right + 3, y: b.top }
          : { x: b.left, y: b.bottom + 5 };
    const right = document.querySelector('.heading')?.getBoundingClientRect().left ?? b.right + 24;
    const width =
      type === 'folders'
        ? Math.min(244, Math.max(182, Math.floor(right - b.left - 12)))
        : type === 'more' && isEnglish()
          ? Math.max(196, b.width)
          : b.width;
    setMenu({ type, pos, e, width });
  }
  useEffect(() => {
    if (!menu) return;
    window.addEventListener('resize', close);
    return () => window.removeEventListener('resize', close);
  }, [menu]);
  useEffect(() => {
    close();
  }, [a.modal, a.page, a.workspace.id]);
  const items = [...a.envs].sort((x, y) => Number(!!y.pinned) - Number(!!x.pinned));
  const activeMore = moreItems().some(([key]) => key === a.page);
  return (
    <aside className="sidebar mac">
      <div className="traffic drag" />
      <button
        className={'workspace-switch nav ' + (folders ? 'pressed' : '')}
        data-action="workspace"
        aria-haspopup="true"
        aria-expanded={folders}
        title={tr('切换空间 · {0}', a.workspace.name)}
        onClick={(e) => open('folders', e)}
      >
        <WorkspaceMark value={a.workspace} />
        <span className="fill cut">{a.workspace.name}</span>
        <ChevronsUpDown size={15} className="muted" />
      </button>
      <nav aria-label={tr('主导航')}>
        {(
          [
            ['dashboard', tr('仪表盘'), LayoutDashboard],
            ['spaces', tr('空间总览'), LayoutGrid],
          ] as const
        ).map(([id, title, I]) => (
          <button
            className={'nav ' + (a.page === id ? 'active' : '')}
            aria-current={a.page === id ? 'page' : undefined}
            key={id}
            data-nav={id}
            onClick={() => a.go(id)}
          >
            <I size={17} />
            <span className="fill">{title}</span>
          </button>
        ))}
        <button
          className={'nav ' + (activeMore ? 'active' : more ? 'pressed' : '')}
          data-nav="more"
          aria-haspopup="true"
          aria-expanded={more}
          onClick={(e) => open('more', e)}
        >
          <Ellipsis size={17} />
          <span className="fill">{tr('更多')}</span>
          <ChevronDown className="more-arrow" size={14} />
        </button>
      </nav>
      <div className="rail-rule" />
      <div className="side-lower" aria-label={tr('当前空间的容器')}>
        {items.map((e) => {
          const r = a.live[e.id],
            busy = a.busy.has(e.id);
          return (
            <div key={e.id} className="env-link" onContextMenu={(ev) => open('container', ev, e)}>
              <button
                className="nav side-env"
                data-container={e.id}
                onClick={() => a.enter(e)}
                disabled={busy}
                title={
                  e.name +
                  (r?.proxyIssue
                    ? tr(' · 代理异常')
                    : r?.external
                      ? tr(' · 外部 Chrome')
                      : r
                        ? tr(' · 运行中，点击进入')
                        : tr(' · 已关闭，点击开启并进入'))
                }
              >
                <img src={cover(e.cover)} alt="" />
                <ContainerName name={e.name} fill />
                {busy ? (
                  <LoaderCircle size={13} className="spin" />
                ) : (
                  <i className={'dot ' + (r?.proxyIssue ? 'warn' : r ? 'green' : 'idle')} />
                )}
              </button>
              <Icon
                className="env-more"
                title={tr('容器操作 · {0}', e.name)}
                onClick={(ev: any) => open('container', ev, e)}
                icon={Ellipsis}
                size={16}
              />
            </div>
          );
        })}
        {!items.length && (
          <button className="nav side-create" onClick={() => a.show('editor')}>
            <Plus size={17} />
            <span className="fill">{tr('新建容器')}</span>
          </button>
        )}
      </div>
      {a.hasUpdate && (
        <button
          className="core-notice row"
          data-action="coreNotice"
          onClick={() => {
            a.go('proxy');
            a.show('core');
          }}
        >
          <ArrowUpCircle size={19} />
          <span className="fill">
            <strong>{tr('Mihomo 可更新')}</strong>
            <small>{a.coreUpdate.version}</small>
          </span>
          <ChevronRight size={14} />
        </button>
      )}
      <div className="side-base">
        <div className="rail-rule" />
        <button
          data-nav="settings"
          className={'nav ' + (a.page === 'settings' ? 'active' : '')}
          onClick={() => a.go('settings')}
        >
          <Settings size={17} />
          <span className="fill">{tr('设置')}</span>
        </button>
      </div>
      {(folders || more) && (
        <Popover pos={menu.pos} width={menu.width} close={close}>
          {folders ? (
            <FolderPicker close={close} />
          ) : (
            moreItems().map(([key, title, I]) => (
              <MenuItem
                key={key}
                icon={I}
                label={title}
                data-nav={key}
                active={a.page === key}
                onClick={() => {
                  close();
                  a.go(key);
                }}
              />
            ))
          )}
        </Popover>
      )}
      {menu?.type === 'container' && <CardMenu e={menu.e} pos={menu.pos} close={close} />}
    </aside>
  );
}

export function FolderDialog({
  data,
}: {
  data: { folder?: Workspace; ids?: string[]; onDone?: () => void };
}) {
  const a = useApp(),
    f = data.folder;
  const [name, setName] = useState(f?.name || ''),
    [appearance, setAppearance] = useState<WorkspaceAppearance>({
      color: f?.color || folderColors[a.index.items.length % folderColors.length],
      symbol: f
        ? (f.symbol ?? 'layers')
        : workspaceSymbols[a.index.items.length % workspaceSymbols.length],
      image: f?.image,
    }),
    [decoding, setDecoding] = useState(false);
  const [removing, remove] = useState(false),
    [busy, setBusy] = useState(false),
    [message, alert] = useState('');
  const other: Workspace[] = a.index.items.filter((x: Workspace) => x.id !== f?.id);
  const [to, dest] = useState(other[0]?.id || '');
  const total = f ? a.allEnvs.filter((e: any) => a.index.membership[e.id] === f.id).length : 0;
  const title = removing
    ? tr('删除空间')
    : f
      ? tr('编辑空间')
      : data.ids
        ? tr('新建空间并移动容器')
        : tr('新建空间');
  const save = async () => {
    if (busy || decoding) return;
    const design = { ...appearance, image: appearance.image ?? null };
    setBusy(true);
    try {
      await a.manageWorkspace(
        removing && f
          ? { op: 'delete', id: f.id, to }
          : f
            ? { op: 'edit', id: f.id, name, ...design }
            : { op: 'create', name, ...design, containers: data.ids },
      );
      data.onDone?.();
      a.toast(
        removing
          ? total
            ? tr('已删除空间，容器已移至「{0}」', other.find((w) => w.id === to)?.name)
            : tr('已删除该空间')
          : f
            ? tr('已保存空间设置')
            : data.ids
              ? tr('容器已移至「{0}」', name.trim())
              : tr('已创建「{0}」', name.trim()),
      );
    } catch (err) {
      alert(error(err));
      setBusy(false);
    }
  };
  return (
    <Dialog
      width={removing ? 425 : 444}
      busy={busy}
      title={title}
      footer={
        <>
          {f && !removing && other.length > 0 && (
            <Button
              icon={Trash2}
              className="red"
              data-action="deleteFolder"
              onClick={() => {
                remove(true);
                alert('');
              }}
              disabled={busy || decoding}
            >
              {tr('删除空间')}
            </Button>
          )}
          <div className="fill" />
          <Button
            disabled={busy}
            onClick={
              removing
                ? () => {
                    remove(false);
                    alert('');
                  }
                : a.close
            }
          >
            {tr('取消')}
          </Button>
          <Button
            busy={busy}
            data-action="saveFolder"
            className={removing ? 'danger' : 'primary'}
            disabled={decoding || (!removing && !name.trim())}
            onClick={save}
          >
            {removing
              ? total
                ? tr('移动并删除空间')
                : tr('删除空间')
              : f
                ? tr('保存')
                : data.ids
                  ? tr('创建并移动')
                  : tr('创建空间')}
          </Button>
        </>
      }
    >
      {removing ? (
        <div className="edit-form">
          <p className="folder-prompt">
            {total
              ? tr(
                  '「{0}」里有 {1} 个容器。删除空间前，先将它们移到另一个空间。登录、扩展、代理和标签页都将保留。',
                  f?.name,
                  total,
                )
              : tr('「{0}」是空的，确定删除这个空间吗？', f?.name)}
          </p>
          {!!total && (
            <Field label={tr('移至空间')}>
              <Select value={to} set={dest} items={other.map((x) => [x.id, x.name])} />
            </Field>
          )}
        </div>
      ) : (
        <WorkspaceIconEditor
          value={appearance}
          onChange={setAppearance}
          onError={alert}
          onLoading={setDecoding}
          locked={busy}
        >
          <Field label={tr('空间名称')}>
            <input
              id="folder-name"
              autoFocus
              maxLength={48}
              placeholder={tr('例如，日常工作')}
              value={name}
              onFocus={(ev) => ev.target.select()}
              onChange={(ev) => {
                setName(ev.target.value);
                alert('');
              }}
              onKeyDown={(ev) => {
                if (ev.key === 'Enter' && !ev.nativeEvent.isComposing && !busy && name.trim()) save();
              }}
            />
          </Field>
        </WorkspaceIconEditor>
      )}
      {message && (
        <p className="error-text note" role="alert">
          {message}
        </p>
      )}
    </Dialog>
  );
}
export function MoveDialog({ data: d }: any) {
  const a = useApp(),
    destinations: Workspace[] = a.index.items.filter((x: Workspace) => x.id !== a.workspace.id);
  const [busy, b] = useState(false);
  const move = async (to: Workspace) => {
    b(true);
    try {
      await a.manageWorkspace({ op: 'move', containers: d.ids, to: to.id });
      d.onDone?.();
      a.toast(tr('已将 {0} 个容器移至「{1}」', d.ids.length, to.name));
    } catch (err) {
      a.fail(err);
      b(false);
    }
  };
  return (
    <Dialog
      title={tr('移至空间')}
      width={390}
      busy={busy}
      sub={tr('从「{0}」移动 {1} 个容器，保留所有浏览数据。', a.workspace.name, d.ids.length)}
    >
      <div className="move-list">
        {destinations.map((f) => (
          <button
            key={f.id}
            className="menu-item"
            disabled={busy}
            data-to={f.id}
            onClick={() => move(f)}
          >
            <WorkspaceMark value={f} />
            <span className="fill cut">{f.name}</span>
            <MoveRight size={15} />
          </button>
        ))}
        {destinations.length > 0 && <hr />}
        <MenuItem
          icon={Plus}
          label={tr('新建空间…')}
          disabled={busy}
          onClick={() => a.show('folder', { ids: d.ids, onDone: d.onDone })}
        />
      </div>
    </Dialog>
  );
}
