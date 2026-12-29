// 刷新订阅时按节点名称沿用旧 ID，避免环境引用的节点因 ID 变化而失效

import type { ProxyNode } from '../../types';

/** 同名节点按出现顺序一一沿用旧 ID，其余保留新 ID；返回新数组，不修改入参 */
export function preserveNodeIds(previous: readonly ProxyNode[], next: readonly ProxyNode[]): ProxyNode[] {
  const previousByName = new Map<string, ProxyNode[]>();
  for (const n of previous) {
    const entries = previousByName.get(n.name) ?? [];
    entries.push(n);
    previousByName.set(n.name, entries);
  }
  return next.map((n) => {
    const reused = previousByName.get(n.name)?.shift();
    if (!reused) return n;
    // A changed endpoint with the same name must be measured again.
    if (
      reused.rawYaml === n.rawYaml &&
      reused.server === n.server &&
      reused.port === n.port &&
      reused.type === n.type &&
      (Number.isFinite(reused.delay) || reused.delaySkipped)
    )
      return {
        ...n,
        id: reused.id,
        delay: reused.delay,
        delayInterface: reused.delayInterface,
        delayCheckedAt: reused.delayCheckedAt,
        delaySkipped: reused.delaySkipped,
      };
    return { ...n, id: reused.id };
  });
}
