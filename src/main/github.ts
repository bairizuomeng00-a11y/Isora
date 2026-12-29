import { tr } from '../shared/i18n';
import { session, net, type Session } from 'electron';
import { githubProxy, isGithubUrl, mihomoLatest, GithubNetworkError } from '../shared/github';

type Protocol = 'http' | 'socks5';
const sessions = new Map<Protocol, Promise<Session>>();
let preferred: Protocol = 'http';
async function setup(protocol: Protocol) {
  const name = protocol === 'http' ? 'isora-github' : 'isora-github-socks5';
  // These partitions are memory-only and separate from every browser container.
  const isolated = session.fromPartition(name, { cache: false });
  await isolated.setProxy({
    mode: 'fixed_servers',
    proxyRules: protocol + '://' + githubProxy,
    proxyBypassRules: '<-loopback>',
  });
  return isolated;
}
async function viaProxy<T>(request: (s: Session) => Promise<T>, attempts = 2): Promise<T> {
  // A failed TLS handshake can be retried on the same mixed port. An HTTP response,
  // including a limit or an access denial, is final. Never retry it via another route.
  let protocol = preferred;
  for (let i = 0; i < attempts; i++) {
    if (i) await new Promise((resolve) => setTimeout(resolve, i === 1 ? 700 : 1800));
    try {
      if (!sessions.has(protocol))
        sessions.set(
          protocol,
          setup(protocol).catch((err) => {
            sessions.delete(protocol);
            throw err;
          }),
        );
      const result = await request(await sessions.get(protocol)!);
      preferred = protocol;
      return result;
    } catch {
      protocol = protocol === 'http' ? 'socks5' : 'http';
    }
  }
  // Never put a subscription URL (it may include an access token) in diagnostics.
  throw new GithubNetworkError();
}

export async function githubFetch(url: string, userAgent: string, accept: string, timeout: number) {
  if (!isGithubUrl(url)) throw Error(tr('无效的 GitHub 地址'));
  return viaProxy((s) =>
    s.fetch(url, {
      credentials: 'omit',
      cache: 'no-store',
      headers: { 'User-Agent': userAgent, Accept: accept },
      signal: AbortSignal.timeout(timeout),
    }),
  );
}

type TagResponse = { status: number; location?: string };
export function latestTagHeader(userAgent: string) {
  return viaProxy(
    (s) =>
      new Promise<TagResponse>((resolve, reject) => {
        const req = net.request({
          url: mihomoLatest,
          session: s,
          method: 'HEAD',
          credentials: 'omit',
          redirect: 'manual',
        });
        req.setHeader('User-Agent', userAgent);
        req.setHeader('Accept', 'text/html');
        req.setHeader('Cache-Control', 'no-cache');
        const timer = setTimeout(() => {
          reject(new GithubNetworkError());
          req.abort();
        }, 11000);
        // Don't follow the redirect. Electron cancels the request after the callback.
        req.once('redirect', (status, _method, location) => {
          clearTimeout(timer);
          resolve({ status, location });
        });
        req.once('response', (res) => {
          clearTimeout(timer);
          resolve({ status: res.statusCode });
          res.on('data', () => {});
        });
        req.once('error', (err) => {
          clearTimeout(timer);
          reject(err);
        });
        req.end();
      }),
    3,
  );
}
