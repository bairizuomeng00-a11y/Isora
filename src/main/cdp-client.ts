import { autoAttachChildren, localeSetup, setChildLocale, workerTypes } from './web-locale-runtime';
import { tr } from '../shared/i18n';
import WebSocket from 'ws';
import http from 'node:http';
import type { FingerprintConfig } from '../types';
import { buildFingerprintScript } from './fingerprint';
import { ProxyFailureWatcher, type WatcherHooks } from './proxy-guard/failure-watcher';

interface CdpMessage {
  id?: number;
  method?: string;
  params?: unknown;
  result?: unknown;
  error?: { code: number; message: string };
  sessionId?: string;
}

interface CdpTargetInfo {
  targetId: string;
  type: string;
  url?: string;
}

interface PendingCmd {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
  timer: NodeJS.Timeout;
}

export class CdpClient {
  private ws: WebSocket | null = null;
  private cmdId = 0;
  private pending = new Map<number, PendingCmd>();
  private pageSessions: string[] = [];
  private pages = new Map<string, { id: string; ready: Promise<void> }>();
  private workers = new Map<string, CdpTargetInfo>();
  private failureWatcher: ProxyFailureWatcher | null;

  constructor(
    private debugPort: number,
    private fingerprint: FingerprintConfig,
    private userAgent: string,
    failureHooks?: WatcherHooks,
  ) {
    this.failureWatcher = failureHooks
      ? new ProxyFailureWatcher(
          (method, params, sessionId) => this.send(method, params, sessionId),
          failureHooks,
        )
      : null;
  }

  async connect(homePage?: string): Promise<void> {
    const url = await this.getWebSocketUrl();
    return new Promise((resolve, reject) => {
      this.ws = new WebSocket(url);
      this.ws.on('open', async () => {
        try {
          await this.startSession(homePage);
          resolve();
        } catch (e) {
          reject(e);
        }
      });
      this.ws.on('message', (data) => {
        try {
          this.handleMessage(JSON.parse(data.toString()) as CdpMessage);
        } catch {
          /* ignore parse errors */
        }
      });
      this.ws.on('error', reject);
      this.ws.on('close', () => {
        this.pending.forEach((p) => {
          clearTimeout(p.timer);
          p.reject(new Error('WebSocket closed'));
        });
        this.pending.clear();
      });
    });
  }

  private getWebSocketUrl(): Promise<string> {
    return new Promise((resolve, reject) => {
      const req = http.get(`http://127.0.0.1:${this.debugPort}/json/version`, (res) => {
        let data = '';
        res.on('data', (c) => {
          data += c;
        });
        res.on('end', () => {
          try {
            const info = JSON.parse(data) as { webSocketDebuggerUrl: string };
            resolve(info.webSocketDebuggerUrl);
          } catch (e) {
            reject(e);
          }
        });
      });
      req.on('error', reject);
      req.setTimeout(3000, () => {
        req.destroy();
        reject(new Error('DevTools HTTP timeout'));
      });
    });
  }

  private async startSession(homePage?: string): Promise<void> {
    await this.send('Target.setAutoAttach', {
      autoAttach: true,
      waitForDebuggerOnStart: true,
      flatten: true,
      filter: [{ type: 'page' }, { type: 'service_worker' }, { type: 'shared_worker' }],
    });
    // Auto-attachment can arrive before getTargets. Use the same promise for
    // both paths, so a caller can navigate only once the tab is initialized.
    const result = (await this.send('Target.getTargets', {})) as { targetInfos?: CdpTargetInfo[] };
    const targets = (result.targetInfos || []).filter(
      (t) => t.type === 'page' && !/^(?:chrome-extension|devtools):/.test(t.url || ''),
    );
    for (const target of targets) {
      let page = this.pages.get(target.targetId);
      if (!page) {
        const { sessionId } = (await this.send('Target.attachToTarget', {
          targetId: target.targetId,
          flatten: true,
        })) as { sessionId: string };
        page = this.trackPage(target, sessionId);
      }
      await page.ready;
    }
    if (homePage && /^https?:\/\//i.test(homePage)) {
      const blank = targets.find((t) => t.url === 'about:blank');
      const page = blank && this.pages.get(blank.targetId);
      if (page) {
        // Leave any page the user has already opened untouched.
        const info = (await this.send('Target.getTargetInfo', { targetId: blank.targetId })) as {
          targetInfo: CdpTargetInfo;
        };
        if (info.targetInfo.url === 'about:blank')
          await this.send('Page.navigate', { url: homePage }, page.id);
      }
    }
  }

  private trackPage(target: CdpTargetInfo, sessionId: string) {
    const current = this.pages.get(target.targetId);
    if (current) {
      if (current.id !== sessionId) {
        void this.send('Runtime.runIfWaitingForDebugger', {}, sessionId).catch(() => {});
        void this.send('Target.detachFromTarget', { sessionId }).catch(() => {});
      }
      return current;
    }
    this.pageSessions.push(sessionId);
    this.failureWatcher?.attach(sessionId, target.targetId);
    const ready = this.applyFingerprint(sessionId).finally(async () => {
      await this.send('Runtime.runIfWaitingForDebugger', {}, sessionId).catch(() => {});
    });
    void ready.catch(() => {
      /* target may close while initializing */
    });
    const page = { id: sessionId, ready };
    this.pages.set(target.targetId, page);
    return page;
  }

  private configureChild(target: CdpTargetInfo, sessionId: string) {
    return setChildLocale(
      (m, p, id) => this.send(m, p, id),
      target,
      sessionId,
      localeSetup(this.fingerprint, this.userAgent),
    );
  }

  private handleMessage(msg: CdpMessage): void {
    if (msg.id !== undefined) {
      const pending = this.pending.get(msg.id);
      if (pending) {
        clearTimeout(pending.timer);
        this.pending.delete(msg.id);
        if (msg.error) {
          pending.reject(new Error(msg.error.message));
        } else {
          pending.resolve(msg.result);
        }
      }
    } else if (msg.method === 'Inspector.targetReloadedAfterCrash' && msg.sessionId) {
      const target = this.workers.get(msg.sessionId);
      if (target) void this.configureChild(target, msg.sessionId);
    } else if (msg.method === 'Target.attachedToTarget') {
      const { sessionId, targetInfo } = msg.params as { sessionId: string; targetInfo: CdpTargetInfo };
      if (targetInfo?.type === 'page' && !/^(?:chrome-extension|devtools):/.test(targetInfo.url || '')) {
        this.trackPage(targetInfo, sessionId);
      } else if (workerTypes.has(targetInfo?.type) || targetInfo?.type === 'iframe') {
        if (
          (targetInfo.type === 'shared_worker' || targetInfo.type === 'service_worker') &&
          !/^(?:chrome(?:-extension)?|devtools):/.test(targetInfo.url || '')
        ) {
          this.workers.set(sessionId, targetInfo);
          void this.send('Inspector.enable', {}, sessionId).catch(() => {});
        }
        void this.configureChild(targetInfo, sessionId);
      } else {
        void this.send('Runtime.runIfWaitingForDebugger', {}, sessionId).catch(() => {});
      }
    } else if (msg.method === 'Target.detachedFromTarget') {
      const { sessionId } = msg.params as { sessionId: string };
      this.pageSessions = this.pageSessions.filter((s) => s !== sessionId);
      this.workers.delete(sessionId);
      for (const [targetId, page] of this.pages) if (page.id === sessionId) this.pages.delete(targetId);
      this.failureWatcher?.detach(sessionId);
    } else if (msg.method) {
      this.failureWatcher?.handleEvent(
        msg.method,
        (msg.params ?? {}) as Record<string, unknown>,
        msg.sessionId,
      );
    }
  }

  private send(method: string, params: unknown = {}, sessionId?: string): Promise<unknown> {
    return new Promise((resolve, reject) => {
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
        return reject(new Error('WebSocket not connected'));
      }
      const id = ++this.cmdId;
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`CDP timeout: ${method}`));
      }, 10000);
      this.pending.set(id, { resolve, reject, timer });
      const msg: CdpMessage = { id, method, params };
      if (sessionId) msg.sessionId = sessionId;
      this.ws.send(JSON.stringify(msg));
    });
  }

  private async applyFingerprint(sessionId: string): Promise<void> {
    const fp = this.fingerprint;
    const send = (method: string, params: unknown) =>
      this.send(method, params, sessionId).catch(() => {
        /* best-effort */
      });
    const locales = localeSetup(fp, this.userAgent);
    const scriptSource = locales.formats + buildFingerprintScript(fp, this.userAgent);

    const isMobile = locales.userAgentMetadata.mobile;
    await send('Runtime.enable', {});
    await send('Page.enable', {});
    await send('Network.enable', {});
    await send('Emulation.setLocaleOverride', { locale: locales.preferences.language });
    await send('Target.setAutoAttach', autoAttachChildren);
    await send('Emulation.setUserAgentOverride', {
      userAgent: this.userAgent,
      acceptLanguage: locales.preferences.language,
      platform: fp.platform ?? 'Win32',
      userAgentMetadata: locales.userAgentMetadata,
    });
    // 通过 CDP 在浏览器层覆盖 screen.width / screen.height / devicePixelRatio
    // dontSetVisibleSize:true 保证不改变 Electron 窗口实际尺寸
    await send('Emulation.setDeviceMetricsOverride', {
      width: fp.screenWidth,
      height: fp.screenHeight,
      deviceScaleFactor: fp.devicePixelRatio ?? 1,
      mobile: isMobile,
      screenWidth: fp.screenWidth,
      screenHeight: fp.screenHeight,
      dontSetVisibleSize: true,
    });
    await send('Emulation.setTimezoneOverride', { timezoneId: fp.timezone });
    await send('Emulation.setGeolocationOverride', {
      latitude: fp.latitude,
      longitude: fp.longitude,
      accuracy: 10,
    });
    await send('Network.setExtraHTTPHeaders', {
      headers: { 'Accept-Language': locales.preferences.language },
    });
    await send('Page.addScriptToEvaluateOnNewDocument', {
      source: scriptSource,
      runImmediately: true,
    });
  }

  async runScript(expression: string): Promise<{ result: unknown; exceptionMessage?: string }> {
    const sessionId = this.pageSessions[this.pageSessions.length - 1];
    if (!sessionId) {
      throw new Error(tr('没有可用的页面会话，请确认 Chrome 已打开页面'));
    }
    const raw = (await this.send(
      'Runtime.evaluate',
      {
        expression,
        returnByValue: true,
        awaitPromise: true,
        userGesture: true,
      },
      sessionId,
    )) as {
      result: { type: string; value?: unknown; description?: string };
      exceptionDetails?: { text: string; exception?: { description?: string } };
    };

    if (raw.exceptionDetails) {
      const msg =
        raw.exceptionDetails.exception?.description ??
        raw.exceptionDetails.text ??
        'Script threw an exception';
      throw new Error(msg);
    }

    return { result: raw.result.value ?? raw.result.description ?? null };
  }

  close(): void {
    this.pending.forEach((p) => {
      clearTimeout(p.timer);
      p.reject(new Error('Client closed'));
    });
    this.pending.clear();
    this.pages.clear();
    this.workers.clear();
    this.pageSessions = [];
    this.ws?.close();
    this.ws = null;
  }
}
