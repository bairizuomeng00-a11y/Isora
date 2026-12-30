import { profileForLaunch } from '../shared/client-platform';
import { tr, languagePreference } from '../shared/i18n';
import { canonicalTag, invalidLocaleKey, localePreferences } from '../shared/web-locale';
import { savedInterface } from './proxy-guard/node-interface';
import { coreUpdates } from './core-updates';
import { initializeExtensions } from './sessions';
import { newProfileExtensions } from './extensions/library';
import { library } from './workspaces';
import { trustedHandle } from './trust';
import { dialog, BrowserWindow, app } from 'electron';
import { githubFetch } from './github';
import fs from 'node:fs';
import type { Environment, AppConfig, Script, CreateEnvData, ProxyNode, TrustedCert } from '../types';
import * as yaml from 'js-yaml';
import * as store from './store';
import { parseCertFile, addCertToOsTrust, removeCertFromOsTrust } from './cert-manager';
import { generateFingerprint, generateUserAgent, generateFingerprintWithOverride } from './fingerprint';
import {
  launchEnv,
  closeEnv,
  getAllRuntimes,
  detectChrome,
  getCdpClient,
  removeEnvProfile,
  restartEnvProxy,
  type StatusCallback,
} from './spaces';
import { registerEnvTransferHandlers } from './ipc-env-transfer';
import { registerSubscriptionImport } from './subscription-import';
import { registerMeasurements } from './subscription-delay';
import {
  getMihomoPath,
  getMihomoDir,
  getSubsBackupPath,
  getInstalledVersion,
  downloadMihomo,
  uninstallMihomo,
} from './mihomo-manager';

function checkLocales(value: any) {
  if (value && (invalidLocaleKey(value) || (value.language && !canonicalTag(value.language)))) {
    throw Error(tr('请检查语言代码和备用语言列表'));
  }
}

let statusCb: StatusCallback | null = null;

export function setStatusCallback(cb: StatusCallback): void {
  statusCb = cb;
}

function notifyStatus(envId: string, runtime: Parameters<StatusCallback>[1]): void {
  statusCb?.(envId, runtime);
}

export function registerHandlers(onSettingsSaved?: (config: AppConfig) => void): void {
  // ── Settings ────────────────────────────────────────
  trustedHandle('settings:get', () => {
    const config = store.getConfig();
    if (!config.chromePath) config.chromePath = detectChrome();
    return config;
  });

  trustedHandle('settings:save', (_e, config: AppConfig) => {
    const saved = store.saveConfig({ ...config, uiLanguage: languagePreference(config.uiLanguage) });
    onSettingsSaved?.(saved);
    return saved;
  });
  trustedHandle('rules:save', (_e, rules: Pick<AppConfig, 'geoRules' | 'timezoneRules'>) => {
    const current = store.getConfig();
    const builtinGeo = (current.geoRules ?? []).filter((rule) => rule.builtin);
    const builtinTimezone = (current.timezoneRules ?? []).filter((rule) => rule.builtin);
    return store.saveConfig({
      ...current,
      geoRules: [...builtinGeo, ...(rules.geoRules ?? []).filter((rule) => !rule.builtin)],
      timezoneRules: [
        ...builtinTimezone,
        ...(rules.timezoneRules ?? []).filter((rule) => !rule.builtin),
      ],
    });
  });

  // ── Environments ────────────────────────────────────────
  trustedHandle('env:list', () => store.listEnvs().map(profileForLaunch));

  trustedHandle('env:create', (_e, data: CreateEnvData) => {
    checkLocales(data.fpOverride);
    const count = Math.max(1, Math.min(data.count ?? 1, 100));
    const created: Environment[] = [];
    const extensions = newProfileExtensions();
    for (let i = 0; i < count; i++) {
      let fingerprint = generateFingerprint();
      let userAgent = generateUserAgent(fingerprint.platform);

      if (data.fpOverride && Object.values(data.fpOverride).some((v) => v !== '' && v !== undefined)) {
        const config = store.getConfig();
        const res = generateFingerprintWithOverride(
          data.fpOverride,
          config.geoRules?.map((rule) => ({
            id: rule.id,
            latitude: rule.latitude,
            longitude: rule.longitude,
          })),
        );
        fingerprint = res.fingerprint;
        userAgent = res.userAgent;
      }

      const env: Environment = {
        id: store.newId(),
        name: count > 1 ? `${data.name}-${String(i + 1).padStart(3, '0')}` : data.name,
        createdAt: new Date().toISOString(),
        userAgent,
        fingerprint,
        proxyMode: data.proxyMode || '',
        proxySimple: data.proxySimple || '',
        proxySourceId: data.proxySourceId || '',
        proxyNodeId: data.proxyNodeId || '',
        proxyInterface: savedInterface(data),
        notes: data.notes || '',
        homePage: data.homePage || '',
        cover: ((Number(data.cover) || 0) + i) % 6,
      };
      initializeExtensions(env.id, extensions);
      store.saveEnv(env);
      created.push(env);
    }
    library();
    return count === 1 ? created[0] : created;
  });

  trustedHandle('env:update', (_e, id: string, data: Partial<Environment>) => {
    const env = store.getEnv(id);
    if (!env) throw new Error(tr('容器不存在'));
    checkLocales(data.fingerprint);
    const next = { ...env, ...data, id, proxyInterface: savedInterface(data, env) };
    if (data.fingerprint) {
      const fp = data.fingerprint;
      next.fingerprint = {
        ...fp,
        ...localePreferences(fp),
        language: canonicalTag(fp.language) || env.fingerprint.language,
      };
    }
    return store.saveEnv(data.fingerprint || data.userAgent ? profileForLaunch(next) : next);
  });

  trustedHandle('env:delete', async (_e, id: string) => {
    if (!store.getEnv(id)) throw Error(tr('容器不存在'));
    await closeEnv(id);
    store.deleteEnv(id);
    library();
    await removeEnvProfile(id);
  });

  trustedHandle('env:launch', async (_e, id: string, external = false, background = false) => {
    const env = store.getEnv(id);
    if (!env) throw new Error(tr('容器不存在'));
    const config = store.getConfig();
    const chromePath = config.chromePath || detectChrome();

    return launchEnv(
      env,
      chromePath,
      env.homePage || config.homePage || undefined,
      notifyStatus,
      external,
      background,
    );
  });

  trustedHandle('env:close', async (_e, id: string) => {
    await closeEnv(id);
    notifyStatus(id, { envId: id, running: false });
    return { envId: id, running: false };
  });

  trustedHandle('env:statusAll', () => getAllRuntimes());

  trustedHandle('env:restartProxy', (_e, id: string) => restartEnvProxy(String(id)));

  registerEnvTransferHandlers();

  trustedHandle('env:regenerateFP', (_e, id: string) => {
    const env = store.getEnv(id);
    if (!env) throw new Error(tr('容器不存在'));
    const fingerprint = generateFingerprint();
    return store.saveEnv({
      ...env,
      userAgent: generateUserAgent(fingerprint.platform),
      fingerprint,
    });
  });

  // ── Proxy Sources ────────────────────────────────────────
  trustedHandle('proxy:sources', () => store.listSources());

  registerSubscriptionImport();
  registerMeasurements();

  trustedHandle('proxy:deleteSource', (_e, id: string) => {
    if (!store.listSources().some((s) => s.id === id)) return;
    store.deleteSource(id);
    fs.rmSync(getSubsBackupPath(id), { force: true });
  });

  trustedHandle('proxy:nodes', (_e, sourceId?: string) => store.listNodes(sourceId));

  trustedHandle('proxy:updateNodeYaml', (_e, nodeId: string, rawYaml: string) => {
    const node = store.getNode(nodeId);
    if (!node) throw new Error(tr('节点不存在'));
    const raw = yaml.load(rawYaml);
    const parsed = (Array.isArray(raw) ? raw[0] : raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') throw new Error(tr('无效的 YAML 格式'));
    if (!parsed['name']) throw new Error(tr('YAML 缺少 name 字段'));
    const updated: ProxyNode = {
      ...node,
      delay: undefined,
      delayInterface: undefined,
      delayCheckedAt: undefined,
      delaySkipped: undefined,
      rawYaml,
      name: String(parsed['name']),
      type: String(parsed['type'] ?? node.type),
      server: String(parsed['server'] ?? node.server),
      port: Number(parsed['port'] ?? node.port),
    };
    return store.updateNode(updated);
  });

  // ── Mihomo ────────────────────────────────────────
  trustedHandle('mihomo:status', async () => {
    const installed = fs.existsSync(getMihomoPath());
    const version = installed ? await getInstalledVersion() : null;
    const dir = getMihomoDir();
    return { installed, version, dir };
  });

  trustedHandle('mihomo:checkUpdate', async () => {
    return coreUpdates.check();
  });

  let installing = false;
  trustedHandle('mihomo:download', async (event, downloadUrl: string) => {
    if (installing) throw Error(tr('正在安装 Mihomo'));
    installing = true;
    try {
      await downloadMihomo(downloadUrl, (pct) => {
        if (!event.sender.isDestroyed()) event.sender.send('mihomo:downloadProgress', pct);
      });
    } finally {
      installing = false;
    }
  });

  trustedHandle('mihomo:uninstall', () => {
    if (installing) throw Error(tr('正在安装 Mihomo'));
    if (Object.values(getAllRuntimes()).some((r) => r.proxyMode === 'mihomo'))
      throw Error(tr('请先停止使用订阅代理的容器'));
    uninstallMihomo();
  });

  // ── Scripts ────────────────────────────────────────
  trustedHandle('script:list', () => store.listScripts());

  trustedHandle('script:create', (_e, name: string, content: string) => {
    const script: Script = {
      id: store.newId(),
      name,
      content,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    return store.saveScript(script);
  });

  trustedHandle('script:update', (_e, id: string, data: Partial<Script>) => {
    const scripts = store.listScripts();
    const script = scripts.find((s) => s.id === id);
    if (!script) throw new Error(tr('脚本不存在'));
    return store.saveScript({ ...script, ...data, updatedAt: new Date().toISOString() });
  });

  trustedHandle('script:delete', (_e, id: string) => store.deleteScript(id));

  trustedHandle('script:run', async (_e, envId: string, content: string) => {
    const runtimes = getAllRuntimes();
    if (!runtimes[envId]?.running) {
      throw new Error(tr('容器未运行，请先启动该容器'));
    }
    const client = getCdpClient(envId);
    if (!client) {
      throw new Error(tr('CDP 尚未就绪，请稍后重试'));
    }
    return client.runScript(content);
  });
  // ── Certificates ──────────────────────────────────

  trustedHandle('cert:list', () => store.listCerts());

  trustedHandle('cert:import', async () => {
    const win = BrowserWindow.getFocusedWindow();
    const result = await dialog.showOpenDialog(win!, {
      title: tr('导入根证书'),
      properties: ['openFile'],
      filters: [
        { name: tr('证书文件'), extensions: ['pem', 'crt', 'cer', 'der', 'cert'] },
        { name: tr('所有文件'), extensions: ['*'] },
      ],
    });
    if (result.canceled || !result.filePaths[0]) return null;
    const filePath = result.filePaths[0];
    const parsed = parseCertFile(filePath);
    const choice = await dialog.showMessageBox(win!, {
      type: 'warning',
      title: tr('系统证书'),
      message: tr('将此证书添加到当前用户的 macOS 钥匙串？'),
      detail: tr(
        '{0}\nSHA-256 {1}\n这会影响本机其他应用。仅信任已核验的证书。',
        parsed.subject,
        parsed.sha256Fingerprint,
      ),
      buttons: [tr('取消'), tr('导入并信任')],
      defaultId: 0,
      cancelId: 0,
    });
    if (choice.response !== 1) return null;
    const cert: TrustedCert = {
      id: store.newId(),
      name: parsed.suggestedName,
      sha256Fingerprint: parsed.sha256Fingerprint,
      sha1Hex: parsed.sha1Hex,
      spkiFingerprint: parsed.spkiFingerprint,
      subject: parsed.subject,
      addedAt: new Date().toISOString(),
    };
    store.saveCert(cert, parsed.pem);
    const trustResult = await addCertToOsTrust(store.getCertPemPath(cert.id), cert.name);
    return { cert, trustResult };
  });

  trustedHandle('cert:delete', async (_e, id: string) => {
    const cert = store.listCerts().find((c) => c.id === id);
    if (cert) {
      await removeCertFromOsTrust(cert.sha1Hex, cert.name);
      store.deleteCert(id);
    }
  });

  trustedHandle('app:version', () => app.getVersion());

  trustedHandle('app:checkUpdate', async () => {
    const res = await githubFetch(
      'https://api.github.com/repositories/1245876585/releases/latest',
      'Isora/' + app.getVersion(),
      'application/vnd.github+json',
      15000,
    );
    if (!res.ok) throw new Error(`GitHub API ${res.status}`);
    const data = (await res.json()) as { tag_name: string; html_url: string };
    return {
      latestVersion: data.tag_name.replace(/^v/, ''),
      downloadUrl: data.html_url,
    };
  });
}
