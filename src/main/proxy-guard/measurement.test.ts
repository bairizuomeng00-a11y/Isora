import { describe, expect, it } from 'vitest';
import type { ProxyNode } from '../../types';
import { prepareProbe, verifyProbe, verifiedDelay, recordProbe, MeasurementError } from './measurement';

const definition = Object.freeze({
  name: '节点，01',
  type: 'http',
  server: '127.0.0.1',
  port: 3128,
  'interface-name': 'utun7',
});
const metadata = { name: 'isora-probe-0', interface: 'en1', 'dialer-proxy': '' };
const target = 'http://www.gstatic.com/generate_204';

describe('订阅测速 / 物理网卡', () => {
  it('覆盖临时副本中的路由，同名节点按下标区分，保留原配置', () => {
    expect(prepareProbe(definition, 0, 'en1')).toEqual({
      ...definition,
      name: metadata.name,
      'interface-name': 'en1',
    });
    expect(prepareProbe(definition, 1, 'en1')).toMatchObject({ name: 'isora-probe-1' });
    expect(definition['interface-name']).toBe('utun7');
    expect(() => prepareProbe(definition, 0, 'auto')).toThrow(MeasurementError);
    expect(() => prepareProbe(definition, 0, 'utun7')).toThrow(MeasurementError);
  });
  it('不静默删除附加上游或用直连代替', () => {
    expect(prepareProbe({ ...definition, 'dialer-proxy': 'via' }, 0, 'en1')).toBe('chain');
    expect(prepareProbe({ ...definition, type: 'direct' }, 0, 'en1')).toBe('unsupported');
    expect(prepareProbe(undefined, 0, 'en1')).toBe('invalid');
    expect(prepareProbe({ ...definition, server: '' }, 0, 'en1')).toBe('unsupported');
  });
  it('控制器必须确认节点名称、实际接口和上游', () => {
    expect(() => verifyProbe(metadata, metadata.name, 'en1')).not.toThrow();
    for (const changed of [
      { name: 'isora-probe-1' },
      { interface: 'en0' },
      { interface: '' },
      { interface: 'utun1' },
      { 'dialer-proxy': 'chain' },
    ]) {
      expect(() => verifyProbe({ ...metadata, ...changed }, metadata.name, 'en1')).toThrow(
        MeasurementError,
      );
    }
    expect(() => verifyProbe(undefined, metadata.name, 'en1')).toThrow(MeasurementError);
  });
  it('仅将目标地址对应的 HTTP 204 结果计入排名', () => {
    const ok = { alive: true, extra: { [target]: { alive: true } } };
    const bad = { alive: true, extra: { [target]: { alive: false } } };
    expect(verifiedDelay(24, ok, target)).toBe(24);
    expect(verifiedDelay(0, ok, target)).toBe(0);
    expect(verifiedDelay(1, bad, target)).toBe(-1);
    expect(() => verifiedDelay(1, ok, target + '?other')).toThrow(MeasurementError);
    expect(() => verifiedDelay(1, { alive: true }, target)).toThrow(MeasurementError);
    for (const value of [null, undefined, -8, '3', NaN, Infinity])
      expect(verifiedDelay(value, ok, target)).toBe(-1);
  });
  it('跳过的结果不残留旧延迟，恢复后清除跳过标记', () => {
    const old = { id: '1', delay: 10, delayInterface: 'en0', delayCheckedAt: 100 } as ProxyNode;
    const skipped = recordProbe(old, 'chain', 'en0', 110);
    expect(skipped.delay).toBeUndefined();
    expect(skipped.delayInterface).toBeUndefined();
    expect(skipped.delayCheckedAt).toBeUndefined();
    expect(skipped.delaySkipped).toBe('chain');
    const fresh = recordProbe(skipped, 20, 'en3', 120);
    expect(fresh.delaySkipped).toBeUndefined();
    expect(fresh).toMatchObject({ delay: 20, delayInterface: 'en3', delayCheckedAt: 120 });
    expect(old.delay).toBe(10);
  });
});
