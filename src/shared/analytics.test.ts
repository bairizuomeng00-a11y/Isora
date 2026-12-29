import { describe, it, expect } from 'vitest';
import { dayKey, recordVisit, summarize, type Activity, type Visit } from './analytics';
const day = (offset = 0) => new Date(2026, 0, 3 + offset, 12).getTime();
const url = 'https://EXAMPLE.com/hidden?test=secret#token';
const item = (i: number, link = url): Visit => ({ url: link, title: 'QA private', time: day(i) });
const entry = (partial: Partial<Activity> = {}): Activity => ({
  id: 'a',
  workspaceId: 'demo',
  running: false,
  viaProxy: false,
  bookmarks: [],
  tabs: [],
  history: [],
  ...partial,
});
describe('local website statistics', () => {
  it('counts a legacy timestamp once, not as a separate aggregate log', () => {
    const d = summarize([entry({ history: [item(-2)] })], 7, day());
    expect(d.visits).toBe(1);
    expect(d.timeline.map((t) => t.visits)).toEqual([0, 0, 0, 0, 1, 0, 0]);
    expect(d.sites[0].host).toBe('example.com');
    expect(JSON.stringify(d)).not.toMatch(/secret|hidden|QA private|#token/);
  });
  it('accumulates successful loads by local date, even when the history UI deduplicates addresses', () => {
    const first = recordVisit([item(-1)], url, 'next', day());
    const list = recordVisit(first, url, 'again', day());
    expect(list).toHaveLength(1);
    expect(list[0].days).toEqual({ [dayKey(day(-1))]: 1, [dayKey(day())]: 2 });
    const d = summarize([entry({ history: list })], 7, day());
    expect(d.visits).toBe(3);
    expect(d.sites[0].lastAt).toBe(day());
    expect(d.timeline.map((t) => t.visits)).toEqual([0, 0, 0, 0, 0, 1, 2]);
    expect(summarize([entry({ history: [] })], 7, day()).visits).toBe(0);
  });
  it('treats local date boundaries as inclusive across a calendar year', () => {
    const history = [item(-30), item(-29), item(-7), item(-6), item(0), item(1)];
    expect(summarize([entry({ history })], 7, day()).visits).toBe(2);
    const d = summarize([entry({ history })], 30, day());
    expect(d.visits).toBe(4);
    expect(d.timeline[0].date).toBe('2025-12-05');
    expect(d.timeline.at(-1)?.date).toBe('2026-01-03');
    expect(recordVisit([item(-30)], url, 'now', day())[0].days).toEqual({ '2026-01-03': 1 });
  });
  it('limits history to the most recent 400 unique addresses', () => {
    const history = Array.from({ length: 400 }, (_, n) => item(-1, url + n));
    const next = recordVisit(history, url, 'newest', day());
    expect(next[0].title).toBe('newest');
    expect(next).toHaveLength(400);
    expect(next.at(-1)?.url).toBe(url + 398);
  });
  it('groups hostnames across folders, retaining only container and tab IDs', () => {
    const a = entry({
      history: [item(-2), item(-1, 'http://example.com:8080/b')],
      tabs: [{ id: 't', url }],
      running: true,
      viaProxy: true,
    });
    const b = entry({ id: 'b', workspaceId: '2', history: [item(0)], bookmarks: [{ url }] });
    const d = summarize([a, b], 7, day());
    expect(d).toMatchObject({ running: 1, containers: 2, visits: 3, viaProxy: 1, bookmarks: 1, tabs: 1 });
    expect(d.sites).toHaveLength(1);
    expect(d.sites[0].sources).toEqual([
      { id: 'a', workspaceId: 'demo', lastAt: day(-1), tabs: ['t'], visits: 2, bookmarks: 0 },
      { id: 'b', workspaceId: '2', lastAt: day(0), tabs: [], visits: 1, bookmarks: 1 },
    ]);
  });
  it('treats open tabs and bookmarks as current state even without history', () => {
    const d = summarize(
      [
        entry({
          tabs: [{ id: 'tab', url }],
          bookmarks: [{ url: 'https://read.test' }],
          history: [item(-9, 'https://old.test')],
        }),
      ],
      7,
      day(),
    );
    expect(d.sites.map((x) => x.host)).toEqual(['example.com', 'read.test']);
    expect(d.visits).toBe(0);
    expect(d.bookmarks).toBe(1);
    expect(d.tabs).toBe(1);
  });
  it('does not expose internal pages, credentials, malformed URLs or poisoned counters', () => {
    const invalid = [
      '',
      'file:///path',
      'chrome-extension://abcd',
      'https://user:pass@host.test',
      'about:blank',
      'not-a-url',
    ];
    const e = entry({
      tabs: invalid.map((url) => ({ id: 't', url })),
      history: [...invalid.map((u) => item(-1, u)), { ...item(0), days: { '2026-01-03': -Infinity } }],
      bookmarks: invalid.map((url) => ({ url })),
    });
    expect(summarize([e], 7, day()).sites).toEqual([]);
  });
  it('keeps the empty library free of sample data', () => {
    const d = summarize([], 30, day());
    expect(d.timeline).toHaveLength(30);
    expect(d.timeline.every((x) => x.visits === 0)).toBe(true);
    expect(d.sites).toHaveLength(0);
  });
});
