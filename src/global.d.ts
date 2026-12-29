import type {
  AppConfig,
  Environment,
  ProxySource,
  SubscriptionPreview,
  SubscriptionResult,
  ProxyNode,
  Script,
  EnvRuntime,
  TrustedCert,
  ExportEnvOptions,
  ExportEnvResult,
  ImportPreview,
  ImportEnvResult,
  ImportItemOverride,
  TransferProgress,
} from './types';

declare global {
  interface Window {
    api: {
      command(name: string, data?: unknown): Promise<any>;
      listen(callback: (key: string, data: any) => void): () => void;
      // Settings
      settingsGet(): Promise<AppConfig>;
      settingsSave(config: AppConfig): Promise<void>;
      rulesSave(rules: Pick<AppConfig, 'geoRules' | 'timezoneRules'>): Promise<AppConfig>;
      // Environments
      envList(): Promise<Environment[]>;
      envCreate(data: import('./types').CreateEnvData): Promise<Environment | Environment[]>;
      envUpdate(id: string, data: Partial<Environment>): Promise<Environment>;
      envDelete(id: string): Promise<void>;
      envLaunch(id: string, external?: boolean, background?: boolean): Promise<EnvRuntime>;
      envClose(id: string): Promise<EnvRuntime>;
      envRestartProxy(id: string): Promise<EnvRuntime>;
      envStatusAll(): Promise<Record<string, EnvRuntime>>;
      envRegenerateFP(id: string): Promise<Environment>;
      envExport(ids: string[], opts: ExportEnvOptions): Promise<ExportEnvResult | null>;
      envImportPreview(): Promise<ImportPreview | null>;
      envImportApply(token: string, overrides: ImportItemOverride[]): Promise<ImportEnvResult>;
      envImportCancel(token: string): Promise<void>;
      onEnvTransferProgress(cb: (progress: TransferProgress) => void): void;
      // Proxy
      proxySources(): Promise<ProxySource[]>;
      proxyAddSub(url: string, name: string): Promise<ProxySource>;
      proxyPreview(text?: string, name?: string): Promise<SubscriptionPreview | null>;
      proxyDiscard(token: string): Promise<void>;
      proxyImportSelection(token: string, indexes: number[]): Promise<SubscriptionResult>;
      proxyRefreshSource(id: string): Promise<ProxySource>;
      proxyDeleteSource(id: string): Promise<void>;
      proxyUpdateSource(id: string, data: { name?: string; url?: string }): Promise<ProxySource>;
      proxyNodes(sourceId?: string): Promise<ProxyNode[]>;
      proxyMeasure(ids: string[]): Promise<import('./types').MeasurementResult>;
      proxyCancelMeasure(): Promise<void>;
      proxyUpdateNodeYaml(nodeId: string, rawYaml: string): Promise<ProxyNode>;
      // Mihomo
      mihomoStatus(): Promise<{ installed: boolean; version: string | null; dir: string }>;
      mihomoCheckUpdate(): Promise<{ version: string; downloadUrl: string }>;
      mihomoDownload(downloadUrl: string): Promise<void>;
      mihomoUninstall(): Promise<void>;
      onMihomoProgress(cb: (pct: number) => void): void;
      // Scripts
      scriptList(): Promise<Script[]>;
      scriptCreate(name: string, content: string): Promise<Script>;
      scriptUpdate(id: string, data: Partial<Script>): Promise<Script>;
      scriptDelete(id: string): Promise<void>;
      scriptRun(envId: string, content: string): Promise<{ success: boolean; result: unknown }>;
      // Certificates
      certList(): Promise<TrustedCert[]>;
      certImport(): Promise<{
        cert: TrustedCert;
        trustResult: { success: boolean; error?: string };
      } | null>;
      certDelete(id: string): Promise<void>;
      // App
      appVersion(): Promise<string>;
      appCheckUpdate(): Promise<{ latestVersion: string; downloadUrl: string }>;
      // Events
      onEnvStatusUpdate(cb: (envId: string, runtime: EnvRuntime) => void): void;
    };
  }
}

export {};
