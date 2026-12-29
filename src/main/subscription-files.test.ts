import { describe, expect, it } from 'vitest';
import { inspectDocument, parseLinkLines, asSubscriptionUrl, maxImports } from './subscription-files';

describe('订阅链接列表', () => {
  it('处理 BOM、CRLF、注释、名称和带逗号的参数', () => {
    const out = parseLinkLines(
      '\uFEFF# comment\r\n 松 林 https://A.example:443/sub?t=abc,def # 文字\r\nhttps://two.example/test?a=1&b=2#tag\n\n ; more',
    );
    expect(out).toEqual([
      { label: '松 林', url: 'https://a.example/sub?t=abc,def', line: 2 },
      { label: '', url: 'https://two.example/test?a=1&b=2', line: 3 },
    ]);
  });
  it('支持多种文本格式并保留行号', () => {
    expect(
      parseLinkLines(
        '名称,url\n甲,https://a.test\n乙|http://b.test\n丙\thttps://c.test\nhttps://x.test https://z.test',
      ),
    ).toEqual([
      { label: '甲', url: 'https://a.test/', line: 2 },
      { label: '乙', url: 'http://b.test/', line: 3 },
      { label: '丙', url: 'https://c.test/', line: 4 },
      { label: '', url: '', line: 5 },
    ]);
  });
  it.each([
    'file:///tmp/path',
    'ss://secret',
    'ftp://host',
    'https://',
    'http:///?bad',
    'http://a.test\\@b.test',
    'https://a.test/ x',
    'https://bad:99999/',
    'javascript:void(0)',
    42,
  ])('忽略无效地址 %s', (input) => expect(asSubscriptionUrl(input)).toBe(''));
  it('只读取受支持的清单，保留原本的本地节点配置', () => {
    expect(
      inspectDocument(
        'proxies:\n - { name: Test, type: http }\nproxy-providers:\n  x: {url: "http://x.test"}',
        '.yaml',
      ).kind,
    ).toBe('file');
    expect(
      inspectDocument(
        'proxy-providers:\n  北美: {type: http,url: "https://x.test/sub"}\n  local: {type: file,path: abc}\nrule-providers:\n  rule: {type: http,url: "https://no.test/"}',
        '.yml',
      ),
    ).toEqual({ kind: 'links', entries: [{ line: 1, url: 'https://x.test/sub', label: '北美' }] });
    expect(() => inspectDocument('rule-providers:\n  a: {url: "https://x.test"}', '.yml')).toThrow();
    expect(() => inspectDocument('bad:\n   [NO-CREDENTIALS-IN-ERROR', '.yml')).toThrow(
      '无法解析 YAML 或 JSON',
    );
  });
  it.each([
    '["https://site.test"]',
    '{"subscriptions":[{"name":"源","url":"https://site.test"}]}',
    'urls:\n  - https://site.test',
    '- https://site.test',
  ])('兼容 YAML 与 JSON 数组 %s', (s) => {
    const result = inspectDocument(s, '.yaml');
    expect(result).toMatchObject({ kind: 'links', entries: [{ url: 'https://site.test/' }] });
  });
  it('含本地节点和订阅来源的混合文件会预览两者', () => {
    expect(
      inspectDocument(
        'proxies:\n - {name: Local,type: http}\nproxy-providers:\n  Extra: {type: http,url: "https://x.test"}',
        '.yaml',
      ),
    ).toMatchObject({ kind: 'file', entries: [{ label: 'Extra', url: 'https://x.test/' }] });
    expect(
      inspectDocument('subscriptions:\n  North: https://a.test\n  South: https://b.test\n', '.txt'),
    ).toMatchObject({ kind: 'links', entries: [{ label: 'North' }, { label: 'South' }] });
  });
  it('限制意外的大批量导入', () =>
    expect(() => parseLinkLines('https://x.test\n'.repeat(maxImports + 1))).toThrow());
});
