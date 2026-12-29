import { issueLabel, listSeparator, tr } from '../shared/i18n';
import { FlagText, flagTextOnly } from './region-flag';
import { useEffect, useState } from 'react';
import {
  LayoutGrid,
  Globe2,
  Puzzle,
  Settings2,
  ArrowRightLeft,
  Plus,
  Pin,
  PinOff,
  Copy,
  Trash2,
  Ellipsis,
  ArrowUpRight,
  FileInput,
  FileDown,
  Power,
  List,
  Check,
  SquareCheck,
  Play,
  RefreshCw,
  Fingerprint,
  Monitor,
  SlidersHorizontal,
  ExternalLink,
  SearchX,
} from 'lucide-react';
import {
  api,
  useApp,
  Button,
  Icon,
  Header,
  Tabs,
  SearchBox,
  MenuItem,
  Popover,
  ContainerName,
  cover,
  networkSummary,
  Empty,
  platform,
  Dialog,
} from './common';

export function CardMenu({ e, pos, close }: any) {
  const a = useApp(),
    id = e.id,
    r = a.live[id];
  const act = (f: Function) => () => {
    close();
    a.guard(f);
  };
  return (
    <Popover pos={pos} width={210} close={close}>
      {!r?.external && (
        <MenuItem
          icon={ArrowUpRight}
          label={r ? tr('进入容器') : tr('开启并进入')}
          disabled={a.busy.has(id)}
          onClick={act(() => a.enter(e))}
        />
      )}
      <MenuItem
        icon={r ? Power : Play}
        label={r ? tr('关闭并保留数据') : tr('后台开启')}
        disabled={a.busy.has(id)}
        onClick={act(() => (r ? a.stop(e) : a.start(e)))}
      />
      {!r?.external && (
        <MenuItem
          icon={Puzzle}
          label={tr('管理扩展')}
          onClick={act(() => a.show('extensions', { id }))}
        />
      )}
      {r && (r.proxyMode ?? e.proxyMode) === 'mihomo' && (
        <MenuItem icon={RefreshCw} label={tr('重启代理')} onClick={act(() => a.restart(e))} />
      )}
      <hr />
      <MenuItem
        icon={SlidersHorizontal}
        label={tr('编辑容器')}
        onClick={act(() => a.show('editor', { e }))}
      />
      <MenuItem
        icon={e.pinned ? PinOff : Pin}
        label={e.pinned ? tr('取消置顶') : tr('置顶容器')}
        onClick={act(() => a.patch(e, { pinned: !e.pinned }))}
      />
      <MenuItem
        icon={ArrowRightLeft}
        label={tr('移至空间…')}
        data-action="moveContainer"
        onClick={act(() => a.show('move', { ids: [id] }))}
      />
      <MenuItem icon={Copy} label={tr('复制配置')} onClick={act(() => a.show('editor', { copy: e }))} />
      <MenuItem
        icon={FileDown}
        label={tr('导出容器…')}
        onClick={act(() => a.show('export', { ids: [id] }))}
      />
      <MenuItem
        icon={Fingerprint}
        label={tr('重新生成指纹')}
        disabled={!!r}
        onClick={act(() =>
          a.confirm(
            tr('重新生成「{0}」的指纹？', e.name),
            tr('保留网站数据和代理。指纹改变可能让网站要求重新验证登录。'),
            async () => {
              await api.envRegenerateFP(id);
              await a.refresh();
              a.toast(tr('已更新指纹'));
            },
            tr('重新生成'),
          ),
        )}
      />
      {!r && (
        <MenuItem
          icon={ExternalLink}
          label={tr('Chrome 兼容模式…')}
          onClick={act(() =>
            a.confirm(
              tr('用外部 Chrome 打开？'),
              tr('此模式会单独启动 Chrome，沿用原版的扩展能力。它和内嵌版使用不同的登录与标签数据。'),
              () => a.enter(e, true),
              tr('打开 Chrome'),
            ),
          )}
        />
      )}
      <hr />
      <MenuItem icon={Trash2} label={tr('删除容器…')} danger onClick={act(() => a.remove([e]))} />
    </Popover>
  );
}
function ContainerTile({ e, kind, onPick, onMenu, chosen, multi }: any) {
  const a = useApp(),
    id = e.id,
    r = a.live[id],
    s = a.spaces[id],
    activity = a.busy.get(id) && tr(a.busy.get(id)),
    busy = !!activity;
  const shot = a.config.previews !== false && r && a.previews[id];
  const menu = (ev: any) => {
    ev.preventDefault();
    ev.stopPropagation();
    const b = ev.currentTarget.getBoundingClientRect();
    onMenu(e, {
      x: ev.type === 'contextmenu' ? ev.clientX : b.right - 200,
      y: ev.type === 'contextmenu' ? ev.clientY : b.bottom + 5,
    });
  };
  const enter = () =>
    multi || chosen ? onPick(id) : r?.external ? a.toast(tr('正在外部 Chrome 中运行')) : a.enter(e);
  const title = e.name;
  const text = networkSummary(a, e);
  const desc = r?.proxyIssue
    ? tr('代理异常')
    : r?.external
      ? tr('Chrome 兼容模式')
      : r
        ? tr('{0} 个标签页', s?.tabs?.length ?? 1)
        : platform(e);
  const pin = () => a.patch(e, { pinned: !e.pinned });
  const foreground = multi
    ? tr('选择')
    : r?.external
      ? tr('正在外部 Chrome 中运行')
      : r
        ? tr('进入')
        : tr('开启并进入');
  const status =
    activity ||
    (r?.proxyIssue ? tr('代理异常') : r?.external ? tr('外部 Chrome') : r ? tr('运行中') : tr('已关闭'));
  const statusHint =
    issueLabel(r?.proxyIssue) ||
    (r?.external
      ? tr('此容器在外部 Chrome 中运行')
      : r
        ? tr('网页和网络连接仍在后台运行，点击封面即可继续浏览')
        : tr('网页和网络连接已关闭，本机资料已保留'));
  const stateLabel = (
    <span className="container-state" role="status" title={statusHint}>
      <i className={'dot ' + (busy ? 'pending' : r?.proxyIssue ? 'warn' : r ? 'green' : 'idle')} />
      {status}
    </span>
  );
  const power = !multi && (
    <button
      type="button"
      className="container-power"
      data-action={r ? 'stopContainer' : 'startContainer'}
      disabled={busy}
      aria-busy={busy}
      aria-label={(activity || (r ? tr('关闭') : tr('开启'))) + ' ' + title}
      title={
        activity ||
        (r ? tr('关闭容器 · 保留本机资料，未提交的内容可能丢失') : tr('后台开启 · 点击封面可直接进入'))
      }
      onClick={(event) => {
        // A double click on a fast-starting container must not stop it again.
        if (event.detail > 1 || busy) return;
        if (r) a.stop(e);
        else a.start(e);
      }}
    >
      <svg className="power-glyph" width="16" height="16" viewBox="0 0 20 20" aria-hidden="true">
        <path fill="currentColor" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
      </svg>
      {kind === 'line' && (activity || (r ? tr('关闭') : tr('开启')))}
    </button>
  );
  const pick = (
    <button
      className={'choice ' + (chosen ? 'chosen' : '')}
      aria-label={tr('选择 {0}', title)}
      onClick={(ev) => {
        ev.stopPropagation();
        onPick(id);
      }}
    >
      {chosen ? <Check size={13} /> : null}
    </button>
  );
  return (
    <article
      className={
        'space-card ' +
        kind +
        (chosen ? ' chosen' : '') +
        (r ? ' running' : ' stopped') +
        (r && id === a.recent && !multi ? ' recent' : '') +
        (r?.proxyIssue ? ' issue' : '')
      }
      onContextMenu={menu}
      data-id={id}
      aria-busy={busy}
    >
      <div className="cover-frame">
        <button
          type="button"
          aria-label={foreground + ' ' + title}
          aria-pressed={multi ? chosen : undefined}
          disabled={busy && !multi}
          className="cover"
          onClick={enter}
          title={
            multi
              ? tr('选择容器')
              : r?.external
                ? statusHint
                : tr('{0}容器 · {1}', foreground, statusHint)
          }
        >
          <img src={shot?.image || cover(e.cover)} alt="" className={shot ? 'snapshot' : ''} />
          {shot?.page && (
            <img src={shot.page} className="snapshot snapshot-page" alt="" style={shot.rect} />
          )}
          {!shot && <span className="glaze" />}
          {kind === 'tile' && !multi && !busy && !r?.external && (
            <span className="enter-arrow" aria-hidden="true">
              {r ? tr('继续浏览') : tr('开启并进入')} <ArrowUpRight size={15} />
            </span>
          )}
        </button>
        {kind === 'tile' && (
          <>
            <div className="cover-left">
              {multi ? (
                pick
              ) : (
                <button
                  type="button"
                  title={e.pinned ? tr('取消置顶') : tr('置顶')}
                  className={'float-icon ' + (e.pinned ? 'pinned' : '')}
                  onClick={pin}
                >
                  <Pin size={15} fill={e.pinned ? 'currentColor' : 'none'} />
                </button>
              )}
            </div>
            {!multi && (
              <>
                <div className="cover-ops">
                  <button
                    type="button"
                    title={tr('复制配置')}
                    className="float-icon"
                    onClick={() => a.show('editor', { copy: e })}
                  >
                    <Copy size={15} />
                  </button>
                  <button
                    type="button"
                    className="float-icon"
                    title={tr('编辑容器')}
                    onClick={() => a.show('editor', { e })}
                  >
                    <Settings2 size={16} />
                  </button>
                </div>
                {stateLabel}
                {power}
              </>
            )}
          </>
        )}
      </div>
      {kind === 'line' && multi && pick}
      <div className="card-info" onClick={enter} title={e.notes || title}>
        <div className="card-label">
          <ContainerName name={title} />
          {kind === 'line' && e.pinned && <Pin size={12} />}
        </div>
        <div className="card-meta" title={flagTextOnly(issueLabel(r?.proxyIssue) || text)}>
          <Globe2 size={13} />
          <span className="cut">
            <FlagText text={text} />
          </span>
          {kind === 'tile' && (
            <>
              <b>·</b>
              <span>{desc}</span>
            </>
          )}
        </div>
      </div>
      {kind === 'line' && (
        <>
          <div className="muted row">
            <Monitor size={14} />
            {platform(e)}
          </div>
          {stateLabel}
          {power}
        </>
      )}
      <Icon
        icon={Ellipsis}
        size={19}
        title={tr('更多操作 · {0}', title)}
        className="tile-more"
        onClick={menu}
      />
    </article>
  );
}
export function Overview() {
  const a = useApp(),
    [query, q] = useState(''),
    [filter, setFilter] = useState('all'),
    [kind, view] = useState(localStorage.getItem('view') || 'tile'),
    [multi, mode] = useState(false),
    [selected, set] = useState<string[]>([]),
    [menu, m] = useState<any>(null);
  const envs = a.envs
    .filter(
      (e: any) =>
        (filter === 'all' || (filter === 'pinned' ? e.pinned : !!a.live[e.id])) &&
        [e.name, e.notes, e.fingerprint?.timezone, networkSummary(a, e)]
          .join(' ')
          .toLowerCase()
          .includes(query.toLowerCase().trim()),
    )
    .sort((x: any, y: any) => Number(!!y.pinned) - Number(!!x.pinned));
  const pick = (id: string) => {
    mode(true);
    set(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
  };
  const reset = () => {
    mode(false);
    set([]);
  };
  useEffect(() => {
    set((x) => x.filter((id) => a.envs.some((e: any) => e.id === id)));
  }, [a.envs]);
  const targets = a.envs.filter((e: any) => selected.includes(e.id));
  const [launching, setLaunching] = useState(false);
  const startBatch = async () => {
    setLaunching(true);
    const failed = [];
    let count = 0;
    for (const target of targets) {
      if (a.live[target.id]) continue;
      if (await a.start(target, true)) count++;
      else failed.push(target.name);
    }
    setLaunching(false);
    reset();
    if (failed.length)
      a.toast(tr('未能开启 {0}。请检查网络与节点。', failed.join(listSeparator())), true);
    else a.toast(tr('已在后台开启 {0} 个容器', count));
  };
  const onMenu = (e: any, pos: any) => m({ e, pos });
  useEffect(() => {
    const esc = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape' && !a.modal) {
        if (menu) m(null);
        else if (multi) reset();
        else q('');
      }
    };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [menu, multi, a.modal]);
  return (
    <div className="page overview">
      <Header title={tr('空间总览')}>
        <Button icon={FileInput} onClick={a.importSpaces}>
          {tr('导入')}
        </Button>
        <Button className="primary" icon={Plus} onClick={() => a.show('editor')} data-action="create">
          {tr('新建容器')}
        </Button>
      </Header>
      <div className="toolbar">
        <div className="filters">
          {[
            ['all', tr('全部')],
            ['running', tr('运行中')],
            ['pinned', tr('已置顶')],
          ].map(([k, v]) => (
            <button
              key={k}
              className={filter === k ? 'active' : ''}
              onClick={() => {
                setFilter(k);
                reset();
              }}
            >
              {v}
            </button>
          ))}
        </div>
        <div className="fill" />
        <SearchBox value={query} set={q} hint={tr('搜索容器')} id="search" />
        <Icon
          title={multi ? tr('取消选择') : tr('批量选择')}
          active={multi}
          icon={SquareCheck}
          size={17}
          onClick={() => (multi ? reset() : mode(true))}
        />
        <Tabs
          small
          value={kind}
          set={(v: string) => {
            view(v);
            localStorage.setItem('view', v);
          }}
          items={[
            ['tile', tr('网格'), LayoutGrid],
            ['line', tr('列表'), List],
          ]}
        />
      </div>
      {multi && (
        <div className="multi row">
          <input
            type="checkbox"
            checked={!!envs.length && envs.every((e: any) => selected.includes(e.id))}
            onChange={(ev) => set(ev.target.checked ? envs.map((e: any) => e.id) : [])}
          />
          <span className="fill">{tr('已选 {0} 个容器', targets.length)}</span>
          <Button
            icon={Play}
            title={tr('在后台开启所选容器')}
            onClick={startBatch}
            busy={launching}
            disabled={!targets.some((e: any) => !a.live[e.id])}
          >
            {tr('开启')}
          </Button>
          <Button
            disabled={launching || !targets.length}
            data-action="moveBatch"
            onClick={() => a.show('move', { ids: selected, onDone: reset })}
            icon={ArrowRightLeft}
          >
            {tr('移动')}
          </Button>
          <Button
            disabled={launching || !targets.length}
            onClick={() => a.show('export', { ids: selected })}
            icon={FileDown}
          >
            {tr('导出')}
          </Button>
          <Button
            icon={Power}
            title={tr('关闭所选容器并保留数据')}
            disabled={launching || !targets.some((e: any) => a.live[e.id])}
            onClick={() =>
              a.guard(async () => {
                for (const e of targets) if (a.live[e.id]) await a.stop(e);
                reset();
              })
            }
          >
            {tr('关闭')}
          </Button>
          <Button
            disabled={launching || !targets.length}
            className="red"
            icon={Trash2}
            onClick={() => a.remove(targets, reset)}
          >
            {tr('删除')}
          </Button>
          <Button onClick={reset}>{tr('完成')}</Button>
        </div>
      )}
      <div className="page-scroll">
        {!envs.length && (query || filter !== 'all') ? (
          <Empty
            icon={query ? SearchX : filter === 'running' ? Power : Pin}
            title={
              query
                ? tr('没有匹配的容器')
                : filter === 'running'
                  ? tr('没有运行中的容器')
                  : tr('还没有置顶容器')
            }
          >
            <Button
              onClick={() => {
                q('');
                setFilter('all');
              }}
            >
              {tr('查看全部')}
            </Button>
          </Empty>
        ) : (
          <div className={kind === 'line' ? 'space-list' : 'grid'}>
            {envs.map((e: any) => (
              <ContainerTile
                e={e}
                key={e.id}
                kind={kind}
                multi={multi}
                chosen={selected.includes(e.id)}
                onMenu={onMenu}
                onPick={pick}
              />
            ))}
            {!multi && !query && filter === 'all' && (
              <button className="add-space" onClick={() => a.show('editor')} title={tr('新建容器')}>
                <Plus size={kind === 'line' ? 17 : 30} strokeWidth={1.5} />
                <span>{tr('新建容器')}</span>
              </button>
            )}
          </div>
        )}
      </div>
      {menu && <CardMenu {...menu} close={() => m(null)} />}
    </div>
  );
}

export function Transfer({ data: d }: any) {
  const a = useApp(),
    imp = !!d.preview,
    pre = d.preview;
  const [include, inc] = useState(false),
    [busy, b] = useState(false),
    [items, set] = useState<any[]>(pre?.items.map((i: any) => ({ name: i.name, node: 'keep' })) || []);
  const close = () => {
    if (pre) api.envImportCancel(pre.token);
    a.close();
  };
  const save = async () => {
    b(true);
    try {
      if (imp) {
        const r = await api.envImportApply(
          pre.token,
          items.map((x) => ({
            name: x.name,
            proxy:
              x.node === 'keep' || x.node === 'none'
                ? { kind: x.node }
                : { kind: 'node', nodeId: x.node },
          })),
        );
        await a.refresh();
        a.toast(tr('已导入 {0} 个容器', r.imported.length));
        a.close();
      } else {
        const result = await api.envExport(d.ids, { includeProfile: include });
        if (result) {
          a.toast(tr('已导出 {0} 个容器', result.count));
          a.close();
        }
      }
    } catch (e) {
      a.fail(e);
      if (imp) a.close();
    } finally {
      b(false);
    }
  };
  return (
    <Dialog
      title={imp ? tr('导入容器') : tr('导出 {0} 个容器', d.ids.length)}
      width={imp ? 650 : 475}
      close={close}
      busy={busy}
      footer={
        <>
          {busy && <span className="fill muted">{a.progress}%</span>}
          <Button disabled={busy} onClick={close}>
            {tr('取消')}
          </Button>
          <Button busy={busy} className="primary" onClick={save}>
            {imp ? tr('确认导入') : tr('选择位置')}
          </Button>
        </>
      }
    >
      {imp ? (
        <>
          <p className="muted">
            {tr(
              '{0} · {1} 个容器。浏览器数据按原内核保留，原版 Chrome 登录状态请用兼容模式验证。',
              pre.fileName,
              items.length,
            )}
          </p>
          <div className="import-items">
            {pre.items.map((item: any, i: number) => (
              <div key={i}>
                <small>
                  {item.hasProfile ? tr('含用户数据') : tr('仅配置')} ·{' '}
                  <FlagText text={item.proxyLabel || ''} />
                </small>
                <div className="row">
                  <input
                    value={items[i].name}
                    onChange={(ev) =>
                      set(items.map((v, k) => (k === i ? { ...v, name: ev.target.value } : v)))
                    }
                  />
                  <select
                    value={items[i].node}
                    onChange={(ev) =>
                      set(items.map((v, k) => (k === i ? { ...v, node: ev.target.value } : v)))
                    }
                  >
                    <option value="keep">{tr('保持原配置')}</option>
                    <option value="none">{tr('使用系统网络')}</option>
                    {a.nodes.map((n: any) => (
                      <option key={n.id} value={n.id}>
                        {flagTextOnly(a.sourceNames.get(n.sourceId) || '')} · {flagTextOnly(n.name)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            ))}
          </div>
        </>
      ) : (
        <>
          <label className="row">
            <input type="checkbox" checked={include} onChange={(ev) => inc(ev.target.checked)} />
            {tr('包含网站登录状态、书签及浏览器数据')}
          </label>
          <p className="note">
            {tr(
              '导出浏览器数据前请停止选中的容器。环境包可能包含订阅地址和账号凭据，请妥善保存。已解压扩展的源文件需另行保留，导入后重新加载。',
            )}
          </p>
        </>
      )}
    </Dialog>
  );
}
