import { describe, expect, it } from 'vitest';
import { dump, load } from 'js-yaml';
import {
  availablePhysical,
  chooseInterface,
  interfaceMode,
  physicalRoutes,
  savedInterface,
} from './node-interface';
import { buildEnvMihomoConfig, SELECTED_GROUP } from './mihomo-config';
import { switchedConfig } from './route-watch';

const line = Object.freeze({ name: '测试 / 有,逗号', server: '192.0.2.1', port: 443, type: 'vless' });
const original = { name: '其他节点', server: '192.0.2.3', type: 'http', port: 8000 };
const build = (device?: string, p: object = line) =>
  buildEnvMihomoConfig([p as Record<string, unknown>], line.name, 40404, 50100, device);

describe('节点连接 / Mac 网卡选择', () => {
  it.each(['utun5', 'lo0', 'bridge0', 'en 0', 'en0\n', 'en0:123', 'en1 -x', 'en03', 1, true, [], {}])(
    '拒绝虚拟、无效或外部输入 %s',
    (value) => {
      expect(() => interfaceMode(value)).toThrow();
    },
  );
  it('只接受 en* 的外部可用地址，忽略虚拟接口和自分配地址', () => {
    const v4 = (address: string, internal = false) => [{ address, internal, family: 'IPv4' }];
    expect(
      availablePhysical({
        utun1: v4('198.18.0.3'),
        en0: v4('192.0.2.2'),
        en1: v4('169.254.3.4'),
        en2: v4('127.0.0.2', true),
        en3: [{ family: 'IPv6', address: 'fe80::1' }],
        en4: [{ family: 'IPv6', address: '2001:db8::1' }],
        bridge0: v4('10.0.0.1'),
      } as any),
    ).toEqual(['en0', 'en4']);
  });
  it('优先采用非 scoped 的物理默认路由，排除 TUN、黑洞路由和本地网段', () => {
    const table = [
      'default    link#18       UCSIg    utun5',
      '0/1        link#18       UCS      utun5',
      'default    192.0.2.1     UGScIg   en1',
      'default    192.0.2.2     UGScg    en0',
      'default    192.0.2.3     UGBg     en4',
      'default    192.0.2.7     UGScg    en7',
      '192.0.2/24 link#9        UCS      en3',
    ].join('\n');
    expect(physicalRoutes(['en0', 'en1', 'en3', 'en4'], table)).toEqual(['en0', 'en1']);
    expect(physicalRoutes(['en1'], table)).toEqual(['en1']);
    expect(physicalRoutes([], table)).toEqual([]);
  });
  it('自动按优先级换网，固定网卡不漂移，缺失时不降级', () => {
    const states = [['en0', 'en1'], ['en1'], [], ['en1', 'en0'], ['en0']];
    expect(states.map((s) => chooseInterface('auto', s))).toEqual(['en0', 'en1', undefined, 'en1', 'en0']);
    expect(states.map((s) => chooseInterface('en0', s))).toEqual([
      'en0',
      undefined,
      undefined,
      'en0',
      'en0',
    ]);
    expect(chooseInterface(undefined, ['en0'])).toBeUndefined();
    expect(chooseInterface('auto', ['utun1'])).toBeUndefined();
  });
  it('新建及首次启用订阅代理默认自动，旧系统路由和显式选择保留', () => {
    const env = { proxyMode: 'mihomo' as const, proxyNodeId: 'n1', proxySourceId: 'p' };
    expect(savedInterface(env)).toBe('auto');
    expect(savedInterface(env, { proxyMode: '' } as any)).toBe('auto');
    expect(savedInterface({ proxyMode: 'mihomo' })).toBeUndefined();
    expect(savedInterface({ ...env, proxyInterface: '' })).toBeUndefined();
    expect(savedInterface({ ...env, proxyInterface: 'en3' })).toBe('en3');
    expect(savedInterface({ notes: 'new' }, env as any)).toBeUndefined();
    expect(savedInterface({ ...env, proxyMode: 'simple', proxyInterface: 'auto' })).toBeUndefined();
  });
  it('无关编辑保留选择，切换节点或模式默认清除', () => {
    const env = {
      id: 'box',
      proxyMode: 'mihomo',
      proxyNodeId: 'n1',
      proxySourceId: 'p1',
      proxyInterface: 'auto',
    } as any;
    expect(savedInterface({ notes: 'memo' }, env)).toBe('auto');
    expect(savedInterface({ proxyInterface: '' }, env)).toBeUndefined();
    expect(savedInterface({ proxyNodeId: 'n2' }, env)).toBeUndefined();
    expect(savedInterface({ proxySourceId: 'p2' }, env)).toBeUndefined();
    expect(savedInterface({ proxyMode: 'simple' }, env)).toBeUndefined();
    expect(savedInterface({ proxyNodeId: 'n2', proxyInterface: 'en1' }, env)).toBe('en1');
    expect(savedInterface({ ...env, proxyMode: '' })).toBeUndefined();
  });
});

describe('节点连接 / Mihomo 出站', () => {
  it('只调整所选节点，其他容器、订阅原始定义和全局配置不变', () => {
    const both = [line, original];
    const result = buildEnvMihomoConfig(both, line.name, 44000, 50321, 'en0');
    expect(result.proxies).toEqual([{ ...line, 'interface-name': 'en0' }, original]);
    expect(result).not.toHaveProperty('interface-name');
    expect(result).not.toHaveProperty('tun');
    expect(result.rules).toEqual(['MATCH,' + SELECTED_GROUP]);
    expect(line).not.toHaveProperty('interface-name');
    expect(build().proxies).toEqual([line]);
    const provider = { ...line, 'interface-name': 'en5' };
    expect(build(undefined, provider).proxies).toEqual([provider]);
    expect(build('en1', provider).proxies).toEqual([{ ...line, 'interface-name': 'en1' }]);
    expect(provider['interface-name']).toBe('en5');
  });
  it('拒绝无效绑定、额外上游或直连伪节点', () => {
    expect(() => build('auto')).toThrow();
    expect(() => build('utun1')).toThrow();
    expect(() => build('en0', { ...line, 'dialer-proxy': 'Upstream' })).toThrow();
    expect(() => build('en0', { ...line, type: 'direct' })).toThrow();
  });
  it('网卡不在时只拒绝请求，恢复时策略组、端口、节点和控制器不变', () => {
    const first = { ...build('en0'), secret: 'fixture' };
    const txt = dump(first);
    const paused = load(switchedConfig(txt, undefined));
    expect(paused).toEqual({ ...first, rules: ['MATCH,REJECT'] });
    const second = load(switchedConfig(txt, 'en1'));
    expect(second).toEqual({ ...first, proxies: [{ ...line, 'interface-name': 'en1' }] });
    expect(() => switchedConfig(txt, 'utun2')).toThrow();
    expect(() => switchedConfig(dump(build()), 'en0')).toThrow();
    expect(load(txt)).toEqual(first);
  });
});
