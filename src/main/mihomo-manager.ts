import { tr } from '../shared/i18n';
/**
 * mihomo-manager.ts
 * 管理 mihomo 二进制的下载/安装/卸载，以及每个环境的 mihomo 进程生命周期。
 * 订阅备份保存在与 mihomo 二进制相同的规范文档目录中。
 */

import { spawn, execFile, ChildProcess } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import zlib from 'node:zlib';
import { app } from 'electron';
import { githubFetch, latestTagHeader } from './github';
import { rateLimitMessage, releaseFromTag, GithubRateLimitError } from '../shared/github';
import * as yaml from 'js-yaml';
import type { ProxyNode } from '../types';
import { buildEnvMihomoConfig } from './proxy-guard/mihomo-config';
import { resolveInterface } from './proxy-guard/node-interface';
import {
  control,
  type RouteStatus,
  startRouteWatch,
  writeRuntimeConfig,
} from './proxy-guard/route-watch';
import { prepareProbe, verifyProbe, verifiedDelay, type ProbeValue } from './proxy-guard/measurement';

// ── 目录 ──────────────────────────────────────────────────────────────────────

import { createHash, randomUUID } from 'node:crypto';
const controllerKey = randomUUID();
export function getMihomoDir(): string {
  const dir = path.join(app.getPath('userData'), 'Mihomo');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

/** mihomo 二进制路径 */
export function getMihomoPath(): string {
  const bin = process.platform === 'win32' ? 'mihomo.exe' : 'mihomo';
  return path.join(getMihomoDir(), bin);
}

/** 订阅备份目录 */
export function getSubsDir(): string {
  const dir = path.join(getMihomoDir(), 'subscriptions');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

/** 某个订阅的备份文件路径 */
export function getSubsBackupPath(sourceId: string): string {
  return path.join(getSubsDir(), `${sourceId}.yaml`);
}

/** 将原始订阅 YAML 写入备份文件（仅在成功获取后调用）*/
export function saveSubscriptionBackup(sourceId: string, rawYaml: string): void {
  try {
    const dest = getSubsBackupPath(sourceId);
    fs.writeFileSync(dest + '.tmp', rawYaml, { encoding: 'utf-8', mode: 0o600 });
    fs.renameSync(dest + '.tmp', dest);
  } catch (e) {
    console.error('[MihomoManager] Failed to save subscription backup:', e);
  }
}

// ── 版本检查 ──────────────────────────────────────────────────────────────────

/** 获取已安装的 mihomo 版本，不存在或执行失败返回 null */
export function getInstalledVersion(): Promise<string | null> {
  return new Promise((resolve) => {
    const bin = getMihomoPath();
    if (!fs.existsSync(bin)) {
      resolve(null);
      return;
    }
    execFile(bin, ['-v'], { timeout: 5000 }, (err, stdout) => {
      if (err) {
        resolve(null);
        return;
      }
      // 输出格式: "mihomo Meta v1.18.x linux/amd64 ..."
      const match = stdout.match(/v[\d.]+[\w.-]*/);
      resolve(match ? match[0] : null);
    });
  });
}

interface GitHubRelease {
  tag_name: string;
  assets: Array<{ id?: number; name: string; browser_download_url: string; digest?: string }>;
}

const releaseApi = 'https://api.github.com/repos/MetaCubeX/mihomo/releases/latest';
const userAgent = () => 'Isora/' + app.getVersion();
async function officialRequest(url: string, accept: string, timeout: number) {
  const res = await githubFetch(url, userAgent(), accept, timeout);
  const limited = rateLimitMessage(res.status, res.headers);
  if (limited) {
    await res.body?.cancel();
    throw new GithubRateLimitError(limited);
  }
  return res;
}
async function latestRelease(): Promise<GitHubRelease> {
  const response = await officialRequest(releaseApi, 'application/vnd.github+json', 15000);
  if (!response.ok) throw Error(tr('查询 Mihomo 版本失败（HTTP {0}）', response.status));
  const release = (await response.json()) as GitHubRelease;
  if (!Array.isArray(release.assets) || !/^v\d+\.\d+\.\d+$/.test(release.tag_name))
    throw Error(tr('未能获取 Mihomo 稳定版本'));
  return release;
}

export interface ReleaseInfo {
  version: string;
  downloadUrl: string;
}

/** The launch check reads only the Location header of the official stable release. */
export async function checkLatestRelease(): Promise<ReleaseInfo> {
  const { status, location } = await latestTagHeader(userAgent());
  if (!location || ![301, 302, 303, 307, 308].includes(status))
    throw Error(tr('查询 Mihomo 版本失败（HTTP {0}）', status));
  return releaseFromTag(location);
}

// ── 下载 & 安装 ───────────────────────────────────────────────────────────────

async function downloadToBuffer(url: string, onProgress?: (pct: number) => void): Promise<Buffer> {
  if (
    !url.startsWith('https://github.com/MetaCubeX/mihomo/releases/download/') &&
    !/^https:\/\/api\.github\.com\/repos\/MetaCubeX\/mihomo\/releases\/assets\/\d+$/.test(url)
  )
    throw Error(tr('无效的 Mihomo 安装包地址'));
  const res = await officialRequest(url, 'application/octet-stream', 120000);
  if (!res.ok || !res.body) throw Error(tr('下载 Mihomo 失败（HTTP {0}）', res.status));
  if (res.headers.get('content-type')?.includes('application/json')) {
    await res.body.cancel();
    throw Error(tr('GitHub 未返回安装包'));
  }
  const reader = res.body.getReader();
  const total = Number(res.headers.get('content-length')) || 0;
  const chunks: Buffer[] = [];
  let received = 0,
    last = -1;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    received += value.byteLength;
    if (received > 128 * 1024 * 1024) {
      await reader.cancel();
      throw Error(tr('Mihomo 安装包大小异常'));
    }
    chunks.push(Buffer.from(value));
    const pct = total ? Math.min(100, Math.round((received * 100) / total)) : 0;
    if (pct !== last) {
      onProgress?.(pct);
      last = pct;
    }
  }
  return Buffer.concat(chunks);
}

/** 下载并安装 mihomo 二进制，onProgress 回调传入 0-100 */
export async function downloadMihomo(
  downloadUrl: string,
  onProgress?: (pct: number) => void,
): Promise<void> {
  onProgress?.(0);
  const release = await latestRelease();
  const file = release.assets.find(
    (f) =>
      f.browser_download_url === downloadUrl &&
      f.name === 'mihomo-darwin-arm64-' + release.tag_name + '.gz',
  );
  if (!file?.digest) throw new Error(tr('无法核对官方版本，请重试'));
  const progress = (p: number) => onProgress?.(Math.round(p * 0.9));
  // Both links refer to the same official release asset. Only verified bytes are ever unpacked.
  const assetApi =
    Number.isSafeInteger(file.id) && file.id > 0
      ? 'https://api.github.com/repos/MetaCubeX/mihomo/releases/assets/' + file.id
      : undefined;
  let buf: Buffer;
  if (assetApi) {
    try {
      buf = await downloadToBuffer(assetApi, progress);
    } catch (error) {
      if (error instanceof GithubRateLimitError) throw error;
      progress(0);
      buf = await downloadToBuffer(downloadUrl, progress);
    }
  } else buf = await downloadToBuffer(downloadUrl, progress);

  if ('sha256:' + createHash('sha256').update(buf).digest('hex') !== file.digest)
    throw Error(tr('官方安装包校验失败'));
  const dest = getMihomoPath();
  const tmpDest = dest + '.tmp';

  if (downloadUrl.endsWith('.zip')) {
    // Windows ZIP
    // Node.js 내장으로 ZIP 처리 불가 → 임시파일에 저장 후 unzip 명령 사용
    const tmpZip = dest + '.download.zip';
    fs.writeFileSync(tmpZip, buf);
    await new Promise<void>((resolve, reject) => {
      const tmpDir = dest + '.extracted';
      fs.mkdirSync(tmpDir, { recursive: true });
      const proc = spawn('powershell', [
        '-Command',
        `Expand-Archive -Path "${tmpZip}" -DestinationPath "${tmpDir}" -Force`,
      ]);
      proc.on('close', (code) => {
        if (code !== 0) {
          reject(new Error('Unzip failed'));
          return;
        }
        // Find mihomo.exe in extracted dir
        const files = fs.readdirSync(tmpDir);
        const exe = files.find((f) => f.endsWith('.exe'));
        if (!exe) {
          reject(new Error('mihomo.exe not found in zip'));
          return;
        }
        fs.copyFileSync(path.join(tmpDir, exe), tmpDest);
        fs.rmSync(tmpDir, { recursive: true, force: true });
        fs.rmSync(tmpZip, { force: true });
        resolve();
      });
      proc.on('error', reject);
    });
  } else {
    // .gz (gunzip → single binary)
    const decompressed = await new Promise<Buffer>((resolve, reject) => {
      zlib.gunzip(buf, (err, result) => {
        if (err) reject(err);
        else resolve(result);
      });
    });
    fs.writeFileSync(tmpDest, decompressed);
  }

  fs.renameSync(tmpDest, dest);
  if (process.platform !== 'win32') {
    fs.chmodSync(dest, 0o755);
  }
  onProgress?.(100);
}

/** 卸载 mihomo 二进制 */
export function uninstallMihomo(): void {
  const bin = getMihomoPath();
  if (fs.existsSync(bin)) fs.rmSync(bin, { force: true });
}

// ── 端口 ─────────────────────────────────────────────────────────────────────

// Checking a port then closing the check socket leaves a gap before the new process
// binds it. Claim the number synchronously across all simultaneous container starts.
const startingPorts = new Set<number>();
async function reservePort(start: number, end: number) {
  const count = end - start + 1;
  const offset = Math.floor(Math.random() * count);
  for (let i = 0; i < count; i++) {
    const port = start + ((offset + i) % count);
    if (startingPorts.has(port)) continue;
    startingPorts.add(port);
    try {
      if (await isPortFree(port)) return port;
    } catch (e) {
      startingPorts.delete(port);
      throw e;
    }
    startingPorts.delete(port);
  }
  if (start === end) throw Error(tr('代理端口 {0} 已被占用，请重新开启容器', start));
  throw Error(tr('没有可用的本地代理端口'));
}

// ── Mihomo 配置生成 ───────────────────────────────────────────────────────────

interface ClashConfig {
  proxies?: Array<Record<string, unknown>>;
}

/** 解析节点 rawYaml：可能是单个对象，也可能是只含一个元素的数组（订阅解析时的格式） */
function parseProxyYaml(rawYaml: string): Array<Record<string, unknown>> {
  try {
    const parsed = yaml.load(rawYaml);
    const list = Array.isArray(parsed) ? parsed : [parsed];
    return list.filter(
      (p): p is Record<string, unknown> =>
        !!p && typeof p === 'object' && !!(p as Record<string, unknown>)['name'],
    );
  } catch {
    return [];
  }
}

/**
 * 读取订阅备份中的代理列表。
 * 当备份不存在时，退回到节点自身的 rawYaml。
 */
function loadSourceProxies(
  sourceId: string,
  explicitProxyYamls?: string[],
): Array<Record<string, unknown>> {
  let proxies: Array<Record<string, unknown>> = [];

  const backupPath = getSubsBackupPath(sourceId);
  if (fs.existsSync(backupPath)) {
    try {
      const raw = fs.readFileSync(backupPath, 'utf-8');
      const parsed = yaml.load(raw) as ClashConfig;
      if (parsed?.proxies && Array.isArray(parsed.proxies)) {
        proxies = parsed.proxies;
      }
    } catch (e) {
      console.warn('[MihomoManager] Failed to parse backup, trying explicit yamls:', e);
    }
  }

  // Fallback: build proxies list from individual node rawYaml strings
  if (proxies.length === 0 && explicitProxyYamls?.length) {
    proxies = explicitProxyYamls.filter(Boolean).flatMap(parseProxyYaml);
    if (proxies.length > 0) {
      console.log(
        `[MihomoManager] Built config from ${proxies.length} explicit proxy yamls (backup not found)`,
      );
    }
  }
  if (proxies.length === 0) {
    console.warn(`[MihomoManager] No proxies available for source ${sourceId}`);
  }
  return proxies;
}

/** 环境用配置：所有连接只经所选节点；备份中缺少该节点时用节点自身的 rawYaml 补上 */
function buildEnvConfigYaml(
  sourceId: string,
  selectedNodeName: string,
  socksPort: number,
  controlPort: number,
  nodeRawYaml?: string,
  device?: string,
): string {
  const proxies = loadSourceProxies(sourceId, nodeRawYaml ? [nodeRawYaml] : undefined);
  const hasSelected = proxies.some((p) => p['name'] === selectedNodeName);
  const fallback =
    !hasSelected && nodeRawYaml
      ? parseProxyYaml(nodeRawYaml).filter((p) => p['name'] === selectedNodeName)
      : [];
  const chosen =
    (nodeRawYaml ? parseProxyYaml(nodeRawYaml) : []).find((p) => p.name === selectedNodeName) ||
    [...proxies, ...fallback].find((p) => p.name === selectedNodeName);
  return yaml.dump({
    ...buildEnvMihomoConfig(chosen ? [chosen] : [], selectedNodeName, socksPort, controlPort, device),
    secret: controllerKey,
  });
}

// ── 每环境 mihomo 实例 ─────────────────────────────────────────────────────────

interface MihomoInstance {
  process: ChildProcess;
  socksPort: number;
  controlPort: number;
  nodeName: string;
  device?: string;
  unwatch?: () => void;
}

export interface StartMihomoOptions {
  proxyInterface?: string;
  onRoute?: RouteStatus;
  /** 指定 socks 端口（重启代理时沿用浏览器已绑定的端口），端口被占用则失败 */
  socksPort?: number;
  /** 启动成功后进程非主动停止而退出时回调 */
  onUnexpectedExit?: (code: number | null) => void;
}

function isPortFree(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.once('error', () => resolve(false));
    server.listen(port, '127.0.0.1', () => server.close(() => resolve(true)));
  });
}

const runningInstances = new Map<string, MihomoInstance>();

async function waitForControlApi(controlPort: number, child: ChildProcess, maxMs = 8000) {
  const start = Date.now();
  let retry = 50;
  while (Date.now() - start <= maxMs) {
    if (child.killed || child.exitCode !== null || child.signalCode !== null)
      throw Error(tr('Mihomo 已停止'));
    const ready = await new Promise<boolean>((resolve) => {
      const req = http.get(
        'http://127.0.0.1:' + controlPort + '/version',
        {
          headers: { Authorization: 'Bearer ' + controllerKey },
        },
        (res) => {
          res.resume();
          resolve(res.statusCode === 200);
        },
      );
      req.on('error', () => resolve(false));
      req.setTimeout(800, () => {
        req.destroy();
        resolve(false);
      });
    });
    if (ready) return;
    await new Promise<void>((resolve) => setTimeout(resolve, retry));
    retry = Math.min(retry * 2, 400);
  }
  throw Error(tr('Mihomo 启动超时'));
}

/**
 * 为指定环境启动 mihomo 进程。启动失败时结束进程并抛错，调用方据此拒绝启动浏览器。
 * @returns socks5 监听端口
 */
export async function startMihomoForEnv(
  envId: string,
  sourceId: string,
  selectedNodeName: string,
  nodeRawYaml?: string,
  options: StartMihomoOptions = {},
): Promise<number> {
  // 如果已在运行，直接返回端口
  const existing = runningInstances.get(envId);
  if (existing) return existing.socksPort;

  const bin = getMihomoPath();
  if (!fs.existsSync(bin)) {
    throw new Error(tr('未找到 mihomo 可执行文件，请在设置中下载安装 Mihomo'));
  }

  const socksPort =
    options.socksPort === undefined
      ? await reservePort(40000, 49999)
      : await reservePort(options.socksPort, options.socksPort);
  let controlPort: number | undefined;
  try {
    controlPort = await reservePort(50000, 50999);

    const device = await resolveInterface(options.proxyInterface);
    const configContent = buildEnvConfigYaml(
      sourceId,
      selectedNodeName,
      socksPort,
      controlPort,
      nodeRawYaml,
      device,
    );

    const profileDir = path.join(app.getPath('userData'), 'profiles', envId);
    fs.mkdirSync(profileDir, { recursive: true });
    const configPath = path.join(profileDir, 'mihomo.yaml');
    writeRuntimeConfig(configPath, configContent);

    const proc = spawn(bin, ['-d', profileDir, '-f', configPath], {
      detached: false,
      stdio: 'ignore',
    });

    const instance: MihomoInstance = {
      process: proc,
      socksPort,
      controlPort,
      nodeName: selectedNodeName,
      device,
    };
    runningInstances.set(envId, instance);
    let started = false;

    // 进程提前退出（配置无效等）或无法执行时立即失败，不必等到超时
    const failed = new Promise<never>((_resolve, reject) => {
      proc.once('error', reject);
      proc.once('exit', (code) =>
        reject(new Error(tr('mihomo 进程已退出（code {0}），配置可能无效', code))),
      );
    });
    // stopMihomoForEnv 会先移除登记再结束进程，因此仍处于登记状态的退出都是意外退出
    proc.on('exit', (code) => {
      if (runningInstances.get(envId) !== instance) return;
      runningInstances.delete(envId);
      instance.unwatch?.();
      if (started) {
        console.error(`[MihomoManager] Mihomo for env ${envId} exited unexpectedly (code ${code})`);
        options.onUnexpectedExit?.(code);
      }
    });

    try {
      await Promise.race([waitForControlApi(controlPort, proc), failed]);
      if (runningInstances.get(envId) !== instance || (await isPortFree(socksPort)))
        throw Error(tr('Mihomo 代理端口未就绪'));
      if (device && options.proxyInterface) {
        instance.unwatch = await startRouteWatch({
          config: configContent,
          configPath,
          secret: controllerKey,
          controlPort,
          initial: device,
          mode: options.proxyInterface,
          nodeName: selectedNodeName,
          active: () =>
            runningInstances.get(envId) === instance && proc.exitCode === null && !proc.killed,
          changed: (name, issue) => {
            instance.device = name;
            options.onRoute?.(name, issue);
          },
          failed: () => {
            proc.kill();
          },
        });
      }
    } catch (e) {
      console.error(`[MihomoManager] Mihomo failed to start for env ${envId}:`, e);
      await stopMihomoForEnv(envId);
      throw new Error(
        tr('代理核心 mihomo 启动失败，已阻止浏览器启动以免泄漏真实 IP：{0}', (e as Error).message),
      );
    }

    started = true;
    return socksPort;
  } finally {
    startingPorts.delete(socksPort);
    if (controlPort) startingPorts.delete(controlPort);
  }
}

export function boundInterface(envId: string) {
  return runningInstances.get(envId)?.device;
}

export function isMihomoRunning(envId: string): boolean {
  return runningInstances.has(envId);
}

/** 停止指定环境的 mihomo 进程 */
export async function stopMihomoForEnv(envId: string): Promise<void> {
  const instance = runningInstances.get(envId);
  let stopped: Promise<void> | undefined;
  if (instance) {
    runningInstances.delete(envId);
    instance.unwatch?.();
    const proc = instance.process;
    if (proc.exitCode === null && proc.signalCode === null && proc.pid) {
      stopped = new Promise<void>((resolve) => {
        const done = () => {
          clearTimeout(timer);
          proc.removeListener('exit', done);
          resolve();
        };
        const timer = setTimeout(done, 2000);
        timer.unref();
        proc.once('exit', done);
        try {
          if (!proc.kill()) done();
        } catch {
          done();
        }
      });
    }
  }

  // 清理临时配置（进程已自行退出时也要清理）
  try {
    const configPath = path.join(app.getPath('userData'), 'profiles', envId, 'mihomo.yaml');
    if (fs.existsSync(configPath)) fs.rmSync(configPath, { force: true });
  } catch {
    /* ignore */
  }
  await stopped;
}

/** 停止所有 mihomo 进程（app quit 时调用） */
export function stopAllMihomo(): void {
  shutdownProbe?.();
  for (const envId of runningInstances.keys()) {
    stopMihomoForEnv(envId);
  }
}

// ── 测速 ──────────────────────────────────────────────────────────────────────

const TEST_URL = 'http://www.gstatic.com/generate_204';
const TEST_TIMEOUT = 8500;

function probeControl(port: number, signal?: AbortSignal) {
  return { controlPort: port, active: () => !signal?.aborted, secret: controllerKey };
}

async function callDelayApi(
  controlPort: number,
  proxyName: string,
  signal?: AbortSignal,
  target = TEST_URL,
  device?: string,
): Promise<number> {
  const client = probeControl(controlPort, signal);
  const path = '/proxies/' + encodeURIComponent(proxyName);
  const params = new URLSearchParams({ timeout: String(TEST_TIMEOUT), url: target, expected: '204' });
  const body = await control(
    client,
    path + '/delay?' + params.toString(),
    'GET',
    signal,
    TEST_TIMEOUT + 2000,
  ).catch(() => undefined);
  if (signal?.aborted) return -1;
  // Even after a failed delay request check the authenticated controller is
  // still serving this exact proxy. A stopped core isn't a failed node.
  const meta = await control(client, path, 'GET', signal);
  if (device) verifyProbe(meta, proxyName, device);
  return verifiedDelay(body?.delay, meta, target);
}

/** 经环境自己的 mihomo 测试所选节点延迟；mihomo 未运行或节点不可用时返回 -1 */
export function probeEnvNode(envId: string): Promise<number> {
  const instance = runningInstances.get(envId);
  if (!instance || (instance.unwatch && !instance.device)) return Promise.resolve(-1);
  return callDelayApi(
    instance.controlPort,
    instance.nodeName,
    undefined,
    'https://www.gstatic.com/generate_204',
  ).catch(() => -1);
}

let shutdownProbe: (() => void) | undefined;

// Test the exact stored definitions, not a stale provider backup. Aliases keep equally named
// nodes distinct, even within a source. The measurement process has no browser-facing listener.
export async function measureNodes(
  nodes: ProxyNode[],
  device: string,
  signal: AbortSignal,
  checkLink: () => Promise<unknown>,
  progress: (values: Map<string, ProbeValue>) => void,
) {
  if (!nodes.length || signal.aborted) return;
  const bin = getMihomoPath();
  if (!fs.existsSync(bin)) throw Error(tr('未安装 Mihomo，无法测速'));
  const skipped = new Map<string, ProbeValue>();
  const prepared = nodes.flatMap((node, index) => {
    const definition = parseProxyYaml(node.rawYaml).find((p) => p.name === node.name);
    const proxy = prepareProbe(definition, index, device);
    if (typeof proxy === 'string') {
      skipped.set(node.id, proxy);
      return [];
    }
    return [{ id: node.id, proxy }];
  });
  if (skipped.size) progress(skipped);
  if (!prepared.length) return;
  const controlPort = await reservePort(51000, 51999);
  try {
    if (signal.aborted) return;
    const config = yaml.dump({
      'allow-lan': false,
      mode: 'rule',
      rules: ['MATCH,REJECT'],
      'log-level': 'silent',
      'external-controller': '127.0.0.1:' + controlPort,
      secret: controllerKey,
      proxies: prepared.map((item) => item.proxy),
    });
    const tmp = fs.mkdtempSync(path.join(getMihomoDir(), 'measure-'));
    const file = path.join(tmp, 'config.yaml');
    let child: ChildProcess | undefined;
    let closed = false;
    const cleanup = () => {
      if (closed) return;
      closed = true;
      if (child?.pid && child.exitCode === null && child.signalCode === null) child.kill();
      try {
        fs.rmSync(tmp, { recursive: true, force: true });
      } catch {
        /* App shutdown can race temp file closure. */
      }
    };
    shutdownProbe = cleanup;
    try {
      fs.writeFileSync(file, config, { encoding: 'utf8', mode: 0o600 });
      child = spawn(bin, ['-d', tmp, '-f', file], { detached: false, stdio: 'ignore' });
      const failed = new Promise<never>((_, reject) => {
        child.once('error', reject);
        child.once('exit', () => reject(Error(tr('无法载入订阅节点'))));
      });
      signal.addEventListener('abort', cleanup, { once: true });
      await Promise.race([waitForControlApi(controlPort, child), failed]);
      const chunk = 10;
      const client = probeControl(controlPort, signal);
      for (let i = 0; i < prepared.length && !signal.aborted; i += chunk) {
        const batch = prepared.slice(i, i + chunk);
        // Never start a probe until the running core confirms the binding.
        await Promise.race([
          Promise.all(
            batch.map(async ({ proxy }) => {
              const actual = await control(client, '/proxies/' + proxy.name, 'GET', signal);
              verifyProbe(actual, proxy.name, device);
            }),
          ),
          failed,
        ]);
        await checkLink();
        if (signal.aborted) break;
        const delays = await Promise.race([
          Promise.all(
            batch.map(({ proxy }) => callDelayApi(controlPort, proxy.name, signal, TEST_URL, device)),
          ),
          failed,
        ]);
        if (signal.aborted) break;
        await checkLink();
        progress(new Map(delays.map((delay, k) => [batch[k].id, delay])));
      }
    } finally {
      signal.removeEventListener('abort', cleanup);
      cleanup();
      shutdownProbe = undefined;
    }
  } finally {
    startingPorts.delete(controlPort);
  }
}
