import { tr } from './i18n';
import { GithubNetworkError } from './github';
export const startupRetry = 60 * 1000;
export const interval = 3 * 24 * 60 * 60 * 1000;
export const retryInterval = 6 * 60 * 60 * 1000;
export type Release = { version: string; downloadUrl: string };
export interface UpdateState {
  checking: boolean;
  version?: string;
  checkedAt?: number;
  failed?: boolean;
  retrySoon?: boolean;
}

export function stableVersion(value?: string) {
  const match = /^v?(\d+)\.(\d+)\.(\d+)$/i.exec(value || '');
  return match?.slice(1).map(Number);
}
export function newer(latest?: string, installed?: string) {
  const a = stableVersion(latest),
    b = stableVersion(installed);
  if (!a || !b) return false;
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i];
  return false;
}

/** One in-flight request is shared by automatic checks and the manual button. */
export class UpdateMonitor {
  state: UpdateState = { checking: false };
  private pending?: Promise<Release>;
  private timer?: ReturnType<typeof setTimeout>;
  private due = 0;
  private enabled = false;
  private usedQuickRetry = false;
  constructor(
    private fetch: () => Promise<Release>,
    private notify: (s: UpdateState) => void,
  ) {}
  start(cache?: Partial<UpdateState>) {
    if (this.enabled) return;
    this.enabled = true;
    if (stableVersion(cache?.version) && Number.isFinite(cache?.checkedAt))
      this.state = { checking: false, version: cache.version, checkedAt: cache.checkedAt };
    this.wake();
  }
  stop() {
    this.enabled = false;
    clearTimeout(this.timer);
  }
  wake() {
    if (!this.enabled || this.pending) return;
    clearTimeout(this.timer);
    const wait = this.due - Date.now();
    if (wait <= 0 || wait > interval) void this.check().catch(() => {});
    else this.timer = setTimeout(() => this.wake(), wait);
  }
  check() {
    if (this.pending) return this.pending;
    clearTimeout(this.timer);
    this.state = { ...this.state, checking: true, failed: false, retrySoon: false };
    this.notify(this.state);
    this.pending = Promise.resolve()
      .then(this.fetch)
      .then((r) => {
        if (!stableVersion(r.version)) throw Error(tr('无法识别 Mihomo 稳定版本'));
        this.state = { version: r.version, checkedAt: Date.now(), checking: false };
        this.usedQuickRetry = false;
        this.due = Date.now() + interval;
        return r;
      })
      .catch((err) => {
        const retrySoon = err instanceof GithubNetworkError && !this.usedQuickRetry;
        if (retrySoon) this.usedQuickRetry = true;
        this.state = { ...this.state, checking: false, failed: true, retrySoon };
        this.due = Date.now() + (retrySoon ? startupRetry : retryInterval);
        throw err;
      })
      .finally(() => {
        this.pending = undefined;
        if (this.enabled) this.notify(this.state);
        this.wake();
      });
    return this.pending;
  }
}
