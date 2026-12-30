import { SharedContexts } from './worker-channel';
import type { ProtocolCall } from './web-locale-runtime';
import {
  alignedAgent,
  platformAgents,
  presetPlatform,
  profileForLaunch,
  systemName,
} from '../shared/client-platform';
import { generateFingerprintWithOverride, generateUserAgent } from './fingerprint';
import { describe, it, expect, vi } from 'vitest';
import { createContext, runInContext } from 'node:vm';
import { EventEmitter } from 'node:events';
import { makeEnv } from './env-bundle/fixtures.test-helper';
import {
  configureWebLocales,
  localeSetup,
  ownsSharedWorker,
  setChildLocale,
  stopWebWorkers,
} from './web-locale-runtime';

const fp = {
  ...makeEnv().fingerprint,
  language: 'en-US',
  dateLocale: 'ja-JP',
  numberLocale: 'de-DE',
  workerLanguage: 'it-IT',
  workerFallbacks: ['en-US'],
};
const setup = localeSetup(fp, 'Isora Test');
const worker = {
  type: 'shared_worker',
  targetId: 'fixture',
  browserContextId: 'profile',
  url: 'https://example.org/shared.js',
};
describe('web format defaults in a fresh realm', () => {
  it('uses independent defaults for dates and numbers, preserving site overrides', () => {
    const ctx = createContext({});
    const run = (expression: string) => runInContext(expression, ctx);
    run(setup.formats);
    expect(run('Intl.DateTimeFormat().resolvedOptions().locale')).toBe('ja-JP');
    expect(run('new Intl.NumberFormat().resolvedOptions().locale')).toBe('de-DE');
    expect(run('new Intl.DateTimeFormat([]).resolvedOptions().locale')).toBe('ja-JP');
    expect(run('new Intl.NumberFormat(undefined).resolvedOptions().locale')).toBe('de-DE');
    expect(run('new Intl.DateTimeFormat("fr-FR",{timeZone:"UTC"}).resolvedOptions().timeZone')).toBe(
      'UTC',
    );
    expect(run('new Intl.DateTimeFormat("fr-FR").resolvedOptions().locale')).toBe('fr-FR');
    expect(run('(18765.25).toLocaleString("en-US")')).toBe('18,765.25');
    expect(run('(18765.25).toLocaleString()')).toBe('18.765,25');
    expect(run('9876n.toLocaleString()')).toBe('9.876');
    expect(run('new Date(0).toLocaleString(undefined,{timeZone:"UTC"})')).toBe(
      new Date(0).toLocaleString('ja-JP', { timeZone: 'UTC' }),
    );
    expect(run('new Date(0).toLocaleTimeString("de-DE",{timeZone:"UTC"})')).toBe(
      new Date(0).toLocaleTimeString('de-DE', { timeZone: 'UTC' }),
    );
    expect(run('new Date(0).toLocaleDateString(undefined,{timeZone:"UTC"})')).toBe(
      new Date(0).toLocaleDateString('ja-JP', { timeZone: 'UTC' }),
    );
    expect(() => run('new Intl.NumberFormat("a#!")')).toThrow();
    expect(() => run('new Intl.DateTimeFormat(null)')).toThrow();
  });
  it('keeps constructor identity, subclassing, locale selection and repeated initialization stable', () => {
    const ctx = createContext({});
    const run = (x: string) => runInContext(x, ctx);
    run(setup.formats);
    run('const before=Intl.NumberFormat; class Derived extends Intl.NumberFormat{}');
    run(setup.formats);
    expect(
      run(
        'before===Intl.NumberFormat && (new Derived()) instanceof Derived && (new Intl.NumberFormat()).constructor === Intl.NumberFormat',
      ),
    ).toBe(true);
    expect(run('Intl.NumberFormat.supportedLocalesOf(["fr","ja"]).join(",")')).toBe('fr,ja');
    expect(run('new Intl.DateTimeFormat(["es","fr"]).resolvedOptions().locale')).toBe('es');
    expect(run('Object.getOwnPropertyDescriptor(Intl,"NumberFormat").enumerable')).toBe(false);
  });
});
describe('browser context boundaries and non-blocking setup', () => {
  it('ignores other profiles and extension targets even when the URL matches', () => {
    expect(ownsSharedWorker('profile', worker)).toBe(true);
    expect(ownsSharedWorker(undefined, worker)).toBe(false);
    expect(ownsSharedWorker('profile', { ...worker, browserContextId: 'other' })).toBe(false);
    expect(ownsSharedWorker('profile', { ...worker, url: 'chrome-extension://test/shared.js' })).toBe(
      false,
    );
    expect(ownsSharedWorker('profile', { ...worker, type: 'page' })).toBe(false);
  });
  it('always resumes irrelevant targets without injecting preferences', async () => {
    for (const target of [
      { ...worker, browserContextId: 'other' },
      { ...worker, type: 'page' },
      { ...worker, url: 'chrome-extension://test/x.js' },
    ]) {
      const names: string[] = [];
      await setChildLocale(async (name) => names.push(name), target, 'id', setup, 'profile');
      expect(names).toEqual(['Runtime.runIfWaitingForDebugger']);
    }
  });
  it('resumes on protocol failures and does not wait on a blocked service worker', async () => {
    const names: string[] = [];
    let resolveEvaluation: () => void;
    const evaluation = new Promise<void>((resolve) => {
      resolveEvaluation = resolve;
    });
    const done = setChildLocale(
      async (name, _, id) => {
        expect(id).toBe('id');
        names.push(name);
        if (name === 'Runtime.evaluate') return evaluation;
        if (name !== 'Runtime.runIfWaitingForDebugger') throw Error('optional command unavailable');
      },
      { ...worker, type: 'service_worker' },
      'id',
      setup,
      'profile',
    );
    expect(names.at(-1)).toBe('Runtime.runIfWaitingForDebugger');
    resolveEvaluation!();
    await done;
  });
  it('tracks replacement shared workers and removes listeners on detach', async () => {
    const debug = new EventEmitter() as any,
      wc = new EventEmitter() as any;
    wc.debugger = debug;
    wc.getUserAgent = () => setup.userAgent;
    const calls: string[] = [];
    debug.sendCommand = async (name: string) => {
      calls.push(name);
      return { targetInfo: { browserContextId: 'profile' } };
    };
    await configureWebLocales(wc, fp);
    debug.emit(
      'message',
      {},
      'Target.targetCreated',
      { targetInfo: { ...worker, browserContextId: 'other' } },
      '',
    );
    expect(calls).not.toContain('Target.attachToTarget');
    debug.emit('message', {}, 'Target.targetCreated', { targetInfo: worker }, '');
    debug.emit('message', {}, 'Target.targetCreated', { targetInfo: worker }, '');
    expect(calls.filter((m) => m === 'Target.attachToTarget')).toHaveLength(1);
    debug.emit('message', {}, 'Target.attachedToTarget', { sessionId: 'child', targetInfo: worker }, '');
    debug.emit('message', {}, 'Inspector.targetReloadedAfterCrash', {}, 'child');
    await new Promise<void>((resolve) => setImmediate(resolve));
    expect(calls.filter((m) => m === 'Runtime.runIfWaitingForDebugger')).toHaveLength(2);
    debug.emit('message', {}, 'Target.detachedFromTarget', { sessionId: 'child' }, '');
    debug.emit('message', {}, 'Inspector.targetReloadedAfterCrash', {}, 'child');
    await new Promise<void>((resolve) => setImmediate(resolve));
    expect(calls.filter((m) => m === 'Runtime.runIfWaitingForDebugger')).toHaveLength(2);
    debug.emit('detach');
    expect(debug.listenerCount('message')).toBe(0);
  });
});

describe('closing a container', () => {
  it('stops active web workers by version key without unregistering them or touching extensions', async () => {
    const stopped: string[] = [];
    const debug = {
      isAttached: () => true,
      sendCommand: async (name: string, args?: { versionId: string }) => {
        stopped.push(name + ':' + (args?.versionId ?? ''));
      },
    };
    await stopWebWorkers({
      isDestroyed: () => false,
      debugger: debug,
      session: {
        serviceWorkers: {
          getAllRunning: () => ({
            0: { scriptUrl: 'http://localhost/service-worker.js' },
            4: { scriptUrl: 'https://example.org/sw.js' },
            5: { scriptUrl: 'chrome-extension://sample/background.js' },
          }),
        },
      },
    } as any);
    expect(stopped).toEqual([
      'ServiceWorker.enable:',
      'ServiceWorker.stopWorker:0',
      'ServiceWorker.stopWorker:4',
    ]);
  });
});

describe('shared worker startup', () => {
  it('sends the entire initialization immediately and releases only after confirmation', async () => {
    const names: string[] = [];
    let ready!: () => void;
    const gate = new Promise<void>((r) => {
      ready = r;
    });
    const init = setChildLocale(
      async (m, args) => {
        names.push(m);
        if (m === 'Emulation.setUserAgentOverride')
          expect(args.userAgentMetadata).toEqual(setup.userAgentMetadata);
        if (m === 'Runtime.evaluate') return gate;
      },
      worker,
      'worker',
      setup,
      'profile',
    );
    expect(names[0]).toBe('Runtime.evaluate');
    expect(names[1]).toBe('Emulation.setUserAgentOverride');
    expect(names).toContain('Runtime.evaluate');
    await Promise.resolve();
    expect(names).not.toContain('Runtime.runIfWaitingForDebugger');
    ready();
    await init;
    expect(names.at(-1)).toBe('Runtime.runIfWaitingForDebugger');
  });
  it('always releases if a shared worker never responds', async () => {
    vi.useFakeTimers();
    try {
      const names: string[] = [];
      const init = setChildLocale(
        async (m) => {
          names.push(m);
          if (m === 'Runtime.evaluate') return new Promise(() => {});
          if (m === 'Emulation.setLocaleOverride') throw new Error('unsupported');
        },
        worker,
        'worker',
        setup,
        'profile',
      );
      expect(names).not.toContain('Runtime.runIfWaitingForDebugger');
      await vi.advanceTimersByTimeAsync(400);
      await init;
      expect(names.filter((m) => m === 'Runtime.runIfWaitingForDebugger')).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });
});
describe('platform consistency', () => {
  it.each(['Win32', 'MacIntel', 'Linux x86_64', 'iPhone', 'Linux armv8l'])(
    'generates matching presets for %s',
    (platform) => {
      const { userAgent, fingerprint } = generateFingerprintWithOverride({ platform });
      expect(presetPlatform(userAgent)).toBe(platform);
      const hints = localeSetup(fingerprint, userAgent).userAgentMetadata;
      expect(hints.platform).toBe(systemName(platform));
      expect(hints.mobile).toBe(['iPhone', 'Linux armv8l'].includes(platform));
      expect(presetPlatform(generateUserAgent(platform))).toBe(platform);
      for (const ua of platformAgents(platform)) {
        expect(alignedAgent(ua, platform)).toBe(ua);
        expect(generateFingerprintWithOverride({ userAgent: ua }).fingerprint.platform).toBe(platform);
        for (const target of ['Win32', 'Linux x86_64', 'MacIntel', 'iPhone', 'Linux armv8l'])
          expect(presetPlatform(alignedAgent(ua, target))).toBe(target);
      }
    },
  );
  it('projects a legacy mismatch without editing storage or guessing from custom UA fragments', () => {
    const userAgent = platformAgents('MacIntel')[0];
    const original = Object.freeze({ userAgent, fingerprint: { platform: 'Win32' } });
    const view = profileForLaunch(original);
    expect(view.userAgent).toContain('Windows NT');
    expect(original.userAgent).toBe(userAgent);
    expect(profileForLaunch(view)).toBe(view);
    for (const custom of [userAgent + ' private', 'Isora Test', 'custom (Macintosh)']) {
      expect(alignedAgent(custom, 'Win32')).toBe(custom);
      expect(generateFingerprintWithOverride({ platform: 'Win32', userAgent: custom }).userAgent).toBe(
        custom,
      );
    }
  });
});

describe('browser-level shared worker ownership', () => {
  it('keeps profiles with the same URL and new globals isolated across tab closure', async () => {
    const registry = new SharedContexts();
    const actions: string[] = [];
    const send: ProtocolCall = async (m, _, id) => {
      actions.push(m + ':' + id);
    };
    const one = registry.bind('one', async (_, __, id) => {
      actions.push('first:' + id);
    });
    const sibling = registry.bind('one', async (_, __, id) => {
      actions.push('sibling:' + id);
    });
    const other = registry.bind('two', async (_, __, id) => {
      actions.push('second:' + id);
    });
    const attach = (context: string, id: string, extra: any = {}) =>
      registry.handle(
        'Target.attachedToTarget',
        {
          sessionId: id,
          waitingForDebugger: true,
          targetInfo: { ...worker, browserContextId: context, ...extra },
        },
        undefined,
        send,
      );
    attach('one', 'a');
    attach('two', 'b', { url: 'blob:https://example.org/agent' });
    attach('unknown', 'x');
    attach('one', 'e', { url: 'chrome-extension://example/script.js' });
    attach('one', 'p', { type: 'page' });
    attach('two', 'blank', { url: '' });
    expect(actions).toEqual([
      'Inspector.enable:a',
      'first:a',
      'Inspector.enable:b',
      'second:b',
      'Runtime.runIfWaitingForDebugger:x',
      'Runtime.runIfWaitingForDebugger:e',
      'Runtime.runIfWaitingForDebugger:p',
      'Runtime.runIfWaitingForDebugger:blank',
    ]);
    actions.length = 0;
    one();
    registry.handle('Inspector.targetReloadedAfterCrash', {}, 'a', send);
    registry.handle('Inspector.targetReloadedAfterCrash', {}, 'b', send);
    registry.handle('Target.detachedFromTarget', { sessionId: 'a' }, undefined, send);
    registry.handle('Inspector.targetReloadedAfterCrash', {}, 'a', send);
    sibling();
    other();
    registry.handle('Inspector.targetReloadedAfterCrash', {}, 'b', send);
    attach('one', 'new');
    expect(actions).toEqual([
      'sibling:a',
      'second:b',
      'Runtime.runIfWaitingForDebugger:b',
      'Runtime.runIfWaitingForDebugger:new',
    ]);
  });

  it('releases a paused target when its controller disappears', async () => {
    const registry = new SharedContexts();
    const names: string[] = [];
    registry.bind('profile', async () => {
      throw Error('view closed');
    });
    registry.handle(
      'Target.attachedToTarget',
      { sessionId: 'w', targetInfo: worker, waitingForDebugger: true },
      undefined,
      async (m) => names.push(m),
    );
    await Promise.resolve();
    expect(names).toEqual(['Inspector.enable', 'Runtime.runIfWaitingForDebugger']);
  });
});
