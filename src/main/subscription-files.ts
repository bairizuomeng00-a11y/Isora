import { tr } from '../shared/i18n';
import * as yaml from 'js-yaml';

export const maxImports = 256;
export const maxFileSize = 16 * 1024 * 1024;

export interface Link {
  url: string;
  label: string;
  line: number;
}

export function asSubscriptionUrl(value: unknown) {
  if (typeof value !== 'string') return '';
  const raw = value.trim();
  if (!/^https?:\/\/[^/\s\\]+/i.test(raw) || /[\s\\\u0000-\u001F]/.test(raw) || raw.length > 16384)
    return '';
  try {
    const url = new URL(raw);
    if (!url.hostname) return '';
    url.hash = '';
    return url.href;
  } catch {
    return '';
  }
}

function link(url: unknown, name: unknown, line: number): Link {
  const label =
    typeof name === 'string' && !/https?:|[=?&]/i.test(name) ? name.trim().slice(0, 100) : '';
  return { url: asSubscriptionUrl(url), label, line };
}

// Parse complete lines only. Never extract arbitrary URLs embedded in a configuration, comment or web page.
export function parseLinkLines(content: string): Link[] {
  const result: Link[] = [];
  const lines = content.replace(/^\uFEFF/, '').split(/\r\n?|\n/);
  for (let i = 0; i < lines.length; i++) {
    const s = lines[i].trim();
    if (!s || /^(#|;|\/\/)/.test(s)) continue;
    if (!result.length && /^(?:name|名称)[,\t ]+(?:url|链接)$/i.test(s)) continue;
    const parts = s.match(
      /^(?:(?!https?:\/\/)(.{1,100}?)(?:\s*[,，\t|]\s*|\s+))?(https?:\/\/[^\s]+)(?:\s+#.*)?$/i,
    );
    result.push(link(parts?.[2], parts?.[1], i + 1));
    if (result.length > maxImports) throw Error(tr('一次最多导入 {0} 个订阅', maxImports));
  }
  return result;
}

type Document = { kind: 'file'; entries?: Link[] } | { kind: 'links'; entries: Link[] };
const isObject = (v: unknown): v is Record<string, unknown> =>
  v !== null && typeof v === 'object' && !Array.isArray(v);
export function inspectDocument(text: string, ext: string): Document {
  const structured = /^\s*(?:\[|\{|-\s+|proxies:|proxy-providers:|subscriptions:|urls:)/m.test(text);
  if (
    !structured &&
    (['.txt', '.list', '.csv', '.conf'].includes(ext) || /^(?:#.*\n|\s)*https?:\/\//i.test(text))
  )
    return { kind: 'links', entries: parseLinkLines(text) };
  let doc: unknown;
  try {
    doc = yaml.load(text);
  } catch {
    throw Error(tr('无法解析 YAML 或 JSON'));
  }
  const local = isObject(doc) && Array.isArray(doc.proxies) && doc.proxies.length > 0;
  let rows: unknown = doc;
  if (isObject(doc)) {
    const providers = doc['proxy-providers'];
    if (isObject(providers)) {
      rows = Object.entries(providers)
        .filter(([, p]) => isObject(p) && p.type === 'http')
        .map(([name, p]) => ({ name, url: (p as Record<string, unknown>).url }));
    } else {
      rows = doc.subscriptions ?? doc.urls;
      if (isObject(rows)) rows = Object.entries(rows).map(([name, url]) => ({ name, url }));
    }
  }
  if (local && (!Array.isArray(rows) || !rows.length)) return { kind: 'file' };
  if (!Array.isArray(rows)) throw Error(tr('需要订阅链接列表或含 proxies 的 YAML'));
  if (rows.length > maxImports) throw Error(tr('一次最多导入 {0} 个订阅', maxImports));
  return {
    kind: local ? 'file' : 'links',
    entries: rows.map((entry, i) =>
      isObject(entry) ? link(entry.url, entry.name, i + 1) : link(entry, '', i + 1),
    ),
  };
}
