import { tr } from '../../shared/i18n';
// 生成环境专用的 mihomo 运行配置：所有连接只经所选节点出站，不存在 DIRECT 出口

import { physicalName } from './node-interface';

export const SELECTED_GROUP = 'ISORA-SELECTED';

type ProxyEntry = Record<string, unknown>;

export function bindingIssue(p: ProxyEntry) {
  if (p['dialer-proxy']) return 'chain' as const;
  if (
    !p.server ||
    ['direct', 'reject', 'pass', 'dns', 'compatible'].includes(String(p.type).toLowerCase())
  )
    return 'unsupported' as const;
}

export function buildEnvMihomoConfig(
  proxies: readonly ProxyEntry[],
  selectedName: string,
  socksPort: number,
  controlPort: number,
  device?: string,
): Record<string, unknown> {
  if (!selectedName || !proxies.some((p) => p['name'] === selectedName)) {
    throw new Error(tr('代理配置中找不到节点「{0}」，请刷新订阅或重新选择线路', selectedName));
  }
  if (device !== undefined && !physicalName(device)) throw Error(tr('无效的物理网卡'));
  const entries = device
    ? proxies.map((p) => {
        if (p.name !== selectedName) return p;
        const issue = bindingIssue(p);
        if (issue === 'chain') throw Error(tr('此节点使用上游代理，请将「节点连接」设为「跟随系统」'));
        if (issue) throw Error(tr('所选节点不支持绑定物理网卡'));
        return { ...p, 'interface-name': device };
      })
    : proxies;
  return {
    'socks-port': socksPort,
    'allow-lan': false,
    'bind-address': '127.0.0.1',
    mode: 'rule',
    'log-level': 'silent',
    'external-controller': `127.0.0.1:${controlPort}`,
    proxies: entries,
    // 经策略组引用节点，节点名含逗号等字符时规则也不会被拆坏
    'proxy-groups': [{ name: SELECTED_GROUP, type: 'select', proxies: [selectedName] }],
    rules: [`MATCH,${SELECTED_GROUP}`],
  };
}
