import { githubProxy } from '../shared/github';
import { tr } from '../shared/i18n';
import { dialog } from 'electron';
import fs from 'node:fs/promises';
import path from 'node:path';
import { shellWindow, trustedHandle } from './trust';
import { fetchSubscription, parseYamlContent } from './subscription';
import {
  asSubscriptionUrl,
  inspectDocument,
  maxFileSize,
  maxImports,
  parseLinkLines,
  type Link,
} from './subscription-files';
import { saveSubscriptionBackup } from './mihomo-manager';
import { preserveNodeIds } from './proxy-guard/node-ids';
import * as store from './store';
import type { ProxySource, SubscriptionPreview, SubscriptionResult } from '../types';

type Candidate = Pick<ProxySource, 'name' | 'type' | 'url'>;
type Entry = SubscriptionPreview['entries'][number];
type Plan = { token: string; entries: Entry[]; targets: Map<number, Candidate> };
let pending: Plan | undefined;
const unavailable = () => tr('未找到节点，请使用含 proxies 的 Clash YAML');
const busy = new Set<string>();

async function localText(file: string) {
  const stat = await fs.stat(file).catch(() => null);
  if (!stat?.isFile()) throw Error(tr('文件不存在或无法读取'));
  if (stat.size > maxFileSize) throw Error(tr('文件超过 16 MB'));
  try {
    const content = await fs.readFile(file, 'utf8');
    if (content.includes('\0')) throw Error();
    return content;
  } catch {
    throw Error(tr('请使用 UTF-8 文本文件'));
  }
}

const sourceKey = (s: Candidate) => (s.type === 'file' ? s.url : asSubscriptionUrl(s.url));
function previewBuilder() {
  const sources = store.listSources();
  const known = new Set(sources.map(sourceKey));
  const seen = new Set<string>();
  const labels = new Set(sources.map((s) => s.name));
  const entries: Entry[] = [],
    targets = new Map<number, Candidate>();
  function add(item: Candidate, from: string, reason?: string) {
    if (entries.length >= maxImports) throw Error(tr('一次最多导入 {0} 个订阅', maxImports));
    const index = entries.length;
    const key = sourceKey(item);
    const skip =
      reason ||
      (!key
        ? tr('链接格式无效')
        : known.has(key)
          ? tr('已添加')
          : seen.has(key)
            ? tr('重复链接')
            : undefined);
    const origin = item.type === 'file' ? tr('本地 YAML') : key ? new URL(key).host : '';
    let name = item.name || origin || tr('无效链接');
    if (!skip) {
      let suffix = 1,
        base = name;
      while (labels.has(name)) name = base + ' (' + ++suffix + ')';
      labels.add(name);
      seen.add(key);
      targets.set(index, { ...item, name });
    }
    entries.push({ index, name, origin, from, type: item.type, skip });
  }
  function addLinks(links: Link[], file: string, name = '') {
    for (const item of links)
      add(
        { type: 'subscription', url: item.url, name: (links.length === 1 && name) || item.label },
        tr('{0}第 {1} 项', file ? file + ' · ' : '', item.line),
      );
    if (!links.length)
      add({ type: 'subscription', url: '', name: file || tr('空列表') }, '', tr('未找到订阅链接'));
  }
  return {
    add,
    addLinks,
    finish() {
      pending = { token: store.newId(), entries, targets };
      // No path, access token or node credentials leave the main process during preview.
      return { token: pending.token, entries };
    },
  };
}

async function preview(text?: string, name = ''): Promise<SubscriptionPreview | null> {
  const plan = previewBuilder();
  if (text !== undefined) {
    if (typeof text !== 'string' || text.length > maxFileSize) throw Error(tr('链接列表过大'));
    plan.addLinks(parseLinkLines(text), '', name.trim().slice(0, 100));
    return plan.finish();
  }
  const result = await dialog.showOpenDialog(shellWindow(), {
    properties: ['openFile', 'multiSelections'],
    filters: [
      {
        name: tr('订阅链接列表或 Clash 配置'),
        extensions: ['txt', 'list', 'csv', 'conf', 'yaml', 'yml', 'json'],
      },
    ],
    title: tr('导入订阅文件'),
  });
  if (result.canceled || !result.filePaths.length) return null;
  if (result.filePaths.length > maxImports) throw Error(tr('一次最多选择 {0} 个文件', maxImports));
  for (const file of result.filePaths) {
    const base = path.basename(file);
    const ext = path.extname(file);
    let doc: ReturnType<typeof inspectDocument>;
    try {
      doc = inspectDocument(await localText(file), ext.toLowerCase());
    } catch (e) {
      plan.add({ type: 'file', url: '', name: base }, '', e.message);
      continue;
    }
    if (doc.kind === 'file') plan.add({ type: 'file', url: file, name: path.basename(file, ext) }, base);
    if (doc.entries) plan.addLinks(doc.entries, base);
  }
  return plan.finish();
}

function failureReason(e: unknown) {
  const m = e instanceof Error ? e.message : '';
  if (
    (/\d{3}$/.test(m) && m === tr('订阅返回 HTTP {0}', m.slice(-3))) ||
    m === tr('GitHub 连接失败，请检查本机代理 {0}', githubProxy) ||
    [
      tr('订阅超过 16 MB'),
      tr('文件不存在或无法读取'),
      tr('文件超过 16 MB'),
      tr('请使用 UTF-8 文本文件'),
      unavailable(),
      tr('订阅正在更新'),
      tr('订阅源已移除'),
      tr('此订阅已添加'),
      tr('无效的订阅地址'),
    ].includes(m)
  )
    return m;
  if (/timeout|timed out|aborted/i.test(m)) return tr('请求超时');
  return tr('获取失败，请检查地址和网络');
}

async function load(source: ProxySource) {
  const raw =
    source.type === 'file'
      ? await localText(source.url)
      : await fetchSubscription(source.url, store.getConfig().subscriptionUserAgent);
  const nodes = parseYamlContent(raw, source.id);
  if (!nodes.length) throw Error(unavailable());
  return { raw, nodes };
}
function commit(source: ProxySource, data: Awaited<ReturnType<typeof load>>, create = false) {
  const original = store.listSources().find((s) => s.id === source.id);
  if (!original && !create) throw Error(tr('订阅源已移除'));
  if (create && store.listSources().some((s) => sourceKey(s) === sourceKey(source)))
    throw Error(tr('此订阅已添加'));
  const nodes = create ? data.nodes : preserveNodeIds(store.listNodes(source.id), data.nodes);
  const result = { ...source, nodeCount: nodes.length, lastUpdated: new Date().toISOString() };
  store.saveNodes(source.id, nodes);
  store.saveSource(result);
  saveSubscriptionBackup(source.id, data.raw);
  return result;
}
function newSource(item: Candidate): ProxySource {
  return {
    ...item,
    id: store.newId(),
    createdAt: new Date().toISOString(),
    nodeCount: 0,
    lastUpdated: '',
  };
}

async function importSelection(token: string, indexes: number[]): Promise<SubscriptionResult> {
  if (!pending || pending.token !== token || !Array.isArray(indexes))
    throw Error(tr('请重新选择文件或粘贴链接'));
  const { targets } = pending;
  pending = undefined;
  const chosen = new Set(indexes);
  const sources = [...targets].filter(([i]) => chosen.has(i)).map(([, item]) => newSource(item));
  const report: SubscriptionResult = { sources: [], failed: [] };
  // Commit in file order. Limit the number of simultaneous downloads and live YAML buffers.
  for (let i = 0; i < sources.length; i += 4) {
    const group = sources.slice(i, i + 4);
    const results = await Promise.allSettled(group.map(load));
    results.forEach((result, k) => {
      const source = group[k];
      try {
        if (result.status === 'rejected') throw result.reason;
        report.sources.push(commit(source, result.value, true));
      } catch (e) {
        report.failed.push({ name: source.name, reason: failureReason(e) });
      }
    });
  }
  return report;
}

async function update(id: string, edit?: { name?: string; url?: string }) {
  const sources = store.listSources();
  const source = sources.find((s) => s.id === id);
  if (!source) throw Error(tr('订阅源不存在'));
  if (busy.has(id)) throw Error(tr('订阅正在更新'));
  if (edit?.name?.trim()) source.name = edit.name.trim().slice(0, 100);
  if (edit) {
    if (source.type === 'file' || edit.url === undefined || edit.url === source.url)
      return store.saveSource(source);
    const url = asSubscriptionUrl(edit.url);
    if (!url) throw Error(tr('无效的订阅地址'));
    if (sources.some((s) => s.id !== id && sourceKey(s) === url)) throw Error(tr('此订阅已添加'));
    source.url = url;
  }
  if (!source.url) throw Error(tr('该订阅由容器包导入，没有可刷新的原始文件'));
  busy.add(id);
  try {
    // Do not overwrite a working URL, node list or backup on a rejected edit.
    return commit(source, await load(source));
  } catch (e) {
    throw Error(failureReason(e));
  } finally {
    busy.delete(id);
  }
}

export function registerSubscriptionImport() {
  trustedHandle('proxy:preview', (_e, text?: string, name?: string) => preview(text, name));
  trustedHandle('proxy:discard', (_e, token: string) => {
    if (pending?.token === token) pending = undefined;
  });
  trustedHandle('proxy:importSelection', (_e, token: string, indexes: number[]) =>
    importSelection(token, indexes),
  );
  trustedHandle('proxy:addSub', async (_e, raw: string, name: string) => {
    const url = asSubscriptionUrl(raw);
    if (!url) throw Error(tr('请填写 HTTP 或 HTTPS 订阅地址'));
    const source = newSource({
      name: name.trim().slice(0, 100) || new URL(url).host,
      url,
      type: 'subscription',
    });
    try {
      return commit(source, await load(source), true);
    } catch (e) {
      throw Error(failureReason(e));
    }
  });
  trustedHandle('proxy:updateSource', (_e, id: string, edit: { name?: string; url?: string }) =>
    update(id, edit),
  );
  trustedHandle('proxy:refreshSource', (_e, id: string) => update(id));
}
