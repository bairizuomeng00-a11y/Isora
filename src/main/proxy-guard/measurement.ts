import { tr } from '../../shared/i18n';
import { networkInterfaces } from 'node:os';
import type { ProxyNode } from '../../types';
import { bindingIssue } from './mihomo-config';
import { chooseInterface, currentRoutes, physicalName } from './node-interface';

export type ProbeValue = number | NonNullable<ProxyNode['delaySkipped']>;
export class MeasurementError extends Error {}

// Keep the addresses in memory only. A change of network can leave the
// selected interface name unchanged (e.g. Wi-Fi to a mobile hotspot).
export async function measurementLink(previous?: { device: string; addresses: string }) {
  const routes = await currentRoutes().catch(() => {
    throw new MeasurementError(tr('读取物理网卡失败，原测速结果已保留'));
  });
  const device = chooseInterface('auto', routes);
  if (!device) throw new MeasurementError(tr('没有可用的物理网卡，原测速结果已保留'));
  const addresses = (networkInterfaces()[device] ?? [])
    .filter((a) => !a.internal)
    .map((a) => a.address)
    .sort()
    .join('|');
  if (!addresses || (previous && (previous.device !== device || previous.addresses !== addresses)))
    throw new MeasurementError(tr('网络已切换，原测速结果已保留。请重新测速'));
  return { device, addresses };
}

export function prepareProbe(
  definition: Record<string, unknown> | undefined,
  index: number,
  device: string,
) {
  if (!physicalName(device)) throw new MeasurementError(tr('无效的测速网卡'));
  if (!definition || !definition.type) return 'invalid' as const;
  const issue = bindingIssue(definition);
  if (issue) return issue;
  // Only change the temporary copy. Do not rewrite the provider's profile.
  return { ...definition, name: 'isora-probe-' + index, 'interface-name': device };
}

export function verifyProbe(meta: any, name: string, device: string) {
  if (!physicalName(device) || meta?.name !== name || meta.interface !== device || meta['dialer-proxy'])
    throw new MeasurementError(tr('Mihomo 未确认物理网卡绑定，已停止测速并保留原结果'));
}

// An HTTP error page may still have a measurable round-trip time. Mihomo's
// per-URL health (not the top-level alive flag) includes the expected status.
export function verifiedDelay(delay: unknown, meta: any, target: string) {
  if (typeof delay !== 'number' || !Number.isFinite(delay) || delay < 0) return -1;
  const alive = meta?.extra?.[target]?.alive;
  if (typeof alive !== 'boolean')
    throw new MeasurementError(tr('Mihomo 无法验证测速响应，请检查内核版本。原结果已保留'));
  return alive ? delay : -1;
}

export function recordProbe(node: ProxyNode, value: ProbeValue, device: string, now: number) {
  const tested = typeof value === 'number';
  return {
    ...node,
    delay: tested ? value : undefined,
    delaySkipped: tested ? undefined : value,
    delayInterface: tested ? device : undefined,
    delayCheckedAt: tested ? now : undefined,
  };
}
