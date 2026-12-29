import { describe, expect, it } from 'vitest';
import { matchNodes, delayState, nodeDelayState, sourceLabels } from './subscriptions';
import type { ProxyNode, ProxySource } from '../types';

const fixture = (id: string, sourceId: string, name: string, delay?: number) => ({
  id,
  sourceId,
  name,
  server: '美国.host',
  port: 443,
  type: 'ss',
  rawYaml: id,
  delay,
  delayInterface: delay === undefined ? undefined : 'en0',
});
const nodes = [
  fixture('1', 'a', '美国 02', 0),
  fixture('2', 'b', '日本', -1),
  fixture('3', 'a', '韩国'),
  fixture('4', 'b', '美国 02', 50),
  fixture('5', 'b', 'US', 22),
  fixture('6', 'a', '英国', 22),
];
const ids = (list: ProxyNode[]) => list.map((n) => n.id);
describe('跨来源节点列表', () => {
  it('默认按实际延迟排序，同延迟稳定，未测及超时置后，不修改输入', () => {
    expect(ids(matchNodes(nodes, '', { field: 'name', query: '' }))).toEqual([
      '1',
      '5',
      '6',
      '4',
      '3',
      '2',
    ]);
    expect(ids(nodes)).toEqual(['1', '2', '3', '4', '5', '6']);
    expect(delayState(0).label).toEqual('0 ms');
    expect(delayState(-1).label).toEqual('未通过');
    expect(delayState(undefined).label).toEqual('未测速');
  });
  it('不将旧版、虚拟网卡、跳过和未完成的记录纳入物理网卡延迟排名', () => {
    const legacy = { ...nodes[0], delayInterface: undefined };
    const vpn = { ...nodes[4], delayInterface: 'utun6' };
    const chained = { ...nodes[2], delaySkipped: 'chain' as const };
    expect(nodeDelayState(legacy).label).toBe('待重测');
    expect(nodeDelayState(vpn).label).toBe('待重测');
    expect(nodeDelayState(chained).label).toBe('已跳过');
    expect(nodeDelayState(nodes[3]).device).toBe('en0');
    expect(ids(matchNodes([legacy, vpn, chained, nodes[3]], '', { query: '', field: 'name' }))).toEqual([
      '4',
      '1',
      '5',
      '3',
    ]);
  });
  it('名称筛选不误匹配地址，同名节点独立', () => {
    expect(ids(matchNodes(nodes, '', { field: 'name', query: ' 美国 ' }))).toEqual(['1', '4']);
    expect(ids(matchNodes(nodes, 'b', { field: 'name', query: '美国' }))).toEqual(['4']);
    expect(matchNodes(nodes, '', { field: 'any', query: '美国' })).toHaveLength(6);
  });
  it('支持多个关键词及全角大小写，按原顺序或名称切换', () => {
    expect(ids(matchNodes(nodes, '', { field: 'name', query: '美国，ｕＳ、韩' }))).toEqual([
      '1',
      '5',
      '4',
      '3',
    ]);
    expect(ids(matchNodes(nodes, 'b', { field: 'name', query: '美国,us' }, 'default'))).toEqual(['4', '5']);
    expect(
      ids(
        matchNodes(
          [fixture('a', 'z', 'X10'), fixture('b', 'z', 'X2')],
          '',
          { field: 'name', query: 'x' },
          'name',
        ),
      ),
    ).toEqual(['b', 'a']);
  });
  it('来源同名可区分', () => {
    const list = ['北美', '北美', '北美'].map((name, k) => ({ name, id: String(k) }) as ProxySource);
    expect([...sourceLabels(list).values()]).toEqual(['北美', '北美 (2)', '北美 (3)']);
  });
});
