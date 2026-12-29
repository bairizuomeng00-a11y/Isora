import { tr } from '../shared/i18n';
import { useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  MapPin,
  Search,
  X,
  LoaderCircle,
  Undo2,
} from 'lucide-react';
import { useApp } from './common';
import { Flag } from './region-flag';
import { usePlaceSearch, type LocationLibrary } from './region-service';
import { staticOptions, optionForPlace, type AreaOption, type AreaKind } from './region-options';
import {
  countryCount,
  matchTerms,
  locationCount,
  type Place,
  zoneOffset,
  langLabel,
  withoutFlags,
} from '../shared/regions';

const labels = (): Record<AreaKind, string> => ({
  region: tr('地区预设'),
  coordinates: tr('地点'),
  zone: tr('时区'),
  language: tr('语言'),
});
const sizes = { width: 450, height: 398, page: 48 };
const help = (): Record<AreaKind, string> => ({
  region: tr('搜索国家、地区、城市、拼音或代码'),
  coordinates: tr('搜索城市或自定义地点'),
  zone: tr('搜索地点、时区名称或 UTC 偏移'),
  language: tr('搜索语言、地区或语言代码'),
});
interface PickerProps {
  kind: AreaKind;
  library: LocationLibrary;
  candidates?: Place[];
  value: string;
  initial?: 'all' | 'candidates' | 'proxy';
  onSelect: (item: AreaOption) => void;
  resetText?: string;
}

export function AreaField({
  display,
  wide = false,
  ...props
}: PickerProps & { display?: AreaOption; wide?: boolean }) {
  const [anchor, open] = useState<HTMLElement | null>(null);
  const label = labels()[props.kind];
  const describedBy = useId();
  const value =
    display?.label ||
    (props.kind === 'region' ? tr('搜索国家、地区或城市') : props.resetText) ||
    tr('搜索地区');
  return (
    <div className={'field region-field' + (wide ? ' wide' : '')}>
      <span className="label" id={describedBy}>
        {label}
      </span>
      <button
        type="button"
        className={'region-trigger' + (!display ? ' blank' : '')}
        aria-haspopup="dialog"
        aria-expanded={!!anchor}
        aria-label={label + ' · ' + value}
        title={[value, display?.sub].filter(Boolean).join(' · ')}
        data-picker={props.kind}
        onClick={(event) => open(event.currentTarget)}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown') {
            event.preventDefault();
            open(event.currentTarget);
          }
        }}
      >
        {display?.cc ? <Flag cc={display.cc} /> : props.kind === 'region' ? <MapPin size={15} /> : null}
        <span className="fill cut">{value}</span>
        <ChevronDown size={14} />
      </button>
      {anchor && <AreaMenu {...props} anchor={anchor} close={() => open(null)} />}
    </div>
  );
}
type Scope = 'all' | 'proxy' | 'candidates';

function dimensions(anchor: HTMLElement) {
  const r = anchor.getBoundingClientRect();
  const w = Math.min(sizes.width, window.innerWidth - 32);
  const left = Math.max(
    14,
    Math.min(window.innerWidth - w - 14, r.width > w || r.left < innerWidth / 2 ? r.left : r.right - w),
  );
  const bottom = innerHeight - r.bottom - 18,
    top = r.top - 18;
  const height = Math.min(sizes.height, Math.max(302, top, bottom), innerHeight - 28);
  const y = bottom >= height || bottom >= top ? r.bottom + 6 : r.top - 6 - height;
  return { top: Math.min(innerHeight - height - 12, Math.max(12, y)), left, width: w, height };
}
export function AreaMenu({
  kind,
  library,
  candidates = [],
  value,
  initial = 'all',
  onSelect,
  anchor,
  close,
  resetText,
}: PickerProps & { anchor: HTMLElement; close: () => void }) {
  const a = useApp();
  const [box, setBox] = useState(() => dimensions(anchor));
  const [q, query] = useState('');
  const [scope, show] = useState<Scope>(initial);
  const [page, go] = useState(0);
  const [cursor, focus] = useState(0);
  const region = kind === 'region' || kind === 'coordinates';
  const input = useRef<HTMLInputElement>(null),
    panel = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const ident = useId();
  const fixed = useMemo(() => staticOptions(kind, a.config, value), [kind, a.config, value]);
  const ids =
    scope === 'proxy'
      ? [...library.counts.keys()]
      : scope === 'candidates'
        ? candidates.map((p) => p.id)
        : undefined;
  const custom = useMemo(
    () => (scope !== 'all' ? [] : fixed.filter((r) => matchTerms(r.key || '', withoutFlags(q) || q))),
    [scope, fixed, q],
  );
  const search = usePlaceSearch(region ? { query: q, page, size: sizes.page, ids } : null);
  const pending = region && (search.loading || (scope === 'proxy' && library.loading));
  const manualPage = custom.slice(page * sizes.page, (page + 1) * sizes.page);
  const choices = region
    ? [
        ...manualPage,
        ...search.rows.map((p) => optionForPlace(p, scope === 'proxy' ? library.counts : undefined)),
      ]
    : manualPage;
  const total = custom.length + (region ? search.count : 0);
  const pages = Math.max(1, Math.ceil(Math.max(custom.length, region ? search.count : 0) / sizes.page));
  const dismiss = () => {
    close();
    if (anchor.isConnected) anchor.focus({ preventScroll: true });
  };
  const pick = (item?: AreaOption) => {
    if (!item) return;
    dismiss();
    onSelect(item);
  };
  const reset = () => {
    go(0);
    focus(0);
    if (list.current) list.current.scrollTop = 0;
    input.current?.focus();
  };
  const changeScope = (next: Scope) => {
    show(next);
    query('');
    reset();
  };
  const step = (delta: number) => {
    if (page + delta < 0 || page + delta >= pages) return;
    go(page + delta);
    focus(0);
    if (list.current) list.current.scrollTop = 0;
    input.current?.focus();
  };
  useLayoutEffect(() => {
    input.current?.focus({ preventScroll: true });
    const relocate = () => setBox(dimensions(anchor));
    window.addEventListener('resize', relocate);
    return () => window.removeEventListener('resize', relocate);
  }, [anchor]);
  const move = (index: number) => {
    const next = Math.max(0, Math.min(choices.length - 1, index));
    focus(next);
    list.current?.querySelectorAll('[role="option"]')[next]?.scrollIntoView({ block: 'nearest' });
  };
  function keyboard(event: KeyboardEvent) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'Escape') {
      event.stopPropagation();
      event.preventDefault();
      dismiss();
      return;
    }
    if (event.key === 'Tab') {
      const all = Array.from(
        panel.current?.querySelectorAll<HTMLElement>('button:not(:disabled),input') || [],
      );
      if (
        (event.target === all.at(-1) && !event.shiftKey) ||
        (event.target === all[0] && event.shiftKey)
      ) {
        event.preventDefault();
        (event.shiftKey ? all.at(-1) : all[0])?.focus();
      }
      return;
    }
    if (event.target !== input.current) return;
    switch (event.key) {
      case 'ArrowDown':
        move(cursor + 1);
        break;
      case 'ArrowUp':
        move(cursor - 1);
        break;
      case 'Enter':
        if (!pending) pick(choices[cursor]);
        break;
      case 'PageDown':
        step(1);
        break;
      case 'PageUp':
        step(-1);
        break;
      default:
        return;
    }
    event.preventDefault();
    event.stopPropagation();
  }
  const button = (id: Scope, text: string) => (
    <button type="button" data-scope={id} aria-pressed={scope === id} onClick={() => changeScope(id)}>
      {text}
    </button>
  );
  return createPortal(
    <div
      className="region-float"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          event.preventDefault();
          event.stopPropagation();
          dismiss();
        }
      }}
    >
      <div
        className="region-menu"
        role="dialog"
        aria-modal="true"
        aria-label={tr('{0}检索', labels()[kind])}
        ref={panel}
        style={box}
        onKeyDown={keyboard}
        data-menu={kind}
      >
        <div className="region-search">
          <Search size={16} />
          <input
            type="text"
            role="combobox"
            aria-label={help()[kind]}
            placeholder={help()[kind]}
            aria-controls={ident}
            aria-expanded="true"
            aria-autocomplete="list"
            autoComplete="off"
            maxLength={120}
            ref={input}
            value={q}
            aria-activedescendant={choices[cursor] ? ident + '-' + cursor : undefined}
            onChange={(event) => {
              query(event.target.value);
              reset();
            }}
          />
          {q ? (
            <button
              type="button"
              className="clear-region"
              aria-label={tr('清除搜索')}
              onClick={() => {
                query('');
                reset();
              }}
            >
              <X size={13} />
            </button>
          ) : (
            <kbd>esc</kbd>
          )}
        </div>
        {region && (
          <div className="region-scopes">
            {candidates.length > 0 && button('candidates', tr('节点候选'))}
            {button('all', tr('全部地点'))}
            {button('proxy', tr('我的代理'))}
            <span className="fill" />
            <small>
              {scope === 'all' && !q
                ? tr('{0} 个国家和地区', countryCount)
                : scope === 'proxy'
                  ? tr('每个节点计一次')
                  : ''}
            </small>
          </div>
        )}
        <div
          className="region-results"
          id={ident}
          ref={list}
          role="listbox"
          aria-label={labels()[kind]}
          aria-busy={pending}
        >
          {pending && !manualPage.length && (
            <div className="region-message">
              <LoaderCircle className="spin" size={16} />
              {tr('正在检索…')}
            </div>
          )}
          {choices.map((item, index) => (
            <div
              key={item.id}
              role="option"
              aria-selected={item.id === value}
              id={ident + '-' + index}
              className={'region-option' + (cursor === index ? ' active' : '')}
              data-value={item.id}
              onMouseMove={() => {
                if (index !== cursor) focus(index);
              }}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => pick(item)}
            >
              <Flag cc={item.cc} />
              <div className="fill">
                <strong className="cut">{item.label}</strong>
                {item.sub && <small className="cut">{item.sub}</small>}
              </div>
              {item.badge && <span className="region-badge">{item.badge}</span>}
              {value === item.id && <Check size={15} className="region-check" />}
            </div>
          ))}
          {!pending && !choices.length && (
            <div className="region-message">
              <MapPin size={19} />
              {region && search.error
                ? tr('地址库无法载入，请重新打开选择器')
                : scope === 'proxy' && !library.counts.size
                  ? tr('暂无能识别地点的节点')
                  : tr('没有匹配结果，换个关键词试试')}
              {scope !== 'all' && (
                <button type="button" onClick={() => changeScope('all')}>
                  {tr('查看全部地点')}
                </button>
              )}
            </div>
          )}
        </div>
        <div className="region-menu-bottom">
          {resetText && (
            <button type="button" onClick={() => pick({ id: '', label: resetText, reset: true })}>
              <Undo2 size={13} />
              {resetText}
            </button>
          )}
          <span className="fill" />
          <small aria-live="polite">
            {pending
              ? ''
              : !q && scope === 'all' && region
                ? tr('{0} 个内置地点', locationCount.toLocaleString('en-US'))
                : tr('{0} 项结果', total.toLocaleString('en-US'))}
          </small>
          {pages > 1 && (
            <div className="region-pages">
              <button type="button" aria-label={tr('上一页')} disabled={!page} onClick={() => step(-1)}>
                <ChevronLeft size={15} />
              </button>
              <span>
                {page + 1} / {pages}
              </span>
              <button
                type="button"
                aria-label={tr('下一页')}
                disabled={page >= pages - 1}
                onClick={() => step(1)}
              >
                <ChevronRight size={15} />
              </button>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}

export function RegionDetails({ place: p }: { place: Place }) {
  return (
    <dl className="region-details">
      <div>
        <dt>{tr('时区')}</dt>
        <dd>
          {p.timezone} · {zoneOffset(p.timezone)}
        </dd>
      </div>
      <div>
        <dt>{tr('语言')}</dt>
        <dd>
          {langLabel(p.language)} · {p.language}
        </dd>
      </div>
      <div>
        <dt>{tr('纬度')}</dt>
        <dd>{p.latitude}</dd>
      </div>
      <div>
        <dt>{tr('经度')}</dt>
        <dd>{p.longitude}</dd>
      </div>
    </dl>
  );
}
