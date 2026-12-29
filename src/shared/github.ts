import { tr, uiLocale } from './i18n';
/** Management traffic only. Browser tabs always keep their container's network settings. */
export const githubProxy = '127.0.0.1:7897';
export function isGithubUrl(input: string): boolean {
  try {
    const url = new URL(input);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return false;
    const host = url.hostname.replace(/\.+$/, '');
    return ['github.com', 'githubusercontent.com', 'githubassets.com', 'github.io'].some(
      (domain) => host === domain || host.endsWith('.' + domain),
    );
  } catch {
    return false;
  }
}

const mihomoReleases = 'https://github.com/MetaCubeX/mihomo/releases';
export const mihomoLatest = mihomoReleases + '/latest';

// The public /latest link is enough for a reminder. Never use a page redirect as the installer source.
// Installation separately checks the official metadata, exact asset URL and digest.
export function releaseFromTag(location: string) {
  const tag = /^https:\/\/github\.com\/MetaCubeX\/mihomo\/releases\/tag\/(v\d+\.\d+\.\d+)\/?$/.exec(
    location,
  )?.[1];
  if (!tag) throw Error(tr('无法识别官方 Mihomo 稳定版本'));
  return {
    version: tag,
    downloadUrl: mihomoReleases + '/download/' + tag + '/mihomo-darwin-arm64-' + tag + '.gz',
  };
}
export function rateLimitMessage(status: number, headers: Headers) {
  if (status !== 429 && !(status === 403 && headers.get('x-ratelimit-remaining') === '0')) return '';
  const reset = Number(headers.get('x-ratelimit-reset')) * 1000;
  const after = Number(headers.get('retry-after')) * 1000;
  const time = after > 0 ? Date.now() + after : reset;
  const wait =
    time > Date.now() && time <= Date.now() + 24 * 3600000
      ? tr(
          '{0} 后',
          new Date(time).toLocaleTimeString(uiLocale(), {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          }),
        )
      : tr('稍后');
  return tr('GitHub 请求额度暂时用尽，请{0}再试。当前内核保持不变。', wait);
}

export class GithubRateLimitError extends Error {}
export class GithubNetworkError extends Error {
  constructor() {
    super(tr('GitHub 连接失败，请检查本机代理 {0}', githubProxy));
  }
}
