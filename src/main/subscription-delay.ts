import { tr } from '../shared/i18n';
import { app } from 'electron';
import { existsSync } from 'node:fs';
import { send, trustedHandle } from './trust';
import { measureNodes, getMihomoPath } from './mihomo-manager';
import { listNodes, listSources, saveNodes } from './store';
import type { MeasurementResult, ProxyNode } from '../types';
import {
  measurementLink,
  MeasurementError,
  recordProbe,
  type ProbeValue,
} from './proxy-guard/measurement';

let job: AbortController | undefined;
async function measure(ids: string[]): Promise<MeasurementResult> {
  if (job) throw Error(tr('已有测速任务在运行'));
  if (!existsSync(getMihomoPath())) throw Error(tr('请先安装 Mihomo 内核'));
  if (!Array.isArray(ids)) throw Error(tr('请选择节点'));
  const requested = new Set(ids);
  const nodes = listNodes().filter((n) => requested.has(n.id));
  if (!nodes.length) throw Error(tr('请先选择可用的节点'));
  const grouped = new Map<string, ProxyNode[]>();
  for (const n of nodes) {
    const group = grouped.get(n.sourceId) ?? [];
    group.push(n);
    grouped.set(n.sourceId, group);
  }
  const sources = new Map(listSources().map((s) => [s.id, s.name]));
  const { signal } = (job = new AbortController());
  const failed: string[] = [];
  let done = 0,
    reachable = 0,
    skipped = 0;
  try {
    const link = await measurementLink();
    const device = link.device;
    const checkLink = () => measurementLink(link);
    const report = () => send('proxyProgress', { done, total: nodes.length, device });
    const pending = new Map<string, Map<string, ProbeValue>>();
    report();
    for (const [sourceId, group] of grouped) {
      if (signal.aborted) break;
      const results = new Map<string, ProbeValue>();
      try {
        await measureNodes(group, device, signal, checkLink, (delays) => {
          for (const [id, value] of delays) results.set(id, value);
          done += delays.size;
          report();
        });
        if (!signal.aborted) pending.set(sourceId, results);
      } catch (error) {
        if (signal.aborted) break;
        if (error instanceof MeasurementError) throw error;
        failed.push(sources.get(sourceId) || tr('未知订阅'));
        done += group.length - results.size;
        report();
      }
    }
    // Stage all sources until a final link check. Cancelling or switching
    // networks never leaves an old/new mix from a partial sweep.
    if (!signal.aborted) await checkLink();
    if (!signal.aborted) {
      const now = Date.now();
      for (const [sourceId, results] of pending) {
        const original = new Map(grouped.get(sourceId).map((n) => [n.id, n.rawYaml]));
        let changes = 0;
        const current = listNodes(sourceId).map((node) => {
          const value = results.get(node.id);
          // Do not revive a deleted node or overwrite a concurrent edit.
          if (value === undefined || original.get(node.id) !== node.rawYaml) return node;
          changes++;
          if (typeof value === 'string') skipped++;
          else if (value >= 0) reachable++;
          return recordProbe(node, value, device, now);
        });
        if (changes) saveNodes(sourceId, current);
      }
    }
    return { done, total: nodes.length, failed, cancelled: signal.aborted, device, skipped, reachable };
  } finally {
    job = undefined;
  }
}

export function registerMeasurements() {
  app.on('before-quit', () => job?.abort());
  trustedHandle('proxy:measure', (_e, ids: string[]) => measure(ids));
  trustedHandle('proxy:cancelMeasure', () => {
    job?.abort();
  });
}
