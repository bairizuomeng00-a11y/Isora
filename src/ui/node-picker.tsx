import compatibility from '../shared/compatibility.json';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Activity, Network, Pin, Search, Square, X } from 'lucide-react';
import { api, Button, Icon, Select, useApp } from './common';
import {
  nodeDelayState,
  matchNodes,
  type NodeField,
  type NodeFilter,
  type NodeOrder,
} from '../shared/subscriptions';
import type { ProxyNode, ProxySource, SubscriptionPreview } from '../types';

import { flagTextOnly } from './region-flag';
import { placeKeywords, type Library } from '../shared/regions';

export const probeHint = '自动选择物理网卡连接被测节点，节点服务商可见本机公网 IP';

const filterKey = compatibility.nodeFilter;
function readFilter(): NodeFilter {
  try {
    const saved = JSON.parse(localStorage.getItem(filterKey) || 'null');
    if (typeof saved?.query === 'string')
      return {
        query: saved.query,
        field: saved.field === 'any' || saved.field === 'city' ? saved.field : 'name',
      };
  } catch {
    /* An invalid saved search should never hide the library. */
  }
  return { query: '', field: 'name' };
}

export function useNodeList(initialSource = '', hints?: Library) {
  const a = useApp();
  const [source, pick] = useState<string>(initialSource);
  const [filter, change] = useState<NodeFilter>(readFilter);
  const [pinned, remember] = useState(!!filter.query);
  const [order, sort] = useState<NodeOrder>('delay');
  const labels: Map<string, string> = a.sourceNames;
  const scope = labels.has(source) ? source : '';
  const list = useMemo(
    () => matchNodes(a.nodes, scope, filter, order, (id) => placeKeywords(hints?.[id])),
    [a.nodes, scope, filter, order, hints],
  );
  const total = scope ? a.nodes.filter((n: ProxyNode) => n.sourceId === scope).length : a.nodes.length;
  const clear = () => {
    change({ ...filter, query: '' });
    remember(false);
    localStorage.removeItem(filterKey);
  };
  const edit = (next: NodeFilter) => {
    change(next);
    if (pinned) {
      if (next.query.trim()) localStorage.setItem(filterKey, JSON.stringify(next));
      else {
        remember(false);
        localStorage.removeItem(filterKey);
      }
    }
  };
  const pin = () => {
    if (pinned) localStorage.removeItem(filterKey);
    else localStorage.setItem(filterKey, JSON.stringify(filter));
    remember(!pinned);
    a.toast(pinned ? '已取消固定筛选' : '已固定筛选，选择容器节点时也会应用');
  };
  return { labels, list, total, scope, pick, filter, edit, pin, pinned, clear, order, sort };
}

type NodeList = ReturnType<typeof useNodeList>;
export function SourceSelect({ view }: { view: NodeList }) {
  return (
    <Select
      aria-label="订阅源"
      data-action="source"
      value={view.scope}
      set={view.pick}
      items={[['', '全部订阅'], ...Array.from(view.labels, ([key, value]) => [key, flagTextOnly(value)])]}
    />
  );
}

export function NodeToolbar({
  view,
  disabled = false,
  compact = false,
}: {
  view: NodeList;
  disabled?: boolean;
  compact?: boolean;
}) {
  const a = useApp();
  const { filter, edit, pinned, pin, clear, order, sort, list, total } = view;
  const query = filter.query,
    hasQuery = !!query.trim(),
    progress = a.measuring;
  return (
    <div className="row node-toolbar">
      <div className="searchbox node-search">
        <Select
          value={filter.field}
          aria-label="筛选字段"
          items={[
            ['name', '名称'],
            ['city', '推荐城市'],
            ['any', '所有字段'],
          ]}
          set={(field: NodeField) => edit({ ...filter, field })}
        />
        <Search size={14} />
        <input
          aria-label="节点关键词"
          value={query}
          maxLength={240}
          title="多个关键词用逗号隔开，匹配其中任意一个"
          placeholder={
            filter.field === 'name'
              ? '输入关键词，如美国'
              : filter.field === 'city'
                ? '搜索城市、地区或时区'
                : '搜索名称、城市、协议或地址'
          }
          onChange={(e) => edit({ ...filter, query: e.target.value })}
          onKeyDown={(e) => {
            if (e.key === 'Escape' && query && !e.nativeEvent.isComposing) {
              e.stopPropagation();
              clear();
            }
          }}
        />
        {query && <Icon icon={X} size={13} title="清空筛选" onClick={clear} />}
        <Icon
          icon={Pin}
          size={14}
          disabled={!hasQuery}
          active={pinned}
          title={pinned ? '取消固定筛选' : '固定筛选，下次自动应用'}
          aria-pressed={pinned}
          data-action="pinFilter"
          onClick={pin}
        />
      </div>
      <span className="filter-count" aria-live="polite">
        {hasQuery ? list.length + ' / ' + total : total}
        {!compact && ' 个节点'}
      </span>
      <div className="fill" />
      {!compact && (
        <span className="node-measure-link" title={probeHint}>
          <Network size={14} />
          {progress?.device ? '物理网卡 · ' + progress.device : '物理网卡'}
        </span>
      )}
      <Select
        aria-label="节点排序"
        data-action="order"
        value={order}
        set={sort}
        items={[
          ['delay', '延迟优先'],
          ['name', '按名称'],
          ['default', '原始排序'],
        ]}
      />
      {progress ? (
        <Button
          icon={Square}
          title="停止测速"
          data-action="cancelMeasure"
          onClick={() => a.guard(() => api.proxyCancelMeasure())}
        >
          {progress.done} / {progress.total}
        </Button>
      ) : (
        <Button
          icon={Activity}
          disabled={disabled || !list.length}
          data-action="measure"
          title={probeHint}
          onClick={() => a.measure(list)}
        >
          {compact ? '测速' : hasQuery ? '筛选测速' : '全部测速'}
        </Button>
      )}
    </div>
  );
}
export function NodeDelay({ node }: { node: ProxyNode }) {
  const a = useApp();
  const state = nodeDelayState(node);
  const pending = a.measuring?.ids.has(node.id);
  const device = pending ? a.measuring?.device : state.device;
  const when =
    !pending && device && node.delayCheckedAt ? new Date(node.delayCheckedAt).toLocaleString('zh-CN') : '';
  const hint = [device && '物理网卡 ' + device, when, !pending && state.hint].filter(Boolean).join(' · ');
  return (
    <small
      data-interface={device}
      title={hint || undefined}
      className={'node-time ' + (pending ? 'muted' : state.style)}
    >
      {pending ? '测速中' : state.label}
    </small>
  );
}

// The job lives above both pickers so changing pages while testing cannot launch a second sweep.
export function useMeasurements(
  refresh: () => Promise<void>,
  toast: (s: string, err?: boolean) => void,
  fail: (e: unknown) => void,
) {
  type State = { ids: Set<string>; done: number; total: number; device?: string };
  const [measuring, set] = useState<State | null>(null);
  const running = useRef(false);
  useEffect(
    () =>
      api.listen((kind: string, event: Omit<State, 'ids'>) => {
        if (kind === 'proxyProgress') set((v) => (v ? { ...v, ...event } : v));
      }),
    [],
  );
  async function measure(list: ProxyNode[]) {
    if (!list.length || running.current) return;
    running.current = true;
    const ids = list.map((n) => n.id);
    set({ ids: new Set(ids), done: 0, total: ids.length });
    try {
      const result = await window.api.proxyMeasure(ids);
      await refresh();
      if (result.cancelled) toast('已停止测速，保留原结果');
      else if (result.failed.length)
        toast('部分订阅测速失败 · ' + result.failed.slice(0, 3).join('、') + '，请检查节点配置', true);
      else {
        const skipped = result.skipped ? ' · 跳过 ' + result.skipped : '';
        toast(
          '物理网卡 ' + result.device + ' · ' + result.reachable + ' / ' + result.total + ' 通过' + skipped,
          result.reachable === 0,
        );
      }
    } catch (e) {
      fail(e);
    } finally {
      running.current = false;
      set(null);
    }
  }
  return { measuring, measure };
}

export type ImportDone = (sources: ProxySource[]) => void;
export function useSubscriptionFiles(done: ImportDone) {
  const a = useApp();
  const [reading, set] = useState(false);
  const add = () => a.inlineSub(done);
  async function upload() {
    if (reading) return;
    set(true);
    try {
      const plan: SubscriptionPreview | null = await api.proxyPreview();
      if (!plan) return;
      const [entry] = plan.entries;
      if (plan.entries.length === 1 && entry.type === 'file' && !entry.skip) {
        const result = await window.api.proxyImportSelection(plan.token, [entry.index]);
        if (!result.sources.length) throw Error(result.failed[0]?.reason || '未找到节点');
        await a.refresh();
        done(result.sources);
        a.toast('已导入 ' + result.sources[0].nodeCount + ' 个节点');
      } else a.inlineSub(done, plan);
    } catch (e) {
      a.fail(e);
    } finally {
      set(false);
    }
  }
  return { add, upload, reading };
}
