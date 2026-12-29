import { tr } from '../../shared/i18n';
import { request } from 'node:http';
import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import { dump, load } from 'js-yaml';
import { chooseInterface, physicalName, watchInterfaces } from './node-interface';
import { SELECTED_GROUP } from './mihomo-config';

export type RouteStatus = (device: string | undefined, issue?: string) => void;

interface RouteWatch {
  mode: string;
  initial: string;
  configPath: string;
  config: string;
  controlPort: number;
  secret: string;
  nodeName: string;
  active: () => boolean;
  changed: RouteStatus;
  failed: () => void;
}

export function writeRuntimeConfig(file: string, value: string) {
  const staged = file + '.' + randomUUID() + '.tmp';
  try {
    fs.writeFileSync(staged, value, { mode: 0o600, flag: 'wx' });
    fs.renameSync(staged, file);
  } finally {
    try {
      fs.unlinkSync(staged);
    } catch {
      /* renamed, or the write failed */
    }
  }
}

// Use only the core started for this profile. No redirects, system proxy,
// downloaded controller URL, node credentials in requests or global changes.
type Controller = Pick<RouteWatch, 'active' | 'secret' | 'controlPort'> & { configPath?: string };
export async function control(
  instance: Controller,
  path: string,
  method = 'GET',
  signal?: AbortSignal,
  timeout = 3500,
) {
  if (!instance.active()) throw Error(tr('代理已停止'));
  return new Promise<any>((resolve, reject) => {
    const failure = () => reject(Error(tr('无法验证本地 Mihomo 状态')));
    const req = request(
      {
        host: '127.0.0.1',
        port: instance.controlPort,
        path,
        method,
        agent: false,
        headers: { Authorization: 'Bearer ' + instance.secret, 'Content-Type': 'application/json' },
        signal: signal
          ? AbortSignal.any([signal, AbortSignal.timeout(timeout)])
          : AbortSignal.timeout(timeout),
      },
      (res) => {
        if (res.statusCode === 204) {
          res.resume();
          resolve(undefined);
          return;
        }
        if (res.statusCode !== 200) {
          res.resume();
          failure();
          return;
        }
        let value = '';
        res.setEncoding('utf8');
        res.on('data', (part) => {
          value += part;
          if (value.length > 512 * 1024) req.destroy(Error(tr('代理响应过长')));
        });
        res.on('error', failure);
        res.on('end', () => {
          try {
            resolve(JSON.parse(value));
          } catch {
            failure();
          }
        });
      },
    );
    req.on('error', failure);
    req.end(method === 'PUT' ? JSON.stringify({ path: instance.configPath }) : undefined);
  });
}

async function verify(instance: RouteWatch, name: string, waiting = false) {
  const [proxy, config] = await Promise.all([
    control(instance, '/proxies/' + encodeURIComponent(instance.nodeName)),
    control(instance, '/rules'),
  ]);
  if (
    proxy.name !== instance.nodeName ||
    proxy.interface !== name ||
    config.rules?.length !== 1 ||
    config.rules[0].type !== 'Match' ||
    config.rules[0].proxy !== (waiting ? 'REJECT' : SELECTED_GROUP)
  )
    throw Error(tr('无法确认所选节点的网卡和路由，请检查 Mihomo 版本'));
}

// Rebuild each change from the original single-node snapshot, never from
// the subscription on disk. When the adapter is absent the browser's
// listener stays claimed and rejects traffic until its route returns.
export function switchedConfig(original: string, name: string | undefined): string {
  const cfg = load(original) as any;
  if (cfg.proxies?.length !== 1 || !physicalName(cfg.proxies[0]['interface-name']))
    throw Error(tr('节点配置异常'));
  if (name !== undefined) {
    if (!physicalName(name)) throw Error(tr('网卡无效'));
    cfg.proxies[0]['interface-name'] = name;
  } else cfg.rules = ['MATCH,REJECT'];
  return dump(cfg);
}

export async function startRouteWatch(instance: RouteWatch) {
  await verify(instance, instance.initial);
  if (!instance.active()) throw Error(tr('代理已停止'));
  let applied: string | undefined = instance.initial;
  let wanted = applied as string | undefined;
  let changing = false;
  async function reconcile() {
    if (changing) return;
    changing = true;
    try {
      while (instance.active() && wanted !== applied) {
        const desired = wanted;
        writeRuntimeConfig(instance.configPath, switchedConfig(instance.config, desired));
        await control(instance, '/configs?force=false', 'PUT');
        await verify(instance, desired || instance.initial, !desired);
        // Drop sockets from the old physical link. No browser tabs are closed
        // and the application does not resubmit forms or replay requests.
        await control(instance, '/connections', 'DELETE');
        applied = desired;
        if (instance.active())
          instance.changed(
            desired,
            desired
              ? undefined
              : tr(
                  '{0}，代理已暂停，网络恢复后自动连接',
                  instance.mode === 'auto' ? tr('物理网卡已断开') : tr('网卡 {0} 已断开', instance.mode),
                ),
          );
      }
    } catch {
      // Never change a failed binding into an unbound one.
      if (instance.active()) instance.failed();
    } finally {
      changing = false;
    }
  }
  return watchInterfaces((routes) => {
    wanted = chooseInterface(instance.mode, routes);
    void reconcile();
  });
}
