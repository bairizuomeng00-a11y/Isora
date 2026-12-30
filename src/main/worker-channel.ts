// Chromium's page-level auto-attach does not pause a new SharedWorker. Register
// just that target type on the app's private browser pipe. The renderer has no
// IPC route to this file. No HTTP server, port file or WebSocket is created.
import { fstatSync } from 'node:fs';
import { Socket } from 'node:net';
import type { ProtocolCall, TargetInfo } from './web-locale-runtime';

type StartWorker = (send: ProtocolCall, worker: TargetInfo, session: string) => Promise<void>;
type Owner = { start: StartWorker };
type Worker = { info: TargetInfo; context: string };
export class SharedContexts {
  private readonly owners = new Map<string, Set<Owner>>();
  private readonly workers = new Map<string, Worker>();

  bind(context: string, start: StartWorker) {
    const owner = { start };
    let entries = this.owners.get(context);
    if (!entries) this.owners.set(context, (entries = new Set()));
    entries.add(owner);
    return () => {
      entries.delete(owner);
      if (!entries.size && entries === this.owners.get(context)) this.owners.delete(context);
    };
  }

  handle(method: string, params: any, parentSession: string | undefined, send: ProtocolCall) {
    if (method === 'Target.detachedFromTarget') {
      this.workers.delete(params.sessionId);
      return;
    }
    const attached = method === 'Target.attachedToTarget';
    if (!attached && method !== 'Inspector.targetReloadedAfterCrash') return;
    const id: string = attached ? params.sessionId : parentSession;
    if (!id) return;
    const existing = this.workers.get(id);
    if (!attached && !existing) return;
    const info: TargetInfo | undefined = attached ? params.targetInfo : existing?.info;
    const context = info?.browserContextId;
    const owner = context && this.owners.get(context)?.values().next().value;
    // Even an unrelated or extension worker must be allowed to proceed.
    const release = () => send('Runtime.runIfWaitingForDebugger', {}, id).catch(() => {});
    if (
      !context ||
      !owner ||
      info?.type !== 'shared_worker' ||
      !info.targetId ||
      !/^(?:blob:)?https?:\/\//i.test(info.url || '')
    ) {
      if (!attached || params.waitingForDebugger) void release();
      return;
    }
    if (attached) {
      this.workers.set(id, { context, info });
      // A reload can replace the worker global on the same agent/session.
      void send('Inspector.enable', {}, id).catch(() => {});
    }
    void owner.start(send, info, id).catch(release);
  }
}

const contexts = new SharedContexts();
let enabled: Promise<boolean> | undefined;

export function sharedStartupReady() {
  return enabled ?? Promise.resolve(false);
}

export function bindSharedContext(context: string, start: StartWorker) {
  if (!enabled || !context) return;
  return { release: contexts.bind(context, start), ready: enabled };
}

export function initializeWorkerChannel(commandLine: { appendSwitch(key: string): void }) {
  const raw = process.env.ISORA_INTERNAL_WORKERS;
  delete process.env.ISORA_INTERNAL_WORKERS;
  const match = /^(\d+):(\d+):(\d+)$/.exec(raw || '');
  if (!match || Number(match[1]) !== process.pid || enabled) return;
  const read = Number(match[2]),
    write = Number(match[3]);
  if (read <= 4 || write <= 4 || read === write) return;
  let input: Socket, output: Socket;
  try {
    if (![3, 4, read, write].every((n) => fstatSync(n).isFIFO())) return;
    input = new Socket({ fd: read, readable: true, writable: false });
    output = new Socket({ fd: write, readable: false, writable: true });
  } catch {
    return;
  }
  commandLine.appendSwitch('remote-debugging-pipe');
  input.unref();
  output.unref();
  type Reply = (value?: unknown, error?: boolean) => void;
  const pending = new Map<number, Reply>();
  let next = 0,
    rest = '',
    closed = false;
  const stop = () => {
    if (closed) return;
    closed = true;
    for (const respond of pending.values()) respond(undefined, true);
    pending.clear();
    enabled = Promise.resolve(false);
  };
  const send: ProtocolCall = (method, params, sessionId) =>
    new Promise((resolve, reject) => {
      if (closed) return reject(new Error('Worker channel unavailable'));
      const id = ++next;
      const timer = setTimeout(() => pending.get(id)?.(undefined, true), 3000);
      timer.unref();
      pending.set(id, (value, error) => {
        clearTimeout(timer);
        pending.delete(id);
        if (error) reject(new Error('Worker command unavailable'));
        else resolve(value);
      });
      output.write(JSON.stringify({ method, id, params, sessionId }) + '\0');
    });
  for (const socket of [input, output]) {
    socket.once('error', stop);
    socket.once('close', stop);
  }
  input.setEncoding('utf8');
  input.on('data', (data: string) => {
    // A read may contain a partial record, multiple records or a split UTF-8
    // sequence. setEncoding handles the UTF-8 boundaries.
    const records = (rest + data).split('\0');
    rest = records.pop()!;
    for (const record of records) {
      if (!record) continue;
      let message;
      try {
        message = JSON.parse(record);
      } catch {
        continue;
      }
      if (message.id) pending.get(message.id)?.(message.result, !!message.error);
      else contexts.handle(message.method, message.params || {}, message.sessionId, send);
    }
  });
  enabled = send('Target.setAutoAttach', {
    autoAttach: true,
    flatten: true,
    waitForDebuggerOnStart: true,
    filter: [{ type: 'shared_worker' }, { exclude: true }],
  }).then(
    () => true,
    () => false,
  );
}
