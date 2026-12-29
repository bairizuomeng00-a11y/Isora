import { issueLabel, isEnglish, tr, uiLocale } from '../shared/i18n';
import { FlagText, flagTextOnly } from './region-flag';
import { useEffect, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  LockKeyhole,
  LayoutGrid,
  Star,
  Search,
  X,
  Plus,
  Globe2,
  RotateCw,
  Download,
  History,
  Ellipsis,
  Settings2,
  Power,
  Trash2,
  Volume2,
  VolumeX,
  PanelLeftClose,
  PanelLeftOpen,
  RotateCcw,
  Puzzle,
  Printer,
  Bookmark,
  Check,
  CloudOff,
  AlertTriangle,
  LoaderCircle,
  ArrowUp,
  FolderOpen,
  Minus,
  WifiOff,
  Home,
} from 'lucide-react';
import {
  useApp,
  api,
  cmd,
  ContainerName,
  cover,
  host,
  Icon,
  Button,
  Dialog,
  Empty,
  Site,
  networkSummary,
  MenuItem,
  time,
  SearchBox,
} from './common';

function ClockFace({ e }: any) {
  const [now, set] = useState(new Date());
  useEffect(() => {
    const interval = setInterval(() => set(new Date()), 5000);
    return () => clearInterval(interval);
  }, []);
  const options = { timeZone: e.fingerprint.timezone };
  let date = '',
    clock = '';
  try {
    clock = now.toLocaleTimeString(uiLocale(), {
      ...options,
      hour12: false,
      hour: '2-digit',
      minute: '2-digit',
    });
    date = now.toLocaleDateString(uiLocale(), {
      ...options,
      month: 'long',
      day: 'numeric',
      weekday: 'long',
    });
  } catch {
    clock = e.name;
  }
  return (
    <>
      <div className="clock">{clock}</div>
      <p>
        {date}
        <span>·</span>
        {e.name}
      </p>
    </>
  );
}

function Start({ e, s, run }: any) {
  const a = useApp(),
    [input, edit] = useState('');
  return (
    <div className="landing" style={{ backgroundImage: 'url(' + cover(e.cover) + ')' }}>
      <div className="landing-main">
        <ClockFace e={e} />
        <form
          className="omni"
          onSubmit={(ev) => {
            ev.preventDefault();
            if (input.trim()) run('navigate', { url: input });
          }}
        >
          <Search size={19} />
          <input
            autoComplete="off"
            id="startSearch"
            value={input}
            onChange={(v) => edit(v.target.value)}
            placeholder={tr('搜索 Google 或输入网址')}
          />
          <button type="submit" aria-label={tr('前往')}>
            <ArrowUp size={18} />
          </button>
        </form>
        {s.bookmarks.length > 0 && (
          <div className="quickmarks">
            {s.bookmarks.slice(0, 6).map((b: any) => (
              <button key={b.url} onClick={() => run('navigate', { url: b.url })} title={b.title}>
                <Site url={b.url} />
                <span className="cut">{b.title}</span>
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="landing-bottom">
        <div className="row">
          <Globe2 size={14} />
          {e.fingerprint.timezone}
        </div>
        <div className="fill" />
        <button className="row" onClick={() => a.show('editor', { e })}>
          <Settings2 size={15} />
          {tr('自定义')}
        </button>
      </div>
    </div>
  );
}
export function Browser() {
  const a = useApp(),
    s = a.spaces[a.active],
    e = a.allEnvs.find((v: any) => v.id === a.active);
  const tab = s?.tabs.find((t: any) => t.id === s.selected);
  const [value, url] = useState(''),
    [editing, edit] = useState(false),
    [word, search] = useState(''),
    [drag, moving] = useState(''),
    [hover, mark] = useState('');
  const run = (name: string, d: any = {}) => a.guard(() => cmd(name, { ...d, spaceId: a.active }));
  function anchor(name: string, button: HTMLButtonElement) {
    const bounds = button.getBoundingClientRect();
    void run(name, { x: bounds.right, y: bounds.bottom });
  }
  useEffect(() => {
    if (tab) url(tab.url);
    edit(false);
    search('');
    a.setFind(false);
    a.setResult(null);
  }, [tab?.id, a.active]);
  useEffect(() => {
    if (tab && !editing) url(tab.url);
  }, [tab?.url, editing]);
  useEffect(() => {
    if (a.find) {
      window.setTimeout(() => document.getElementById('finder')?.focus(), 60);
    }
  }, [a.find]);
  if (!tab || !e)
    return (
      <div className="splash">
        <LoaderCircle className="spin" />
      </div>
    );
  const choose = (id: string) => run('switch', { id });
  const submit = () => {
    if (value.trim()) {
      edit(false);
      run('navigate', { url: value });
    }
  };
  const byId = (ev: any, id: string) => {
    ev.stopPropagation();
    run('close', { id });
  };
  const closeFind = () => {
    a.setFind(false);
    search('');
    a.setResult(null);
    run('find', { text: '' });
    run('focus');
  };
  const find = (forward = true) => {
    if (word) run('find', { text: word, forward, again: true });
  };
  const active = tab.url && s.bookmarks.some((m: any) => m.url === tab.url);
  return (
    <section className={'browser ' + (a.collapsed ? 'collapsed ' : '') + (a.find ? 'finding' : '')}>
      {!a.collapsed && (
        <aside className="tabs-side mac">
          <div className="drag tab-top">
            <div className="fill" />
            <Icon
              icon={LayoutGrid}
              title={tr('返回空间总览  ⌥ S')}
              size={17}
              data-action="overview"
              onClick={a.overview}
            />
            <Icon icon={PanelLeftClose} title={tr('收起侧栏  ⌘ B')} onClick={a.collapse} />
          </div>
          <button className="switch-space" title={tr('切换容器')} onClick={() => a.show('switcher')}>
            <img src={cover(e.cover)} />
            <strong className="cut fill">
              <ContainerName name={e.name} />
            </strong>
            <ChevronDown size={14} />
          </button>
          <div className="tabs-scroll">
            {s.tabs.map((t: any) => (
              <div
                draggable
                key={t.id}
                tabIndex={0}
                role="button"
                title={(t.home ? tr('新标签页') : t.title) + '\n' + t.url}
                className={
                  'tab ' + (t.id === tab.id ? 'selected ' : '') + (hover === t.id ? 'moving' : '')
                }
                onClick={() => choose(t.id)}
                onKeyDown={(ev) => {
                  if (ev.key === 'Enter') choose(t.id);
                }}
                onMouseDown={(ev) => {
                  if (ev.button === 1) byId(ev, t.id);
                }}
                onDragStart={() => moving(t.id)}
                onDragOver={(ev) => {
                  ev.preventDefault();
                  if (drag !== t.id) mark(t.id);
                }}
                onDragEnd={() => {
                  mark('');
                  moving('');
                }}
                onDrop={(ev) => {
                  ev.preventDefault();
                  run('move', { from: drag, to: t.id });
                  mark('');
                  moving('');
                }}
              >
                {t.loading ? (
                  <LoaderCircle className="spin" size={15} />
                ) : t.home ? (
                  <Home size={15} />
                ) : t.error ? (
                  <WifiOff size={15} />
                ) : (
                  <Site url={t.url} />
                )}
                <span className="fill cut">{t.home ? tr('新标签页') : t.title}</span>
                {(t.audible || t.muted) && (
                  <Icon
                    size={13}
                    icon={t.muted ? VolumeX : Volume2}
                    title={t.muted ? tr('取消静音') : tr('静音')}
                    onClick={(v: any) => {
                      v.stopPropagation();
                      run('mute', { id: t.id });
                    }}
                  />
                )}
                <Icon
                  size={13}
                  className="close-tab"
                  icon={X}
                  title={tr('关闭标签页')}
                  onClick={(v: any) => byId(v, t.id)}
                />
              </div>
            ))}
            <button className="tab new-tab" data-action="newtab" onClick={() => run('new')}>
              <Plus size={16} />
              <span className="fill">{tr('新标签页')}</span>
              <small>⌘ T</small>
            </button>
          </div>
          <div className="browser-bottom">
            <button
              className={'current-proxy ' + (s.issue ? 'red' : '')}
              title={flagTextOnly(issueLabel(s.issue) || tr('{0} · 编辑线路', networkSummary(a, e)))}
              onClick={() => a.show('editor', { e, tab: 'proxy' })}
            >
              <Globe2 size={15} />
              <span className="cut fill">
                {s.issue ? tr('代理异常') : <FlagText text={networkSummary(a, e)} />}
              </span>
              <i className={'dot ' + (s.issue ? 'warn' : 'green')} />
            </button>
            <div className="row">
              <Icon icon={Bookmark} title={tr('书签')} onClick={() => a.show('bookmarks')} />
              <Icon icon={History} title={tr('访问记录  ⌘ Y')} onClick={() => a.show('history')} />
              <Icon icon={Download} title={tr('下载')} onClick={() => a.show('downloads')} />
              <div className="fill" />
              <Icon icon={Settings2} title={tr('编辑容器')} onClick={() => a.show('editor', { e })} />
            </div>
          </div>
        </aside>
      )}
      <div className="browser-canvas">
        <div className="browse-top drag">
          {a.collapsed && (
            <>
              <div className="traffic-space" />
              <Icon
                title={tr('返回空间总览  ⌥ S')}
                data-action="overview"
                icon={LayoutGrid}
                size={17}
                onClick={a.overview}
              />
              <Icon title={tr('展开侧栏')} icon={PanelLeftOpen} onClick={a.collapse} />
            </>
          )}
          <Icon
            icon={ChevronLeft}
            title={tr('后退')}
            size={20}
            disabled={!tab.back}
            onClick={() => run('back')}
          />
          <Icon
            icon={ChevronRight}
            title={tr('前进')}
            size={20}
            disabled={!tab.forward}
            onClick={() => run('forward')}
          />
          <Icon
            icon={tab.loading ? X : RotateCw}
            title={tab.loading ? tr('停止加载') : tr('重新加载')}
            disabled={tab.home}
            onClick={() => run(tab.loading ? 'stop' : 'reload')}
          />
          <form
            className="address row"
            onSubmit={(v) => {
              v.preventDefault();
              submit();
            }}
          >
            {tab.home ? (
              <Search size={15} />
            ) : tab.error ? (
              <AlertTriangle size={14} />
            ) : tab.url.startsWith('https://') && !tab.loading ? (
              <LockKeyhole size={13} />
            ) : tab.url.startsWith('chrome-extension:') ? (
              <Puzzle size={15} />
            ) : (
              <Globe2 size={14} />
            )}
            <input
              key={tab.id}
              placeholder={tr('搜索或输入网址')}
              value={value}
              spellCheck={false}
              aria-label={tr('网址')}
              id="address"
              onBlur={() => {
                edit(false);
                url(tab.url);
              }}
              onChange={(ev) => url(ev.target.value)}
              onFocus={(ev) => {
                edit(true);
                ev.target.select();
              }}
              onKeyDown={(ev) => {
                if (ev.key === 'Escape') {
                  ev.currentTarget.blur();
                  run('focus');
                }
              }}
            />
            {tab.zoom !== 100 && (
              <button
                className="zoom-indicator"
                title={tr('恢复实际大小')}
                type="button"
                onClick={() => run('zoom', { by: 0 })}
              >
                {tab.zoom}%
              </button>
            )}
            {!tab.home && !tab.error && (
              <Icon
                title={active ? tr('移除书签') : tr('添加书签')}
                className={active ? 'starred' : ''}
                icon={Star}
                size={15}
                onClick={() => run('bookmark')}
              />
            )}
          </form>
          {s.issue && (
            <Icon
              title={issueLabel(s.issue)}
              icon={AlertTriangle}
              className="red"
              onClick={() => a.show('browserMenu')}
            />
          )}
          <Icon
            title={tr('扩展')}
            aria-haspopup="menu"
            icon={Puzzle}
            size={17}
            onClick={(event: any) => anchor('extensionsMenu', event.currentTarget)}
          />
          {a.collapsed && <Icon title={tr('新标签页')} icon={Plus} onClick={() => run('new')} />}
          <Icon
            title={tr('更多浏览选项')}
            icon={Ellipsis}
            size={19}
            onClick={() => a.show('browserMenu')}
          />
          {tab.loading && <div className="load-bar" />}
        </div>
        {a.find && (
          <div className="finder row">
            <Search size={14} />
            <input
              id="finder"
              placeholder={tr('在网页中查找')}
              value={word}
              onChange={(ev) => {
                search(ev.target.value);
                run('find', { text: ev.target.value });
              }}
              onKeyDown={(ev) => {
                if (ev.key === 'Enter') find(!ev.shiftKey);
                if (ev.key === 'Escape') closeFind();
              }}
            />
            <small>{word && a.result ? a.result.index + ' / ' + a.result.total : ''}</small>
            <Icon icon={ChevronUp} title={tr('上一处')} onClick={() => find(false)} />
            <Icon icon={ChevronDown} title={tr('下一处')} onClick={() => find()} />
            <Icon icon={X} title={tr('关闭查找')} onClick={closeFind} />
          </div>
        )}
        {tab.home ? (
          <Start e={e} s={s} run={run} />
        ) : tab.error ? (
          <Empty
            icon={CloudOff}
            title={s.issue ? tr('代理连接中断') : tr('无法打开这个页面')}
            sub={(issueLabel(s.issue) || host(tab.url)) + ' · ' + tab.error}
          >
            <div className="row">
              <Button icon={RotateCw} onClick={() => run('reload')}>
                {tr('重新加载')}
              </Button>
              {(a.live[e.id]?.proxyMode ?? e.proxyMode) === 'mihomo' && (
                <>
                  <Button
                    data-action="editNetwork"
                    onClick={() => a.show('editor', { e, tab: 'proxy' })}
                  >
                    {tr('网络代理')}
                  </Button>
                  <Button className="primary" onClick={() => a.restart(e)}>
                    {tr('重启代理')}
                  </Button>
                </>
              )}
            </div>
          </Empty>
        ) : (
          <div className="underlay" />
        )}
      </div>
    </section>
  );
}
export function BrowserMenu() {
  const a = useApp(),
    s = a.spaces[a.active],
    e = a.allEnvs.find((v: any) => v.id === a.active),
    t = s?.tabs.find((x: any) => x.id === s.selected);
  if (!s || !t) return null;
  const run = (name: string) => {
    a.close();
    a.shortcut(name, true);
  };
  return (
    <Dialog title={e.name} width={405}>
      <div className="setting-row compact-row">
        <span className="fill">{tr('网页缩放')}</span>
        <Icon title={tr('缩小')} icon={Minus} onClick={() => a.shortcut('zoomOut', true)} />
        <button
          className="flat"
          title={tr('恢复实际大小')}
          onClick={() => a.shortcut('zoomReset', true)}
        >
          {t.zoom}%
        </button>
        <Icon title={tr('放大')} icon={Plus} onClick={() => a.shortcut('zoomIn', true)} />
      </div>
      {s.issue && <p className="error-text">{issueLabel(s.issue)}</p>}
      <div className="menu-list">
        <MenuItem icon={LayoutGrid} onClick={a.overview} tip="⌥ S">
          {tr('返回空间总览')}
        </MenuItem>
        <MenuItem icon={Plus} onClick={() => run('new')} tip="⌘ T">
          {tr('新标签页')}
        </MenuItem>
        <MenuItem icon={RotateCcw} onClick={() => run('reopen')} tip="⇧ ⌘ T">
          {tr('恢复关闭的标签页')}
        </MenuItem>
        <MenuItem icon={Search} onClick={() => run('find')} disabled={t.home} tip="⌘ F">
          {tr('页内查找')}
        </MenuItem>
        <MenuItem icon={Bookmark} onClick={() => a.show('bookmarks')}>
          {tr('书签')}
        </MenuItem>
        <MenuItem icon={History} onClick={() => a.show('history')}>
          {tr('访问记录')}
        </MenuItem>
        <MenuItem icon={Download} onClick={() => a.show('downloads')}>
          {tr('下载记录')}
        </MenuItem>
        <MenuItem icon={Printer} onClick={() => run('print')} disabled={t.home} tip="⌘ P">
          {tr('打印')}
        </MenuItem>
        <hr />
        {(a.live[e.id]?.proxyMode ?? e.proxyMode) === 'mihomo' && (
          <MenuItem
            icon={RotateCw}
            onClick={() => {
              a.close();
              a.restart(e);
            }}
          >
            {tr('重启代理')}
          </MenuItem>
        )}
        <MenuItem icon={Settings2} onClick={() => a.show('editor', { e })}>
          {tr('编辑容器')}
        </MenuItem>
        <MenuItem
          icon={Power}
          onClick={() => {
            a.close();
            a.stop(e);
          }}
        >
          {tr('关闭并保留数据')}
        </MenuItem>
      </div>
    </Dialog>
  );
}
export function Switcher() {
  const a = useApp();
  return (
    <Dialog title={tr('切换容器')} sub={a.workspace.name} width={410}>
      <div className="switchlist">
        {a.envs.map((e: any) => (
          <button
            key={e.id}
            onClick={() => {
              a.close();
              a.enter(e);
            }}
          >
            <img src={cover(e.cover)} />
            <div className="fill cut">
              <strong>
                <ContainerName name={e.name} />
              </strong>
              <small>
                <FlagText text={networkSummary(a, e)} />
              </small>
            </div>
            {a.active === e.id ? (
              <Check size={15} />
            ) : a.live[e.id] ? (
              <i className="dot green" />
            ) : (
              <ChevronRight size={15} />
            )}
          </button>
        ))}
      </div>
      <div className="row switch-actions">
        <Button icon={LayoutGrid} onClick={a.overview}>
          {tr('空间总览')}
        </Button>
        <Button icon={Plus} onClick={() => a.show('editor')}>
          {tr('新建容器')}
        </Button>
      </div>
    </Dialog>
  );
}
export function Library({ type }: any) {
  const a = useApp(),
    [list, set] = useState<any[]>([]),
    [q, search] = useState('');
  const downloads = type === 'downloads',
    book = type === 'bookmarks',
    title = downloads ? tr('下载记录') : book ? tr('书签') : tr('访问记录');
  useEffect(() => {
    if (!book) cmd(type).then(set);
    return api.listen((k: string, d: any) => {
      if (downloads && k === 'downloads' && d.id === a.active) set(d.items);
    });
  }, [type]);
  const entries: any[] = (book ? a.spaces[a.active].bookmarks : list).filter((v: any) =>
    [v.name, v.url, v.title].join(' ').toLowerCase().includes(q.toLowerCase()),
  );
  return (
    <Dialog
      title={title}
      width={540}
      sub={downloads ? tr('仅显示本次运行中的下载') : tr('仅当前容器可见')}
    >
      <div className="row">
        <SearchBox
          hint={tr('搜索{0}', isEnglish() ? title.toLowerCase() : title)}
          value={q}
          set={search}
        />
        <div className="fill" />
        {type === 'history' && list.length > 0 && (
          <Button
            className="red"
            onClick={() =>
              a.confirm(
                tr('清空访问记录？'),
                tr('仅清除当前容器的访问记录，保留登录和书签。'),
                () => cmd('clearHistory'),
                tr('清空'),
                true,
              )
            }
          >
            {tr('清空记录')}
          </Button>
        )}
      </div>
      {!entries.length ? (
        <Empty
          icon={book ? Star : downloads ? Download : History}
          title={q ? tr('没有匹配项') : tr('暂无{0}', isEnglish() ? title.toLowerCase() : title)}
          sub={book ? tr('浏览网页时按 ⌘ D 添加书签') : ''}
        />
      ) : (
        <div className="history-list">
          {entries.map((v: any, i: number) => (
            <div key={i} className="row">
              {downloads ? (
                <>
                  <Download size={16} />
                  <div className="cut fill">
                    <strong>{v.name}</strong>
                    <small>
                      {(
                        {
                          completed: tr('已完成'),
                          cancelled: tr('已取消'),
                          progressing: tr('下载中'),
                          interrupted: tr('中断'),
                        } as any
                      )[v.state] || v.state}{' '}
                      · {(v.bytes / 1048576).toFixed(2)} MB
                    </small>
                  </div>
                  {v.state === 'completed' ? (
                    <Icon
                      icon={FolderOpen}
                      title={tr('在访达中显示')}
                      onClick={() => cmd('download', { action: 'reveal', key: v.key })}
                    />
                  ) : (
                    v.state === 'progressing' && (
                      <Icon
                        icon={X}
                        title={tr('取消下载')}
                        onClick={() => cmd('download', { action: 'cancel', key: v.key })}
                      />
                    )
                  )}
                </>
              ) : (
                <>
                  <Site url={v.url} />
                  <button
                    className="plain cut fill"
                    title={v.url}
                    onClick={() => {
                      a.close();
                      cmd('new', { url: v.url });
                    }}
                  >
                    <strong>{v.title}</strong>
                    <small>{v.url}</small>
                  </button>
                  {book ? (
                    <Icon
                      icon={Trash2}
                      title={tr('删除书签')}
                      onClick={() => cmd('unbookmark', { url: v.url })}
                    />
                  ) : (
                    <small>{time(v.time)}</small>
                  )}
                </>
              )}
            </div>
          ))}
        </div>
      )}
    </Dialog>
  );
}
