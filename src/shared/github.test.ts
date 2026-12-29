import { describe, expect, it } from 'vitest';
import { githubProxy, isGithubUrl, releaseFromTag, rateLimitMessage } from './github';

describe('GitHub proxy route', () => {
  it('is local and explicit', () => expect(githubProxy).toBe('127.0.0.1:7897'));
  it.each([
    'https://api.github.com/releases',
    'https://GITHUB.COM:443/folder',
    'http://raw.githubusercontent.com./list',
    'https://release-assets.githubusercontent.com/a',
    'https://repo.github.io/sub',
    'https://gist.githubusercontent.com/file',
  ])('recognizes %s', (url) => expect(isGithubUrl(url)).toBe(true));
  it.each([
    'https://github.com@localhost/api',
    'https://notgithub.com/',
    'https://example.com/github.com',
    'https://github.com.test/',
    'file:///github.com/sub',
    'https://githubusercontent.com.example.org',
    'garbage',
    'http://127.0.0.1:7897/',
  ])('keeps unrelated sources out: %s', (url) => expect(isGithubUrl(url)).toBe(false));
});

describe('release headers', () => {
  const base = 'https://github.com/MetaCubeX/mihomo/releases/';
  it('parses only the official stable release page', () => {
    expect(releaseFromTag(base + 'tag/v1.19.36')).toEqual({
      version: 'v1.19.36',
      downloadUrl: base + 'download/v1.19.36/mihomo-darwin-arm64-v1.19.36.gz',
    });
  });
  it.each([
    base + 'tag/v1.19.36-rc',
    base + 'tag/v1.19.36#abc',
    base + 'tag/v1.2.3?path=bad',
    base.replace('https', 'http') + 'tag/v1.2.3',
    base.replace('github.com', 'github.com.invalid') + 'tag/v1.2.3',
    base.replace('mihomo', 'another') + 'tag/v1.2.3',
    base + 'download/tag/v1.2.3',
  ])('rejects unrelated or untrusted locations %s', (url) => expect(() => releaseFromTag(url)).toThrow());
  it('distinguishes limits from ordinary permission errors', () => {
    expect(rateLimitMessage(403, new Headers())).toBe('');
    expect(rateLimitMessage(403, new Headers({ 'x-ratelimit-remaining': '0' }))).toMatch(/额度暂时用尽/);
    expect(rateLimitMessage(429, new Headers({ 'retry-after': '3600' }))).toMatch(/后再试/);
    expect(rateLimitMessage(200, new Headers({ 'x-ratelimit-remaining': '0' }))).toBe('');
  });
});
