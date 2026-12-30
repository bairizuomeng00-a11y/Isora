import { bindSharedContext } from './worker-channel';
import { systemName } from '../shared/client-platform';
import type { WebContents } from 'electron';
import type { FingerprintConfig } from '../types';
import { webLocales, type WebLocales } from '../shared/web-locale';
import { getPlatformVersionForUserAgentData } from './fingerprint';
import { formatDefaultsScript } from './format-defaults';

export type ProtocolCall = (
  name: string,
  args: Record<string, unknown>,
  session?: string,
) => Promise<any>;
export interface TargetInfo {
  type: string;
  browserContextId?: string;
  targetId: string;
  url?: string;
}
export const workerFilter = ['worker', 'service_worker', 'shared_worker', 'iframe'].map((type) => ({
  type,
}));
export const autoAttachChildren = {
  autoAttach: true,
  waitForDebuggerOnStart: true,
  flatten: true,
  filter: workerFilter,
};
export const workerTypes = new Set(['worker', 'shared_worker', 'service_worker']);

export function ownsSharedWorker(context: string | undefined, target: TargetInfo) {
  return (
    !!context &&
    target.browserContextId === context &&
    target.type === 'shared_worker' &&
    !!target.targetId &&
    /^(?:blob:)?https?:\/\//i.test(target.url || '')
  );
}

// These device preferences are already configured by the profile editor.
// Apply them in child realms too, without adding secure-only APIs to HTTP pages.
function childDevicePreferences(
  cores: number,
  memory: number,
  platform: string,
  userAgent: string,
  languages: string[],
) {
  const nav = globalThis.navigator;
  if (!nav) return;
  const prototype = Object.getPrototypeOf(nav);
  if (languages?.length && typeof (globalThis as any).SharedWorkerGlobalScope !== 'undefined') {
    const list = Object.freeze(languages);
    for (const [key, value] of [
      ['language', list[0]],
      ['languages', list],
    ] as const) {
      const desc = Object.getOwnPropertyDescriptor(prototype, key);
      if (desc?.configurable && desc.get)
        Object.defineProperty(prototype, key, { ...desc, get: () => value });
    }
  }
  for (const [name, value] of Object.entries({
    hardwareConcurrency: cores,
    deviceMemory: memory,
    platform,
    userAgent,
    // WorkerNavigator.appVersion can still be derived from the process's
    // original UA, independent of both WorkerNavigator.userAgent and UA-CH.
    appVersion: userAgent?.slice(userAgent.indexOf('/') + 1),
  })) {
    if (typeof value === 'number' ? !Number.isFinite(value) || value <= 0 : !value) continue;
    if (Reflect.get(nav, name) === value) continue;
    const descriptor = Object.getOwnPropertyDescriptor(prototype, name);
    if (!descriptor?.configurable || typeof descriptor.get !== 'function') continue;
    Object.defineProperty(prototype, name, { ...descriptor, get: () => value });
  }
}

// Supply Chromium's native client hints in every execution context.
// Omitting this field resets UA data to the host platform in some workers.
export function clientHints(fp: FingerprintConfig) {
  const platform = systemName(fp.platform);
  const mobile = platform === 'iOS' || platform === 'Android';
  return {
    platform,
    platformVersion: getPlatformVersionForUserAgentData(fp.platform),
    architecture: fp.architecture || (mobile ? 'arm' : 'x86'),
    bitness: '64',
    model: '',
    mobile,
    wow64: false,
  };
}

export function localeSetup(fp: FingerprintConfig, userAgent: string) {
  const preferences = webLocales(fp);
  const formats = formatDefaultsScript(preferences);
  const values = JSON.stringify([
    Number(fp.hardwareConcurrency),
    Number(fp.deviceMemory),
    typeof fp.platform === 'string' ? fp.platform : '',
    userAgent,
    preferences.workerLanguages,
  ]);
  const childScript = formats + '(' + childDevicePreferences.toString() + ')(...' + values + ');';
  return {
    preferences,
    userAgent,
    userAgentMetadata: clientHints(fp),
    timezone: fp.timezone,
    formats,
    childScript,
    platform: fp.platform,
  };
}

export type LocaleSetup = {
  preferences: WebLocales;
  userAgentMetadata: ReturnType<typeof clientHints>;
  userAgent: string;
  timezone: string;
  formats: string;
  childScript: string;
  platform: string;
};

// Service workers start loading only when resumed. Send initialization in order
// without waiting for its result before resuming. Always release a paused target,
// including targets we skip and browsers lacking an optional protocol command.
export async function setChildLocale(
  call: ProtocolCall,
  target: TargetInfo,
  id: string,
  config: LocaleSetup,
  context?: string,
) {
  const jobs: Promise<unknown>[] = [];
  const enqueue = (method: string, params: Record<string, unknown> = {}) => {
    try {
      jobs.push(call(method, params, id).catch(() => undefined));
    } catch {
      /* detached */
    }
  };
  const { preferences: p, userAgent, timezone, childScript, platform } = config;
  try {
    if (
      !target ||
      (context && target.browserContextId && target.browserContextId !== context) ||
      /^(?:chrome(?:-extension)?|devtools|file):/.test(target.url || '')
    )
      return;
    const frame = target.type === 'iframe';
    if (!frame && !workerTypes.has(target.type)) return;
    const shared = target.type === 'shared_worker';
    // A new shared worker can run its first statement before a later command
    // arrives. Queue the complete JS defaults first, without a promise turn.
    if (shared) enqueue('Runtime.evaluate', { expression: childScript, returnByValue: true });
    enqueue('Emulation.setUserAgentOverride', {
      userAgent,
      platform,
      userAgentMetadata: config.userAgentMetadata,
      acceptLanguage: frame ? p.language : p.workerLanguages.join(','),
    });
    // This is already active for targets reusing a renderer. Independent
    // processes (particularly cross-site frames) need their own locale.
    enqueue('Emulation.setLocaleOverride', { locale: p.language });
    if (timezone) enqueue('Emulation.setTimezoneOverride', { timezoneId: timezone });
    if (frame) {
      enqueue('Page.enable');
      enqueue('Page.addScriptToEvaluateOnNewDocument', { source: childScript, runImmediately: true });
    } else if (!shared) {
      enqueue('Runtime.evaluate', { expression: childScript, returnByValue: true });
    }
    if (frame || target.type === 'worker') enqueue('Target.setAutoAttach', autoAttachChildren);
    // A shared worker restarting on an existing CDP session may already be
    // paused by Chromium. Keep it parked until the bootstrap has completed.
    // Never block a service worker: it can require resume to load its own script.
    // Bound the barrier if an agent detaches without acknowledging a command.
    if (frame || shared) {
      let timeout: ReturnType<typeof setTimeout> | undefined;
      await Promise.race([
        Promise.all(jobs),
        new Promise((resolve) => {
          timeout = setTimeout(resolve, shared ? 350 : 1500);
        }),
      ]);
      if (timeout) clearTimeout(timeout);
      jobs.length = 0;
    }
  } finally {
    enqueue('Runtime.runIfWaitingForDebugger');
  }
  await Promise.all(jobs);
}

// A tab's debugger can discover targets outside its own container. Only a
// matching browser context is a valid owner; a URL alone is never sufficient.
export async function configureWebLocales(wc: WebContents, fp: FingerprintConfig, documentScript = '') {
  const debuggerApi = wc.debugger;
  const call: ProtocolCall = async (method, params, id) => debuggerApi.sendCommand(method, params, id);
  const setup = localeSetup(fp, wc.getUserAgent());
  let context: string | undefined;
  let disposed = false;
  let releaseContext: (() => void) | undefined;
  const attached = new Set<string>();
  const attach = (target: TargetInfo) => {
    if (!ownsSharedWorker(context, target) || attached.has(target.targetId)) return;
    attached.add(target.targetId);
    void call('Target.attachToTarget', { targetId: target.targetId, flatten: true }).catch(() => {
      attached.delete(target.targetId);
    });
  };
  const workers = new Map<string, TargetInfo>();
  const message = (_event: unknown, method: string, params: any, sessionId: string) => {
    if (method === 'Target.targetDestroyed') attached.delete(params.targetId);
    if (method === 'Target.detachedFromTarget') {
      const worker = workers.get(params.sessionId);
      if (worker) attached.delete(worker.targetId);
      workers.delete(params.sessionId);
    }
    // Chromium reuses a shared worker agent across reloads. Its replacement
    // runtime waits for a resume on the existing child session, not a new attach.
    if (method === 'Inspector.targetReloadedAfterCrash' && workers.has(sessionId)) {
      void setChildLocale(call, workers.get(sessionId)!, sessionId, setup, context);
    }
    if (method === 'Target.targetCreated' && params.targetInfo) attach(params.targetInfo);
    if (method === 'Target.attachedToTarget' && params.sessionId) {
      void setChildLocale(call, params.targetInfo, params.sessionId, setup, context);
      const type = params.targetInfo?.type;
      if (type === 'shared_worker') attached.add(params.targetInfo.targetId);
      if (type === 'shared_worker' || type === 'service_worker') {
        workers.set(params.sessionId, params.targetInfo);
        void call('Inspector.enable', {}, params.sessionId).catch(() => {});
      }
    }
  };
  debuggerApi.on('message', message);
  const dispose = () => {
    disposed = true;
    releaseContext?.();
    workers.clear();
    attached.clear();
    debuggerApi.off('message', message);
    debuggerApi.off('detach', dispose);
    wc.off('destroyed', dispose);
  };
  debuggerApi.once('detach', dispose);
  wc.once('destroyed', dispose);
  await Promise.all([
    call('Page.enable', {}),
    call('Emulation.setLocaleOverride', { locale: setup.preferences.language }).catch(() => {}),
    call('Target.setAutoAttach', autoAttachChildren),
    call('Page.addScriptToEvaluateOnNewDocument', {
      source: setup.formats + documentScript,
      runImmediately: true,
    }),
    call('Target.getTargetInfo', {})
      .then(async (r) => {
        context = r?.targetInfo?.browserContextId;
        if (disposed || !context) return;
        const owner = bindSharedContext(context, (send, worker, session) =>
          setChildLocale(send, worker, session, setup, context),
        );
        if (owner) {
          releaseContext = owner.release;
          if ((await owner.ready) || disposed) return;
          owner.release();
        }
        // Fallback for stock Electron development launches without the macOS
        // entry point. This path cannot pause a newly discovered shared worker.
        if (!disposed)
          return call('Target.setDiscoverTargets', {
            discover: true,
            filter: [{ type: 'shared_worker' }],
          });
      })
      .catch(() => {}),
  ]);
}

// Stop only active web service workers of this session as its owner closes.
// Keep registrations, Cache Storage, IndexedDB, extension workers and other
// sessions intact. Otherwise the next launch can reuse the previous JS global.
export async function stopWebWorkers(wc?: WebContents) {
  if (!wc || wc.isDestroyed() || !wc.debugger.isAttached()) return;
  const debug = wc.debugger;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const versions = Object.entries(wc.session.serviceWorkers.getAllRunning())
      .filter(([, v]) => /^https?:\/\//i.test(v.scriptUrl))
      .map(([id]) => id);
    if (versions.length === 0) return;
    const stop = async () => {
      await debug.sendCommand('ServiceWorker.enable');
      await Promise.allSettled(
        versions.map((versionId) => debug.sendCommand('ServiceWorker.stopWorker', { versionId })),
      );
    };
    await Promise.race([
      stop(),
      new Promise((resolve) => {
        timer = setTimeout(resolve, 750);
      }),
    ]);
  } catch {
    /* tab or process no longer active */
  } finally {
    if (timer) clearTimeout(timer);
  }
}
