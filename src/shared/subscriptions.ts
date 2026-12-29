import { tr, uiLocale } from './i18n';
import type { ProxyNode, ProxySource } from '../types';
import { physicalName } from './node-route';

export type NodeOrder = 'delay' | 'name' | 'default';
export type NodeField = 'name' | 'any' | 'city';
export type NodeFilter = { query: string; field: NodeField };

export function delayState(delay?: number) {
  if (!Number.isFinite(delay)) return { label: tr('未测速'), style: 'muted', rank: Number.MAX_VALUE };
  if (delay < 0) return { label: tr('未通过'), style: 'red', rank: Infinity };
  return { label: delay + ' ms', style: 'good', rank: delay };
}

const skippedReasons = () => ({
  chain: tr('节点指定了额外上游代理，无法单独通过物理网卡测速'),
  unsupported: tr('此节点不支持绑定物理网卡'),
  invalid: tr('节点配置无效，请刷新订阅或编辑节点'),
});

export function nodeDelayState(node: ProxyNode) {
  if (node.delaySkipped)
    return {
      ...delayState(),
      device: undefined,
      label: tr('已跳过'),
      hint: skippedReasons()[node.delaySkipped],
    };
  if (Number.isFinite(node.delay) && !physicalName(node.delayInterface))
    return {
      ...delayState(),
      device: undefined,
      label: tr('待重测'),
      hint: tr('旧记录未确认物理网卡，已排除在延迟排序之外。请重新测速'),
    };
  return {
    ...delayState(node.delay),
    hint: node.delay < 0 ? tr('连接失败、超时或未返回预期的 HTTP 204') : '',
    device: node.delayInterface,
  };
}

const normalized = (s: string) => s.normalize('NFKC').trim().toLowerCase();

export function matchNodes(
  nodes: readonly ProxyNode[],
  source: string,
  filter: NodeFilter,
  order: NodeOrder = 'delay',
  cityKeywords?: (id: string) => string,
) {
  const words = normalized(filter.query)
    .split(/[,、;\n]+/)
    .map((item) => item.trim())
    .filter(Boolean);
  const selected = nodes.filter((node) => {
    if (source && node.sourceId !== source) return false;
    if (!words.length) return true;
    const name = normalized(node.name);
    const city = filter.field !== 'name' && cityKeywords ? normalized(cityKeywords(node.id)) : '';
    if (filter.field === 'city') return words.some((word) => city.includes(word));
    const extra =
      filter.field === 'any' ? normalized(node.type + ' ' + node.server + ':' + node.port) : '';
    return words.some((word) => name.includes(word) || extra.includes(word) || city.includes(word));
  });
  if (order === 'delay')
    selected.sort((a, b) => {
      const x = nodeDelayState(a).rank,
        y = nodeDelayState(b).rank;
      return x === y ? 0 : x - y;
    });
  if (order === 'name')
    selected.sort((a, b) => a.name.localeCompare(b.name, uiLocale(), { numeric: true }));
  return selected;
}

// Old libraries can contain identically named sources, including several subscriptions on one domain.
export function sourceLabels(sources: readonly ProxySource[]) {
  const labels = new Map<string, string>();
  const used = new Set<string>();
  for (const s of sources) {
    const base = s.name.trim() || tr('未命名订阅');
    let label = base,
      suffix = 1;
    while (used.has(label)) label = base + ' (' + ++suffix + ')';
    used.add(label);
    labels.set(s.id, label);
  }
  return labels;
}
