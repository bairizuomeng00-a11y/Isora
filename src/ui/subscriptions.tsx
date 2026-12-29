import { cityLabel } from '../shared/regions';
import { tr } from '../shared/i18n';
import { FlagText, NodeCity, flagTextOnly } from './region-flag';
import { AreaMenu } from './region-picker';
import { useLocationLibrary, saveCityPreference } from './region-service';
import { useEffect, useRef, useState } from 'react';
import {
  Activity,
  Check,
  Eye,
  EyeOff,
  FileInput,
  FileUp,
  Link2,
  Network,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import { api, useApp, Button, Icon, Field, Dialog, Empty, Header, time, error } from './common';
import {
  NodeDelay,
  probeHint,
  NodeToolbar,
  SourceSelect,
  useNodeList,
  useSubscriptionFiles,
  type ImportDone,
} from './node-picker';
import type { ProxySource, SubscriptionPreview, SubscriptionResult, EnvRuntime } from '../types';

type EditorData = { s?: ProxySource; done?: ImportDone; plan?: SubscriptionPreview };
export function SourceEditor({ data, close }: { data: EditorData; close: () => void }) {
  const a = useApp(),
    source = data.s;
  const [value, setValue] = useState(source?.url || '');
  const [name, rename] = useState(source?.name || '');
  const [busy, setBusy] = useState(false),
    [show, reveal] = useState(false);
  const [plan, setPlan] = useState(data.plan);
  const [selected, select] = useState(
    () => new Set(plan?.entries.filter((item) => !item.skip).map((item) => item.index)),
  );
  const [report, setReport] = useState<SubscriptionResult>();
  const multiline = !source && /[\n\r]/.test(value.trim());
  const valid = plan?.entries.filter((item) => !item.skip) || [];
  useEffect(
    () => () => {
      if (plan) void api.proxyDiscard(plan.token);
    },
    [plan],
  );
  const apply = async (preview: SubscriptionPreview, ids: number[]) => {
    const result = await window.api.proxyImportSelection(preview.token, ids);
    await a.refresh();
    if (result.sources.length) data.done?.(result.sources);
    if (result.failed.length) {
      if (!plan && !result.sources.length) throw Error(result.failed[0].reason);
      setReport(result);
      return;
    }
    const count = result.sources.reduce((sum, s) => sum + s.nodeCount, 0);
    a.toast(tr('已导入 {0} 个订阅 · {1} 个节点', result.sources.length, count));
    close();
  };
  const submit = async () => {
    if (busy) return;
    setBusy(true);
    try {
      if (source) {
        const updated = await api.proxyUpdateSource(source.id, {
          name: name.trim() || source.name,
          ...(source.type === 'subscription' ? { url: value.trim() } : {}),
        });
        await a.refresh();
        a.toast(tr('已保存订阅 · {0} 个节点', updated.nodeCount));
        close();
      } else if (plan) {
        await apply(plan, [...selected]);
      } else {
        const preview = await window.api.proxyPreview(value, name);
        if (!preview) return;
        if (preview.entries.length === 1 && !preview.entries[0].skip) await apply(preview, [0]);
        else {
          setPlan(preview);
          select(new Set(preview.entries.filter((item) => !item.skip).map((item) => item.index)));
        }
      }
    } catch (e) {
      a.fail(e);
    } finally {
      setBusy(false);
    }
  };
  if (report)
    return (
      <Dialog
        title={tr('订阅导入结果')}
        close={close}
        width={510}
        sub={tr('已导入 {0} 个订阅 · {1} 个失败', report.sources.length, report.failed.length)}
        footer={
          <Button className="primary" data-action="dismissImport" onClick={close}>
            {tr('完成')}
          </Button>
        }
      >
        <div className="subscription-entries">
          {report.failed.map(({ name, reason }, i) => (
            <div key={i} className="row">
              <strong className="fill cut">{name}</strong>
              <small className="red">{reason}</small>
            </div>
          ))}
        </div>
      </Dialog>
    );
  if (plan)
    return (
      <Dialog
        title={tr('确认导入订阅')}
        width={548}
        close={close}
        busy={busy}
        sub={tr('只获取勾选的来源。链接中的路径和凭据已隐藏。')}
        footer={
          <>
            <small className="fill">
              {selected.size}
              {tr(' 个已选')}
              {plan.entries.length > valid.length
                ? tr(' · {0} 个跳过', plan.entries.length - valid.length)
                : ''}
            </small>
            {data.plan ? (
              <Button onClick={close} disabled={busy}>
                {tr('取消')}
              </Button>
            ) : (
              <Button onClick={() => setPlan(undefined)} disabled={busy}>
                {tr('返回修改')}
              </Button>
            )}
            <Button
              data-action="importSelected"
              busy={busy}
              disabled={!selected.size}
              className="primary"
              onClick={submit}
            >
              {busy ? tr('正在导入') : tr('导入所选')}
            </Button>
          </>
        }
      >
        <div className="subscription-entries">
          <label className="row select-all">
            <input
              type="checkbox"
              ref={(input) => {
                if (input) input.indeterminate = selected.size > 0 && selected.size < valid.length;
              }}
              disabled={busy || !valid.length}
              checked={valid.length > 0 && selected.size === valid.length}
              onChange={(e) => select(new Set(e.target.checked ? valid.map((i) => i.index) : []))}
            />
            {tr('全选可用订阅')}
          </label>
          {plan.entries.map((item) => (
            <label className={'row import-entry ' + (item.skip ? 'skipped' : '')} key={item.index}>
              <input
                type="checkbox"
                disabled={busy || !!item.skip}
                checked={selected.has(item.index)}
                onChange={(e) => {
                  const next = new Set(selected);
                  if (e.target.checked) next.add(item.index);
                  else next.delete(item.index);
                  select(next);
                }}
              />
              <span className="fill cut">
                <strong className="cut">
                  <FlagText text={item.name} />
                </strong>
                <small className="cut">
                  {[item.origin !== item.name && item.origin, item.from].filter(Boolean).join(' · ')}
                </small>
              </span>
              {item.skip ? (
                <small>{item.skip}</small>
              ) : (
                selected.has(item.index) && <Check size={15} className="good" />
              )}
            </label>
          ))}
        </div>
      </Dialog>
    );
  return (
    <Dialog
      title={source ? tr('编辑订阅源') : tr('添加订阅')}
      width={510}
      busy={busy}
      close={close}
      footer={
        <>
          <Button onClick={close} disabled={busy}>
            {tr('取消')}
          </Button>
          <Button
            data-action="confirmSub"
            disabled={source?.type !== 'file' && !value.trim()}
            busy={busy}
            className="primary"
            onClick={submit}
          >
            {source ? tr('保存') : multiline ? tr('检查链接') : tr('获取节点')}
          </Button>
        </>
      }
    >
      <div className="edit-form">
        {source?.type === 'file' ? (
          <p className="note break">{value || tr('由容器包导入')}</p>
        ) : (
          <div className="field">
            <div className="row">
              <label htmlFor="sub-links" className="label fill">
                {tr('Clash / Mihomo 订阅链接')}
              </label>
              <Icon
                title={show ? tr('隐藏链接') : tr('显示链接')}
                icon={show ? EyeOff : Eye}
                onClick={() => reveal(!show)}
              />
            </div>
            <textarea
              id="sub-links"
              className={show ? '' : 'masked-links'}
              autoFocus
              value={value}
              rows={source ? 2 : 4}
              autoComplete="off"
              spellCheck={false}
              placeholder={source ? 'https://…' : tr('每行一个链接，也可在链接前加名称和空格')}
              onChange={(e) => setValue(e.target.value)}
              onKeyDown={(e) => {
                if (
                  e.key === 'Enter' &&
                  (e.metaKey || source) &&
                  value.trim() &&
                  !e.nativeEvent.isComposing
                ) {
                  e.preventDefault();
                  submit();
                }
              }}
            />
          </div>
        )}
        <Field label={tr('名称')}>
          <input
            value={name}
            disabled={multiline}
            maxLength={100}
            onChange={(e) => rename(e.target.value)}
            placeholder={multiline ? tr('批量导入使用每行的名称或域名') : tr('选填，默认使用域名')}
          />
        </Field>
        <p className="note">
          {tr(
            '订阅需要返回含 proxies 节点列表的 YAML。链接和节点凭据保存在本机，分享容器包前请检查内容。',
          )}
        </p>
      </div>
    </Dialog>
  );
}
export function Proxy() {
  const a = useApp();
  const library = useLocationLibrary(a.nodes);
  const view = useNodeList('', library.hints);
  const [choice, choose] = useState<{ id: string; anchor: HTMLElement } | null>(null);
  const current = choice ? library.hints[choice.id] : undefined;
  const { list, labels, scope, pick } = view;
  const { add, upload, reading } = useSubscriptionFiles(() => pick(''));
  const [refreshing, refresh] = useState(false);
  const [problems, setProblems] = useState<{ name: string; reason: string }[]>([]);
  const scroll = useRef<HTMLDivElement>(null);
  const sources: ProxySource[] = a.sources;
  const s = sources.find((item) => item.id === scope) || (sources.length === 1 ? sources[0] : undefined);
  const runtimes = Object.values(a.live as Record<string, EnvRuntime>).filter(
    (r) => r.running && r.proxySourceId,
  );
  const used = new Set(runtimes.map((r) => r.proxyNodeId));
  const sourceCount = new Set(runtimes.map((r) => r.proxySourceId).filter((id) => labels.has(id))).size;
  const nUsing = s ? runtimes.filter((r) => r.proxySourceId === s.id).length : sourceCount;
  const canRefresh = (s ? [s] : sources).filter((item) => !!item.url);
  const update = async () => {
    refresh(true);
    setProblems([]);
    try {
      let count = 0;
      const failed: { name: string; reason: string }[] = [];
      for (let index = 0; index < canRefresh.length; index += 4) {
        const part = canRefresh.slice(index, index + 4);
        const results = await Promise.allSettled(part.map((p) => window.api.proxyRefreshSource(p.id)));
        results.forEach((r, i) => {
          if (r.status === 'fulfilled') count += r.value.nodeCount;
          else failed.push({ name: labels.get(part[i].id), reason: error(r.reason) });
        });
      }
      await a.refresh();
      setProblems(failed);
      if (!failed.length) a.toast(tr('已更新 {0} 个订阅 · {1} 个节点', canRefresh.length, count));
    } catch (e) {
      a.fail(e);
    } finally {
      refresh(false);
    }
  };
  const remove = () =>
    a.confirm(
      tr('移除「{0}」？', s.name),
      tr('此订阅源下的节点会被移除，使用这些节点的容器需重新选择代理。'),
      async () => {
        await api.proxyDeleteSource(s.id);
        pick('');
        setProblems([]);
        await a.refresh();
      },
      tr('移除'),
      true,
    );
  useEffect(() => {
    if (scroll.current) scroll.current.scrollTop = 0;
  }, [scope, view.filter, view.order]);
  return (
    <div className="page proxy-page">
      <Header title={tr('代理与订阅')}>
        <Button
          data-action="core"
          className={'core-button ' + (a.hasUpdate ? 'tinted' : '')}
          title={[tr('Mihomo 内核与订阅设置'), a.core?.version, a.hasUpdate && tr('可更新')]
            .filter(Boolean)
            .join(' · ')}
          onClick={() => a.show('core')}
        >
          <i className={'dot ' + (a.hasUpdate || !a.core?.version ? 'warn' : 'green')} />
          Mihomo
          <span className="core-version">
            {' '}
            {a.hasUpdate ? tr('可更新') : a.core?.version || tr('未安装')}
          </span>
        </Button>
        <Button icon={FileUp} busy={reading} onClick={upload} data-action="importFile">
          {tr('导入文件')}
        </Button>
        <Button icon={Plus} className="primary" onClick={add} data-action="addSub">
          {tr('添加订阅')}
        </Button>
      </Header>
      {!sources.length ? (
        <Empty
          icon={Network}
          title={tr('从订阅添加代理节点')}
          sub={tr(
            '粘贴多条订阅链接，或导入 TXT 链接列表、Clash YAML 文件。不同容器可以同时使用不同订阅。',
          )}
        >
          <div className="row">
            <Button icon={FileInput} onClick={upload} busy={reading}>
              {tr('导入文件')}
            </Button>
            <Button icon={Link2} onClick={add}>
              {tr('粘贴链接')}
            </Button>
          </div>
        </Empty>
      ) : (
        <div className="panel-stack">
          <div className="sourcebar">
            <div className="row">
              <SourceSelect view={view} />
              {s && (
                <>
                  <Icon
                    icon={Pencil}
                    title={tr('编辑订阅源')}
                    disabled={refreshing}
                    onClick={() => a.show('source', { s })}
                  />
                  <Icon icon={Trash2} title={tr('移除订阅源')} disabled={refreshing} onClick={remove} />
                </>
              )}
            </div>
            <span className="source-description">
              {s ? (
                <>
                  <span>{s.type === 'file' ? tr('本地文件') : tr('远程订阅')}</span>
                  <span>{tr('{0} 更新', time(s.lastUpdated))}</span>
                </>
              ) : (
                tr('{0} 个订阅', sources.length)
              )}
            </span>
            <div className="fill" />
            <span
              className="row source-usage"
              title={s ? tr('正在使用该来源的容器数量') : tr('当前被运行中容器使用的订阅数量')}
            >
              <i className={'dot ' + (nUsing ? 'green' : '')} />
              {s ? tr('{0} 个容器使用中', nUsing) : tr('{0} 个订阅使用中', nUsing)}
            </span>
            <Button
              icon={RefreshCw}
              busy={refreshing}
              disabled={!!a.measuring || !canRefresh.length}
              data-action="refreshSource"
              onClick={update}
            >
              {s ? tr('刷新') : tr('全部刷新')}
            </Button>
          </div>
          {problems.length > 0 && (
            <div className="row import-warning">
              <div className="fill">
                <strong>{tr('{0} 个来源刷新失败，已保留原节点', problems.length)}</strong>
                {problems.map((p, i) => (
                  <p key={i}>
                    {p.name} · {p.reason}
                  </p>
                ))}
              </div>
              <Button onClick={() => setProblems([])}>{tr('知道了')}</Button>
            </div>
          )}
          <NodeToolbar view={view} disabled={refreshing} />
          <div className="table-area" ref={scroll}>
            <table className="node-table">
              <thead>
                <tr>
                  <th>{tr('节点名称')}</th>
                  <th title={tr('根据节点名称和离线入口 IP 推荐，点击城市可更改')}>{tr('推荐城市')}</th>
                  <th>{tr('订阅来源')}</th>
                  <th>{tr('类型')}</th>
                  <th>{tr('地址')}</th>
                  <th>
                    {tr('延迟')}
                    {view.order === 'delay' ? ' ↑' : ''}
                  </th>
                  <th>{tr('操作')}</th>
                </tr>
              </thead>
              <tbody>
                {list.map((n) => (
                  <tr key={n.id} data-node={n.id}>
                    <td className="cut" title={flagTextOnly(n.name)}>
                      {used.has(n.id) && <i className="dot green" title={tr('容器正在使用')} />}
                      <FlagText text={n.name} />
                    </td>
                    <td className="node-city-cell">
                      <button
                        type="button"
                        className="node-city-button"
                        disabled={library.loading}
                        title={tr('指定这个节点的推荐城市，不会修改现有容器')}
                        aria-haspopup="dialog"
                        aria-label={tr(
                          '调整推荐城市 · {0}',
                          cityLabel(library.hints[n.id]?.places[0]) || tr('选择地点'),
                        )}
                        onClick={(ev) => choose({ id: n.id, anchor: ev.currentTarget })}
                      >
                        {library.hints[n.id]?.places.length ? (
                          <NodeCity hint={library.hints[n.id]} />
                        ) : (
                          <span className="muted">
                            {library.loading ? tr('识别中…') : tr('选择地点')}
                          </span>
                        )}
                      </button>
                    </td>
                    <td className="cut muted">
                      <button
                        className="node-link cut"
                        title={tr('查看订阅 · {0}', flagTextOnly(labels.get(n.sourceId) || ''))}
                        onClick={() => pick(n.sourceId)}
                      >
                        <FlagText text={labels.get(n.sourceId) || ''} />
                      </button>
                    </td>
                    <td className="cut muted">{n.type.toUpperCase()}</td>
                    <td className="cut muted" title={n.server + ':' + n.port}>
                      <span className="small-protocol">{n.type.toUpperCase()}</span>
                      {n.server}:{n.port}
                    </td>
                    <td>
                      <NodeDelay node={n} />
                    </td>
                    <td>
                      <div className="row">
                        <Icon
                          icon={Activity}
                          data-action="measureOne"
                          aria-label={tr('测速')}
                          title={tr('测速 · {0}', probeHint())}
                          disabled={!!a.measuring || refreshing}
                          onClick={() => a.measure([n])}
                        />
                        <Icon
                          icon={Pencil}
                          title={tr('编辑节点')}
                          disabled={refreshing}
                          onClick={() => a.show('node', { n })}
                        />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {choice && (
              <AreaMenu
                kind="region"
                library={library}
                candidates={current?.places}
                initial={current && current.places.length > 1 ? 'candidates' : 'all'}
                anchor={choice.anchor}
                close={() => choose(null)}
                value={current?.places[0]?.id || ''}
                resetText={current?.source === 'custom' ? tr('恢复自动推荐') : undefined}
                onSelect={(item) => {
                  const ok = saveCityPreference(choice.id, item.id, a.nodes);
                  if (ok)
                    a.toast(
                      item.reset
                        ? tr('已恢复自动推荐')
                        : tr('推荐城市已设为{0}，已有容器不受影响', cityLabel(item.place)),
                    );
                  else a.toast(tr('无法保存城市，请稍后重试'), true);
                }}
              />
            )}
            {!list.length && (
              <Empty title={tr('没有匹配的节点')} icon={Search}>
                {view.filter.query && <Button onClick={view.clear}>{tr('清空筛选')}</Button>}
              </Empty>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
