import { it, describe, beforeEach, afterEach, vi, expect } from 'vitest';
import { newer, UpdateMonitor, interval, retryInterval, startupRetry } from './core-update';
import { GithubNetworkError } from './github';
const release = { version: 'v1.20.1', downloadUrl: 'https://example.invalid/qa' };
describe('Mihomo update reminder', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 1, 1));
  });
  afterEach(() => vi.useRealTimers());
  it.each([
    ['v1.19.36', 'v1.19.9', true],
    ['v1.20.0', '1.19.36', true],
    ['2.0.0', 'v1.21.0', true],
    ['v1.19.36', 'v1.19.36', false],
    ['v1.19.36', 'v1.21.1', false],
    ['v1.19.36', undefined, false],
    ['v1.20.1-alpha', 'v1.19.36', false],
  ])('compares %s with %s numerically', (a, b, expected) =>
    expect(newer(a as string, b as string)).toBe(expected),
  );
  it('checks on launch even if recently cached, coalesces manual requests and checks again after 72 hours', async () => {
    const query = vi.fn(async () => release);
    const m = new UpdateMonitor(query, vi.fn());
    m.start({ version: 'v1.20.0', checkedAt: Date.now() });
    expect(m.state.version).toBe('v1.20.0');
    const p = m.check();
    expect(m.check()).toBe(p);
    await p;
    expect(query).toHaveBeenCalledTimes(1);
    expect(m.state).toMatchObject({ version: release.version, checking: false });
    await vi.advanceTimersByTimeAsync(interval - 1000);
    expect(query).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1000);
    expect(query).toHaveBeenCalledTimes(2);
    m.stop();
    await vi.advanceTimersByTimeAsync(interval * 2);
    expect(query).toHaveBeenCalledTimes(2);
  });
  it('checks immediately when waking from a long sleep', async () => {
    const query = vi.fn(async () => release);
    const m = new UpdateMonitor(query, vi.fn());
    m.start();
    await m.check();
    vi.setSystemTime(Date.now() + interval + 2000);
    m.wake();
    await vi.advanceTimersByTimeAsync(10);
    expect(query).toHaveBeenCalledTimes(2);
    m.stop();
  });
  it('gives a late-starting proxy one early retry before returning to backoff', async () => {
    const query = vi
      .fn(async () => release)
      .mockRejectedValueOnce(new GithubNetworkError())
      .mockRejectedValueOnce(new GithubNetworkError());
    const m = new UpdateMonitor(query, vi.fn());
    m.start({ version: 'v1.20.0', checkedAt: Date.now() - 1 });
    await vi.advanceTimersByTimeAsync(1);
    expect(m.state).toMatchObject({ failed: true, retrySoon: true, version: 'v1.20.0' });
    await vi.advanceTimersByTimeAsync(startupRetry - 2);
    expect(query).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(query).toHaveBeenCalledTimes(2);
    expect(m.state.retrySoon).toBe(false);
    await vi.advanceTimersByTimeAsync(retryInterval);
    expect(query).toHaveBeenCalledTimes(3);
    expect(m.state.version).toBe(release.version);
    expect(m.state.failed).toBeFalsy();
    m.stop();
  });
  it('keeps the previous official version if offline and retries after six hours', async () => {
    const query = vi.fn(async () => release).mockRejectedValueOnce(Error('offline'));
    const m = new UpdateMonitor(query, vi.fn());
    m.start({ version: 'v1.20.0', checkedAt: Date.now() - 100 });
    await vi.advanceTimersByTimeAsync(1);
    expect(m.state).toMatchObject({ version: 'v1.20.0', failed: true, checking: false });
    await vi.advanceTimersByTimeAsync(retryInterval);
    expect(query).toHaveBeenCalledTimes(2);
    expect(m.state.version).toBe(release.version);
    expect(m.state.failed).toBeFalsy();
    m.stop();
  });
});
