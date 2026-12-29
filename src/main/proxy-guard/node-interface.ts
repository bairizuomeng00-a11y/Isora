import { tr } from '../../shared/i18n';
import { execFile } from 'node:child_process';
import { networkInterfaces } from 'node:os';
import type { Environment, NodeInterfaces } from '../../types';

import { initialNodeRoute, physicalName } from '../../shared/node-route';
export { physicalName };

export function interfaceMode(value: unknown): string | undefined {
  if (value == null || value === '') return undefined;
  if (value === 'auto' || physicalName(value)) return value;
  throw Error(tr('节点连接设置无效，请重新选择网卡'));
}

export function savedInterface(data: Partial<Environment>, previous?: Environment) {
  const next = { ...previous, ...data };
  if (next.proxyMode !== 'mihomo' || !next.proxyNodeId) return undefined;
  const changed =
    previous?.proxyMode === 'mihomo' &&
    previous.proxyNodeId &&
    (previous.proxyNodeId !== next.proxyNodeId || previous.proxySourceId !== next.proxySourceId);
  if (changed && data.proxyInterface === undefined) return undefined;
  return interfaceMode(data.proxyInterface ?? initialNodeRoute(previous));
}

export function availablePhysical(interfaces: ReturnType<typeof networkInterfaces>) {
  return Object.keys(interfaces).filter(
    (name) =>
      physicalName(name) &&
      interfaces[name]?.some(
        (a) =>
          !a.internal &&
          (a.family === 'IPv4'
            ? !/^(?:0\.|127\.|169\.254\.)/.test(a.address)
            : a.family === 'IPv6' && !/^(?:fe[89ab]|::(?:1)?$)/i.test(a.address)),
      ),
  );
}

// Darwin's default routes are listed in preference order. A VPN can supply
// the first route or two /1 routes. Only consider en* routes with an address.
export function physicalRoutes(eligible: string[], table: string): string[] {
  const primary = new Set<string>(),
    scoped = new Set<string>();
  for (const line of table.split('\n')) {
    const [destination, , flags, name] = line.trim().split(/\s+/);
    if (
      destination !== 'default' ||
      !physicalName(name) ||
      !eligible.includes(name) ||
      !flags.includes('U') ||
      /[RB]/.test(flags)
    )
      continue;
    (flags.includes('I') ? scoped : primary).add(name);
  }
  return [...new Set([...primary, ...scoped])];
}

export function chooseInterface(mode: string | undefined, routes: readonly string[]) {
  if (!interfaceMode(mode)) return undefined;
  const selected = mode === 'auto' ? routes[0] : mode;
  return physicalName(selected) && routes.includes(selected) ? selected : undefined;
}

function readMac(executable: string, args: string[]) {
  return new Promise<string>((resolve, reject) => {
    execFile(
      executable,
      args,
      {
        timeout: 2300,
        maxBuffer: 4 * 1024 * 1024,
        encoding: 'utf8',
        env: { PATH: '/usr/bin:/bin:/usr/sbin:/sbin', LANG: 'C' },
      },
      (err, output) => (err ? reject(Error(tr('读取 Mac 网络状态失败'))) : resolve(output)),
    );
  });
}

let reading: Promise<string[]> | undefined;
async function detect(): Promise<string[]> {
  const candidates = availablePhysical(networkInterfaces());
  if (!candidates.length || process.platform !== 'darwin') return [];
  const ipv4 = await readMac('/usr/sbin/netstat', ['-rn', '-f', 'inet']);
  const routes = physicalRoutes(candidates, ipv4);
  if (routes.length === candidates.length) return routes;
  const ipv6 = await readMac('/usr/sbin/netstat', ['-rn', '-f', 'inet6']);
  return [...new Set([...routes, ...physicalRoutes(candidates, ipv6)])];
}

export function currentRoutes(): Promise<string[]> {
  return (reading ??= detect().finally(() => {
    reading = undefined;
  }));
}

export async function resolveInterface(mode?: string) {
  if (!interfaceMode(mode)) return undefined;
  const active = chooseInterface(mode, await currentRoutes());
  if (!active)
    throw Error(
      tr(
        '{0}，请检查网络或在「网络代理 → 节点连接」中切换。容器未启动。',
        mode === 'auto' ? tr('没有可用的物理网卡') : tr('网卡 {0} 不可用', mode),
      ),
    );
  return active;
}

export async function interfaceOptions(): Promise<NodeInterfaces> {
  const [routes, devices] = await Promise.all([
    currentRoutes(),
    readMac('/usr/sbin/networksetup', ['-listallhardwareports']).catch(() => ''),
  ]);
  const wifi = new Set(
    [...devices.matchAll(/Hardware Port: (?:Wi-Fi|AirPort)\s+Device: (en\d+)\b/g)].map((m) => m[1]),
  );
  const wired = new Set(
    [...devices.matchAll(/Hardware Port: [^\n]*Ethernet[^\n]*\nDevice: (en\d+)\b/g)].map((m) => m[1]),
  );
  // Never forward hardware addresses, IP addresses or network names to the UI.
  return {
    devices: routes.map((name) => ({
      name,
      label: wifi.has(name) ? 'Wi-Fi' : wired.has(name) ? tr('以太网') : tr('物理网卡'),
    })),
  };
}

// Share one watcher across opted-in containers. Poll the local interface list
// only, without sending probes. Re-read routing priorities on link changes and
// periodically in case a connected service becomes the primary one.
type Listener = (routes: string[]) => void;
const listeners = new Set<Listener>();
let ticker: NodeJS.Timeout | undefined;
let previous = '',
  lastRead = 0,
  busy = false;
async function tick() {
  if (!listeners.size || busy) return;
  busy = true;
  try {
    const interfaces = networkInterfaces();
    const signature = availablePhysical(interfaces)
      .sort()
      .map(
        (name) =>
          name +
          '=' +
          interfaces[name]
            ?.filter((i) => !i.internal)
            .map((i) => i.address)
            .join(','),
      )
      .join('|');
    if (lastRead && previous === signature && Date.now() - lastRead < 30000) return;
    const routes = await currentRoutes();
    previous = signature;
    lastRead = Date.now();
    for (const fn of listeners) fn(routes);
  } catch {
    // A failed OS query is not a request to remove an existing binding.
    lastRead = 0;
  } finally {
    busy = false;
  }
}
export function watchInterfaces(listener: Listener) {
  listeners.add(listener);
  if (!ticker) ticker = setInterval(tick, 4000).unref();
  return () => {
    listeners.delete(listener);
    if (!listeners.size) {
      clearInterval(ticker);
      ticker = undefined;
      previous = '';
      lastRead = 0;
    }
  };
}
