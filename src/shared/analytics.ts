/** No global browsing log. Totals travel with the existing history entry and vanish with it. */
export interface Visit {
  url: string;
  title: string;
  time: number;
  days?: Record<string, number>;
}
export interface Activity {
  id: string;
  workspaceId: string;
  running: boolean;
  viaProxy: boolean;
  tabs: { id: string; url: string }[];
  bookmarks: { url: string }[];
  history: Visit[];
}
export interface SiteSource {
  id: string;
  workspaceId: string;
  visits: number;
  lastAt: number;
  bookmarks: number;
  tabs: string[];
}
export interface SiteSummary {
  host: string;
  visits: number;
  lastAt: number;
  tabs: number;
  bookmarks: number;
  sources: SiteSource[];
}
export type Period = 7 | 30;
export interface DashboardData {
  period: Period;
  timestamp: number;
  containers: number;
  running: number;
  viaProxy: number;
  visits: number;
  tabs: number;
  bookmarks: number;
  timeline: { date: string; visits: number }[];
  sites: SiteSummary[];
}

export function dayKey(t: number) {
  const d = new Date(t);
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0'),
  ].join('-');
}
function daysBefore(time: number, n: number) {
  // Move by local calendar day, including the days when clocks change.
  const d = new Date(time);
  return dayKey(new Date(d.getFullYear(), d.getMonth(), d.getDate() - n, 12).getTime());
}
function counts(v: Visit) {
  if (v.days && typeof v.days === 'object' && !Array.isArray(v.days)) return v.days;
  // Older versions retained only the most recent timestamp for each URL.
  return Number.isFinite(v.time) && v.time > 0 ? { [dayKey(v.time)]: 1 } : {};
}
export function recordVisit(history: Visit[], url: string, title: string, time = Date.now()): Visit[] {
  const old = history.find((v) => v.url === url);
  const days: Record<string, number> = {};
  const today = dayKey(time);
  if (old) {
    const start = daysBefore(time, 29);
    for (const [key, n] of Object.entries(counts(old))) {
      if (
        key >= start &&
        key <= today &&
        /^\d{4}-\d{2}-\d{2}$/.test(key) &&
        Number.isSafeInteger(n) &&
        n > 0
      )
        days[key] = n;
    }
  }
  days[today] = (days[today] || 0) + 1;
  return [{ url, title, time, days }, ...history.filter((v) => v.url !== url)].slice(0, 400);
}
function hostOf(url: string) {
  try {
    const parsed = new URL(url);
    return (parsed.protocol === 'https:' || parsed.protocol === 'http:') &&
      !parsed.username &&
      !parsed.password
      ? parsed.hostname.replace(/\.$/, '')
      : '';
  } catch {
    return '';
  }
}

export function summarize(entries: Activity[], period: Period, now = Date.now()): DashboardData {
  const timeline = Array.from({ length: period }, (_, i) => ({
    date: daysBefore(now, period - i - 1),
    visits: 0,
  }));
  const day = new Map(timeline.map((d) => [d.date, d]));
  const sites = new Map<string, SiteSummary>();
  const out: DashboardData = {
    period,
    timestamp: now,
    containers: entries.length,
    running: 0,
    viaProxy: 0,
    visits: 0,
    tabs: 0,
    bookmarks: 0,
    timeline,
    sites: [],
  };
  for (const env of entries) {
    if (env.running) out.running++;
    if (env.viaProxy) out.viaProxy++;
    const seen = new Map<string, SiteSource>();
    function add(host: string) {
      let site = sites.get(host);
      if (!site) {
        site = { host, visits: 0, lastAt: 0, tabs: 0, bookmarks: 0, sources: [] };
        sites.set(host, site);
      }
      let source = seen.get(host);
      if (!source) {
        source = { id: env.id, workspaceId: env.workspaceId, visits: 0, lastAt: 0, bookmarks: 0, tabs: [] };
        seen.set(host, source);
        site.sources.push(source);
      }
      return { site, source };
    }
    for (const item of env.history) {
      const host = hostOf(item.url);
      if (!host) continue;
      let n = 0;
      for (const [key, value] of Object.entries(counts(item))) {
        const bucket = day.get(key);
        if (bucket && Number.isSafeInteger(value) && value > 0) {
          n += value;
          bucket.visits += value;
        }
      }
      if (!n) continue;
      const { site, source } = add(host);
      if (Number.isFinite(item.time) && item.time <= now) {
        site.lastAt = Math.max(item.time, site.lastAt);
        source.lastAt = Math.max(item.time, source.lastAt);
      }
      source.visits += n;
      site.visits += n;
      out.visits += n;
    }
    for (const item of env.bookmarks) {
      const host = hostOf(item.url);
      if (!host) continue;
      const { site, source } = add(host);
      site.bookmarks++;
      source.bookmarks++;
      out.bookmarks++;
    }
    for (const item of env.tabs) {
      const host = hostOf(item.url);
      if (!host) continue;
      const { site, source } = add(host);
      site.tabs++;
      source.tabs.push(item.id);
      out.tabs++;
    }
  }
  out.sites = [...sites.values()].sort(
    (a, b) => b.visits - a.visits || b.lastAt - a.lastAt || b.tabs - a.tabs || a.host.localeCompare(b.host),
  );
  return out;
}
