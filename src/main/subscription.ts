import { tr } from '../shared/i18n';
import https from 'node:https';
import http from 'node:http';
import { githubFetch } from './github';
import { isGithubUrl } from '../shared/github';
import * as yaml from 'js-yaml';
import { newId } from './store';
import type { ProxyNode } from '../types';
import { maxFileSize as maxBytes, asSubscriptionUrl } from './subscription-files';

interface ClashConfig {
  proxies?: Array<Record<string, unknown>>;
}

const DEFAULT_SUBSCRIPTION_USER_AGENT = 'clash-verge/v2.5.1';
const MAX_REDIRECTS = 8;

async function githubSubscription(url: string, userAgent: string): Promise<string> {
  const res = await githubFetch(url, userAgent, '*/*', 15000);
  if (!res.ok || !res.body) {
    await res.body?.cancel();
    throw Error(tr('订阅返回 HTTP {0}', res.status));
  }
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > maxBytes) {
      await reader.cancel();
      throw Error(tr('订阅超过 16 MB'));
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString('utf8');
}

function fetchUrl(url: string, userAgent?: string, redirectCount = 0): Promise<string> {
  url = asSubscriptionUrl(url);
  if (!url) return Promise.reject(Error(tr('无效的订阅地址')));
  const finalUserAgent = userAgent?.trim() || DEFAULT_SUBSCRIPTION_USER_AGENT;
  if (isGithubUrl(url)) return githubSubscription(url, finalUserAgent);
  return new Promise((resolve, reject) => {
    const lib = url.startsWith('https') ? https : http;
    const req = lib.get(
      url,
      {
        signal: AbortSignal.timeout(15000),
        headers: {
          'User-Agent': finalUserAgent,
          Accept: '*/*',
        },
      },
      (res) => {
        const status = res.statusCode ?? 0;
        if ([301, 302, 303, 307, 308].includes(status) && res.headers.location) {
          res.resume();
          if (redirectCount >= MAX_REDIRECTS) {
            reject(new Error('Subscription fetch redirect limit exceeded'));
            return;
          }
          let nextUrl: string;
          try {
            nextUrl = new URL(res.headers.location, url).toString();
          } catch {
            reject(Error(tr('订阅重定向地址无效')));
            return;
          }
          fetchUrl(nextUrl, finalUserAgent, redirectCount + 1)
            .then(resolve)
            .catch(reject);
          return;
        }
        if (status < 200 || status >= 300) {
          res.resume();
          reject(new Error(tr('订阅返回 HTTP {0}', status)));
          return;
        }
        let bytes = 0;
        const chunks: Buffer[] = [];
        res.on('error', reject);
        res.on('data', (c: Buffer) => {
          bytes += c.length;
          if (bytes > maxBytes) {
            res.destroy(new Error(tr('订阅超过 16 MB')));
            return;
          }
          chunks.push(c);
        });
        res.on('end', () => resolve(Buffer.concat(chunks).toString('utf-8')));
      },
    );
    req.on('error', reject);
    req.setTimeout(15000, () => {
      req.destroy();
      reject(new Error('Subscription fetch timeout'));
    });
  });
}

function tryBase64Decode(str: string): string {
  const trimmed = str.trim().replace(/\n/g, '');
  try {
    if (/^[A-Za-z0-9+/]+=*$/.test(trimmed)) {
      const decoded = Buffer.from(trimmed, 'base64').toString('utf-8');
      // Only use if decoding produced printable text
      if (decoded.includes('proxies:') || decoded.includes('vmess://') || decoded.includes('ss://')) {
        return decoded;
      }
    }
  } catch {
    /* ignore */
  }
  return str;
}

function nodeToProxyNode(node: Record<string, unknown>, sourceId: string): ProxyNode {
  return {
    id: newId(),
    sourceId,
    name: String(node['name'] ?? 'Unknown'),
    type: String(node['type'] ?? 'unknown'),
    server: String(node['server'] ?? ''),
    port: Number(node['port'] ?? 0),
    rawYaml: yaml.dump([node]).trim(),
  };
}

export async function fetchSubscription(url: string, userAgent?: string): Promise<string> {
  return tryBase64Decode(await fetchUrl(url, userAgent));
}

export function parseYamlContent(content: string, sourceId: string): ProxyNode[] {
  try {
    const config = yaml.load(content) as ClashConfig;
    if (
      Array.isArray(config?.proxies) &&
      config.proxies.length &&
      config.proxies.every((p) => p?.name && p?.type)
    ) {
      return config.proxies.map((p) => nodeToProxyNode(p, sourceId));
    }
  } catch {
    // Never include private YAML or access tokens in a UI or IPC error.
  }
  return [];
}
