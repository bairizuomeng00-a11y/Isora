import { listSeparator, tr, uiLocale } from '../shared/i18n';
import { useEffect, useMemo, useState } from 'react';
import {
  Globe2,
  MousePointerClick,
  PanelsTopLeft,
  Bookmark,
  ChevronRight,
  ArrowDown,
  Info,
  ChartNoAxesCombined,
  ArrowUpRight,
  RefreshCw,
  SearchX,
  LoaderCircle,
  Plus,
} from 'lucide-react';
import {
  api,
  cmd,
  useApp,
  Header,
  Select,
  Tabs,
  Button,
  Dialog,
  Site,
  Icon,
  Empty,
  SearchBox,
  time,
  ContainerName,
  cover,
  error,
} from './common';
import type { DashboardData, SiteSummary, Period, SiteSource } from '../shared/analytics';
import type { Workspace } from '../shared/workspaces';

const fmt = (v: number) => v.toLocaleString(uiLocale());
const label = (v: string) => v.slice(5).replace('-', '/');
const scopeOptions = () => [
  ['current', tr('当前空间')],
  ['all', tr('所有空间')],
];
const filterOptions = () => [
  ['all', tr('全部')],
  ['tabs', tr('浏览中')],
  ['bookmarks', tr('已收藏')],
];

function OverviewMetrics({ data }: { data: DashboardData }) {
  const metrics = [
    [
      Globe2,
      tr('网站'),
      data.sites.length,
      tr('所选时段内访问过的网站，以及当前标签和书签中的网站，按主机名去重。'),
    ],
    [
      MousePointerClick,
      tr('访问次数'),
      data.visits,
      tr('所选时段内，当前保留的访问记录中成功加载网页的次数。'),
    ],
    [
      PanelsTopLeft,
      tr('网页标签'),
      data.tabs,
      tr('应用内浏览器里当前打开的网页，不含起始页和扩展页面。'),
    ],
    [Bookmark, tr('书签'), data.bookmarks, tr('所有选中容器目前保存的网页书签总数。')],
  ] as const;
  return (
    <div className="metric-strip">
      {metrics.map(([I, name, n, hint]) => (
        <div key={name} className="metric" title={hint}>
          <span className="row">
            <I size={15} />
            {name}
          </span>
          <strong data-metric={name}>{fmt(n)}</strong>
        </div>
      ))}
    </div>
  );
}
function Trend({ data }: { data: DashboardData }) {
  const a = useApp(),
    [hover, set] = useState<number | null>(null);
  const list = data.timeline,
    count = list.length;
  const maximum = Math.max(...list.map((i) => i.visits), 3);
  const step = Math.ceil(maximum / 3);
  const series = list.map((d, i) => ({
    x: (i / (count - 1)) * 100,
    y: 100 - (d.visits / (step * 3)) * 100,
    ...d,
  }));
  const path = series.map((d, i) => (i ? 'L' : 'M') + d.x + ',' + d.y).join(' ');
  const active = hover === null ? undefined : series[hover];
  return (
    <section className="trend dash-panel">
      <div className="row chart-title">
        <h3 className="fill">{tr('访问趋势')}</h3>
        {active ? (
          <span className="chart-amount">
            {tr('{0}　{1} 次', label(active.date), fmt(active.visits))}
          </span>
        ) : (
          <small>{tr('近 {0} 天', data.period)}</small>
        )}
      </div>
      {data.visits === 0 ? (
        <div className="trend-empty">
          <ChartNoAxesCombined size={22} />
          <span>
            {a.config.history === false ? tr('已暂停记录新的访问') : tr('这段时间还没有访问记录')}
          </span>
          {a.config.history === false && (
            <button className="tinted" onClick={() => a.go('settings')}>
              {tr('前往设置')}
            </button>
          )}
        </div>
      ) : (
        <div className="chart-wrap" role="group" aria-label={tr('每天的访问次数')}>
          <div className="y-labels">
            {[3, 2, 1, 0].map((v) => (
              <span key={v}>{fmt(step * v)}</span>
            ))}
          </div>
          <div className="plot" onMouseLeave={() => set(null)}>
            {[0, 1, 2, 3].map((n) => (
              <i key={n} className="guide" style={{ top: (n * 100) / 3 + '%' }} />
            ))}
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
              <defs>
                <linearGradient id="chart-fill" x1="0" y1="0" x2="0" y2="1">
                  <stop stopColor="currentColor" stopOpacity=".19" />
                  <stop offset="1" stopColor="currentColor" stopOpacity=".015" />
                </linearGradient>
              </defs>
              <path d={path + ' L100,100 L0,100 Z'} fill="url(#chart-fill)" />
              <path
                d={path}
                fill="none"
                vectorEffect="non-scaling-stroke"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            </svg>
            {series.map((d, i) => (
              <button
                key={d.date}
                aria-label={tr('{0}，{1} 次访问', d.date, d.visits)}
                onFocus={() => set(i)}
                onBlur={() => set(null)}
                tabIndex={i === (hover ?? count - 1) ? 0 : -1}
                onKeyDown={(ev) => {
                  const offset = ev.key === 'ArrowLeft' ? -1 : ev.key === 'ArrowRight' ? 1 : 0;
                  if (!offset) return;
                  ev.preventDefault();
                  const points =
                    ev.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('.chart-point');
                  points?.[Math.min(count - 1, Math.max(0, i + offset))]?.focus();
                }}
                onMouseEnter={() => set(i)}
                onClick={() => set(i)}
                className={'chart-point ' + (hover === i ? 'hit' : '')}
                style={{ left: d.x + '%', width: 100 / (count - 1) + '%' }}
              >
                {(count === 7 || hover === i || i === count - 1) && <i style={{ top: d.y + '%' }} />}
                {(count === 7 || i % 6 === 0 || i === count - 1) && <small>{label(d.date)}</small>}
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
function Health({ data }: { data: DashboardData }) {
  const a = useApp(),
    n = data.containers;
  return (
    <section className="health dash-panel">
      <div className="row chart-title">
        <h3 className="fill">{tr('容器概况')}</h3>
        <small data-metric={tr('容器')}>{tr('{0} 个容器', n)}</small>
      </div>
      {n ? (
        <div className="gauges">
          {(
            [
              [tr('运行中'), data.running, 'running', tr('当前打开的容器，包括兼容模式。')],
              [tr('已配置代理'), data.viaProxy, 'proxy', tr('设置了订阅节点或独立代理地址的容器。')],
            ] as const
          ).map(([title, value, id, hint]) => (
            <div key={id} className={'gauge ' + id} title={hint}>
              <div className="row">
                <span className="fill">{title}</span>
                <strong>
                  {value}
                  <span> / {n}</span>
                </strong>
              </div>
              <div className="track">
                <i style={{ width: (100 * value) / n + '%' }} />
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="trend-empty">
          <span>{tr('还没有容器')}</span>
          <Button icon={Plus} onClick={() => a.show('editor')}>
            {tr('新建容器')}
          </Button>
        </div>
      )}
    </section>
  );
}

function WebsiteTable({ data }: { data: DashboardData }) {
  const a = useApp(),
    [query, search] = useState(''),
    [filter, pick] = useState('all'),
    [limit, show] = useState(40);
  const [sort, sortBy] = useState<'visits' | 'lastAt'>('visits');
  const envs = useMemo(() => new Map<string, any>(a.allEnvs.map((e: any) => [e.id, e])), [a.allEnvs]);
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const result = data.sites.filter(
      (s) =>
        (filter === 'tabs' ? s.tabs : filter === 'bookmarks' ? s.bookmarks : true) &&
        (!q ||
          s.host.includes(q) ||
          s.sources.some((source) => envs.get(source.id)?.name?.toLowerCase().includes(q))),
    );
    if (sort === 'lastAt') result.sort((a, b) => b.lastAt - a.lastAt || b.visits - a.visits);
    return result;
  }, [data, query, filter, envs, sort]);
  useEffect(() => show(40), [query, filter, sort]);
  return (
    <section className="websites">
      <div className="row site-tools">
        <h3>{tr('网站明细')}</h3>
        <span className="fill" />
        <Tabs items={filterOptions()} value={filter} set={pick} />
        <SearchBox value={query} set={search} hint={tr('搜索网站或容器')} id="site-search" />
      </div>
      {rows.length > 0 ? (
        <div className="site-rows">
          <div className="site-grid site-th">
            <span>{tr('网站')}</span>
            <span>{tr('关联容器')}</span>
            <button onClick={() => sortBy('visits')} aria-pressed={sort === 'visits'}>
              {tr('访问次数')}
              {sort === 'visits' && <ArrowDown size={12} />}
            </button>
            <span>{tr('标签')}</span>
            <span>{tr('书签')}</span>
            <button onClick={() => sortBy('lastAt')} aria-pressed={sort === 'lastAt'}>
              {tr('最近访问')}
              {sort === 'lastAt' && <ArrowDown size={12} />}
            </button>
            <span />
          </div>
          {rows.slice(0, limit).map((s) => {
            const first = envs.get(s.sources[0].id);
            return (
              <button
                className="site-grid site-tr"
                key={s.host}
                data-host={s.host}
                onClick={() => a.show('site', { site: s, period: data.period })}
              >
                <span className="row" title={s.host}>
                  <Site url={'https://' + s.host} />
                  <span className="cut">{s.host}</span>
                </span>
                <span
                  className="row"
                  title={s.sources.map((t) => envs.get(t.id)?.name).join(listSeparator())}
                >
                  <img src={cover(first?.cover)} alt="" />
                  <ContainerName name={first?.name} />
                  {s.sources.length > 1 && <small>+{s.sources.length - 1}</small>}
                </span>
                <span>{fmt(s.visits)}</span>
                <span>{s.tabs || '—'}</span>
                <span>{s.bookmarks || '—'}</span>
                <span className="cut">{s.lastAt ? time(s.lastAt) : '—'}</span>
                <ChevronRight size={14} />
              </button>
            );
          })}
          {limit < rows.length && (
            <button className="more-sites" onClick={() => show(limit + 40)}>
              {tr('显示更多网站')}
            </button>
          )}
        </div>
      ) : data.sites.length ? (
        <Empty icon={SearchX} title={tr('没有匹配的网站')}>
          <Button
            onClick={() => {
              search('');
              pick('all');
            }}
          >
            {tr('查看全部')}
          </Button>
        </Empty>
      ) : (
        <Empty
          icon={Globe2}
          title={tr('暂无网站')}
          sub={tr('容器里打开的网页、访问记录和书签会出现在这里。')}
        >
          <Button onClick={() => a.go('spaces')}>{tr('前往空间总览')}</Button>
        </Empty>
      )}
    </section>
  );
}

export function SiteDetails({ data }: { data: { site: SiteSummary; period: Period } }) {
  const a = useApp(),
    s = data.site;
  async function locate(t: SiteSource) {
    const e = a.allEnvs.find((v: any) => v.id === t.id);
    if (!e) return;
    const entered = await a.enter(e);
    if (entered && t.tabs.length) {
      const tab = a.spaces[t.id]?.tabs.find((x: any) => t.tabs.includes(x.id));
      if (tab) await cmd('switch', { spaceId: t.id, id: tab.id });
    }
  }
  return (
    <Dialog title={tr('网站详情')} sub={s.host} width={520}>
      <div className="site-summary row">
        <Site url={'https://' + s.host} />
        <span>{tr('近 {0} 天访问 {1} 次', data.period, s.visits)}</span>
        <span>{tr('{0} 个网页标签', s.tabs)}</span>
        <span>{tr('{0} 个书签', s.bookmarks)}</span>
      </div>
      <div className="site-sources">
        {s.sources.map((t) => {
          const e = a.allEnvs.find((v: any) => v.id === t.id),
            folder = a.index.items.find((f: Workspace) => t.workspaceId === f.id);
          if (!e || !folder) return null;
          const external = a.live[t.id]?.external;
          return (
            <div className="row source-detail" key={e.id}>
              <img alt="" src={cover(e.cover)} />
              <div className="fill">
                <div className="row">
                  <strong className="cut">
                    <ContainerName name={e.name} />
                  </strong>
                  <small className="cut">{folder.name}</small>
                </div>
                <small>
                  {tr('{0} 次访问　{1} 个标签　{2} 个书签', t.visits, t.tabs.length, t.bookmarks)}
                </small>
              </div>
              <Button
                busy={a.busy.has(e.id)}
                icon={ArrowUpRight}
                disabled={external}
                data-locate={e.id}
                onClick={() => a.guard(() => locate(t))}
              >
                {external ? tr('兼容模式中') : t.tabs.length ? tr('定位标签') : tr('进入容器')}
              </Button>
            </div>
          );
        })}
      </div>
    </Dialog>
  );
}

export function Dashboard() {
  const a = useApp();
  const [scope, change] = useState('current'),
    [days, set] = useState<Period>(7);
  const [snapshot, update] = useState<{ key: string; data: DashboardData }>(),
    [failure, fail] = useState('');
  const [refresh, again] = useState(0);
  const key = scope + '-' + a.workspace.id + '-' + days;
  useEffect(() => {
    let stale = false,
      pending = false;
    const load = async () => {
      if (pending) return;
      pending = true;
      try {
        const data = await cmd('dashboard', { scope, days });
        if (!stale) {
          update({ key, data });
          fail('');
        }
      } catch (err) {
        if (!stale) fail(error(err));
      } finally {
        pending = false;
      }
    };
    void load();
    const check = () => {
      if (!document.hidden) void load();
    };
    let changeTimer = 0;
    const off = api.listen((kind: string) => {
      if (kind !== 'metrics') return;
      window.clearTimeout(changeTimer);
      changeTimer = window.setTimeout(check, 350);
    });
    const clock = window.setInterval(check, 30000);
    document.addEventListener('visibilitychange', check);
    return () => {
      stale = true;
      off();
      window.clearTimeout(changeTimer);
      window.clearInterval(clock);
      document.removeEventListener('visibilitychange', check);
    };
  }, [key, a.index, a.live, refresh]);
  const data = snapshot?.key === key ? snapshot.data : undefined;
  return (
    <section className="page dashboard">
      <Header title={tr('仪表盘')}>
        <Tabs items={scopeOptions()} value={scope} set={change} />
        <Select
          aria-label={tr('统计时段')}
          items={[
            [7, tr('近 7 天')],
            [30, tr('近 30 天')],
          ]}
          value={days}
          set={(v: string) => set(v === '30' ? 30 : 7)}
        />
      </Header>
      <div className="page-scroll" key={key}>
        {failure ? (
          <Empty title={tr('无法读取统计数据')} sub={failure}>
            <Button onClick={() => again((v) => v + 1)}>{tr('重新加载')}</Button>
          </Empty>
        ) : data ? (
          <>
            <OverviewMetrics data={data} />
            <div className="charts">
              <Trend data={data} />
              <Health data={data} />
            </div>
            <WebsiteTable data={data} />
            <div className="dashboard-note row">
              <Info size={13} />
              <span className="fill">
                {tr('仅统计内嵌浏览器的网页。')}
                {a.config.history === false
                  ? tr('已暂停记录新访问。')
                  : tr('访问次数来自各容器保留的最近 400 个网址。')}
                {tr('标签、书签和容器显示当前状态。')}
              </span>
              <Icon
                title={tr('刷新统计')}
                icon={RefreshCw}
                size={14}
                onClick={() => again((v) => v + 1)}
              />
            </div>
          </>
        ) : (
          <div className="dashboard-loading">
            <LoaderCircle className="spin" size={21} />
          </div>
        )}
      </div>
    </section>
  );
}
