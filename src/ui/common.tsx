import { tr, uiLocale } from '../shared/i18n';
import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import {
  LoaderCircle,
  Check,
  Search,
  ChevronDown,
  X,
  Globe2,
  AlertTriangle,
  ShieldCheck,
  Monitor,
  Sun,
  Moon,
} from 'lucide-react';
export const api = window.api as any;
export const cmd = (name: string, data?: any) => api.command(name, data);
export const C = createContext<any>(null);
export const useApp = () => useContext(C);
export const cover = (i: any) => './assets/cover' + ((Number(i) || 0) % 6) + '.jpg';
export const names = () => [
  tr('蓝调湖畔'),
  tr('落日群峰'),
  tr('松石谷'),
  tr('暮色紫'),
  tr('晴海'),
  tr('沙丘'),
];
export const error = (e: any) =>
  String(e?.message || e)
    .replace(/^Error invoking remote method '[^']+':\s*/, '')
    .replace(/^Error: /, '')
    .replace(/https?:\/\/[^\s]+/g, tr('[地址已隐藏]'));
export const platform = (env: any) =>
  env.fingerprint?.platform === 'MacIntel'
    ? 'macOS'
    : env.fingerprint?.platform === 'Win32'
      ? 'Windows'
      : env.fingerprint?.platform?.startsWith('iPhone')
        ? 'iOS'
        : env.fingerprint?.platform?.includes('arm')
          ? 'Android'
          : 'Linux';
export function networkSummary(a: any, env: any) {
  const r = a.live[env.id];
  const base = r?.proxyMode === '' ? tr('系统网络') : r?.networkLabel || netLabel(env, a.nodes);
  const source = a.sourceNames.get(r ? r.proxySourceId : env.proxySourceId);
  const label =
    source && a.sources.length > 1 && (r?.proxyMode ?? env.proxyMode) === 'mihomo'
      ? source + ' · ' + base
      : base;
  return r?.boundInterface ? label + ' · ' + r.boundInterface : label;
}
function netLabel(env: any, nodes: any[]) {
  if (!env) return '';
  if (env.proxyMode === 'mihomo')
    return nodes.find((n) => n.id === env.proxyNodeId)?.name || tr('需重选节点');
  if (env.proxyMode === 'simple') return env.proxySimple?.replace(/^\w+:\/\//, '') || tr('代理未设置');
  return tr('系统网络');
}
export const host = (v: string) => {
  try {
    return new URL(v).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
};
export const time = (v: any) =>
  v
    ? new Date(v).toLocaleString(uiLocale(), {
        month: 'numeric',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : tr('未更新');
/** Keep the part that disambiguates batch-created containers visible at narrow widths. */
export function ContainerName({ name = '', fill = false }: { name?: string; fill?: boolean }) {
  const suffix = typeof name === 'string' ? name.match(/-\d{3}$/)?.[0] : undefined;
  return (
    <span title={name} className={'container-name cut' + (fill ? ' fill' : '')}>
      {suffix ? (
        <>
          <span className="cut">{name.slice(0, -suffix.length)}</span>
          <span className="batch-suffix">{suffix}</span>
        </>
      ) : (
        name
      )}
    </span>
  );
}
export function Icon({ icon: I, title, active = false, className = '', size = 16, ...rest }: any) {
  return (
    <button
      type="button"
      className={'icon ' + (active ? 'on ' : '') + className}
      title={title}
      aria-label={title}
      {...rest}
    >
      <I size={size} />
    </button>
  );
}
export function Button({ icon: I, children, busy, className = '', type = 'button', ...rest }: any) {
  return (
    <button type={type} {...rest} className={'btn ' + className} disabled={busy || rest.disabled}>
      {busy ? <LoaderCircle size={15} className="spin" /> : I ? <I size={15} /> : null}
      {children}
    </button>
  );
}
export function Tabs({ items, value, set, small = false }: any) {
  return (
    <div className={'segments ' + (small ? 'compact' : '')}>
      {items.map(([v, label, I]: any) => (
        <button
          type="button"
          aria-pressed={v === value}
          key={v}
          title={label}
          className={value === v ? 'selected' : ''}
          onClick={() => set(v)}
        >
          {I && <I size={15} />}
          <span>{label}</span>
        </button>
      ))}
    </div>
  );
}
export function Field({ label, hint, children, wide = false }: any) {
  return (
    <label className={'field ' + (wide ? 'wide' : '')}>
      <span className="label">{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}
export function Select({ value, set, items, children, ...rest }: any) {
  return (
    <span className="select">
      <select value={value ?? ''} onChange={(e) => set(e.target.value)} {...rest}>
        {items?.map((o: any) => (
          <option key={o.value ?? o[0]} value={o.value ?? o[0]} disabled={o.disabled}>
            {o.label ?? o[1]}
          </option>
        ))}
        {children}
      </select>
      <ChevronDown size={14} />
    </span>
  );
}
export function Switch({ value, set, label, disabled = false }: any) {
  return (
    <button
      type="button"
      role="switch"
      disabled={disabled}
      aria-label={label}
      aria-checked={!!value}
      className={'switch ' + (value ? 'checked' : '')}
      onClick={() => set(!value)}
    >
      <i />
    </button>
  );
}
export function SearchBox({ value, set, hint = tr('搜索'), keys = '', id, autoFocus = false }: any) {
  return (
    <div className="searchbox">
      <Search size={15} />
      <input
        id={id}
        autoFocus={autoFocus}
        type="text"
        placeholder={hint}
        value={value}
        onChange={(e) => set(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && value) {
            e.stopPropagation();
            set('');
          }
        }}
      />
      {value ? (
        <Icon icon={X} title={tr('清空')} size={13} onClick={() => set('')} />
      ) : keys ? (
        <kbd>{keys}</kbd>
      ) : null}
    </div>
  );
}
export function Empty({ icon: I = Globe2, title, sub, children }: any) {
  return (
    <div className="empty">
      <div className="empty-icon">
        <I size={27} />
      </div>
      <h3>{title}</h3>
      {sub && <p>{sub}</p>}
      {children}
    </div>
  );
}
export function Header({ title, sub, children, count }: any) {
  return (
    <header className="heading">
      <div>
        <div className="row">
          <h1>{title}</h1>
          {count !== undefined && <span className="count">{count}</span>}
        </div>
        {sub && <p>{sub}</p>}
      </div>
      <div className="row actions">{children}</div>
    </header>
  );
}
export function Row({ title, sub, children, icon: I }: any) {
  return (
    <div className="setting-row">
      {I && <I size={18} />}
      <div className="fill">
        <strong>{title}</strong>
        {sub && <small>{sub}</small>}
      </div>
      {children}
    </div>
  );
}
export function Dialog({
  title,
  sub,
  children,
  width = 480,
  footer,
  close,
  busy = false,
  className = '',
}: any) {
  const a = useApp(),
    ref = useRef<any>(null);
  const dismiss = close || a.close;
  useEffect(() => {
    const el = ref.current;
    if (!el?.contains(document.activeElement)) el?.focus();
    const trap = (e: KeyboardEvent) => {
      if (e.key !== 'Tab' || !el || !el.contains(document.activeElement)) return;
      const ls = [
        ...el.querySelectorAll(
          'button:not([disabled]),input:not([disabled]),select,textarea,[tabindex="0"]',
        ),
      ].filter((q: any) => q.offsetWidth);
      if (!ls.length) return;
      if (e.shiftKey && (document.activeElement === ls[0] || document.activeElement === el)) {
        e.preventDefault();
        ls.at(-1).focus();
      } else if (!e.shiftKey && document.activeElement === ls.at(-1)) {
        e.preventDefault();
        ls[0].focus();
      }
    };
    document.addEventListener('keydown', trap);
    return () => document.removeEventListener('keydown', trap);
  }, []);
  return (
    <div
      className="shade"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy) dismiss();
      }}
    >
      <section
        tabIndex={-1}
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-busy={busy}
        aria-label={title}
        className={className ? `dialog ${className}` : 'dialog'}
        style={{ width }}
      >
        <div className="modal-head">
          <div className="fill">
            <h2>{title}</h2>
            {sub && <p>{sub}</p>}
          </div>
          <Icon icon={X} title={tr('关闭')} onClick={dismiss} disabled={busy} />
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </section>
    </div>
  );
}
export function Confirm({ data: d }: any) {
  const a = useApp(),
    [busy, setBusy] = useState(false);
  return (
    <Dialog
      title={d.title}
      width={410}
      busy={busy}
      footer={
        <>
          <Button onClick={a.close} disabled={busy}>
            {tr('取消')}
          </Button>
          <Button
            className={d.danger ? 'danger' : 'primary'}
            busy={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await d.do();
                a.close();
              } catch (e) {
                a.fail(e);
                setBusy(false);
              }
            }}
          >
            {d.label || tr('确定')}
          </Button>
        </>
      }
    >
      <div className="alert-row">
        {d.danger ? <AlertTriangle size={24} /> : <ShieldCheck size={24} />}
        <p>{d.message}</p>
      </div>
    </Dialog>
  );
}
export function Theme({ small = false }: any) {
  const a = useApp();
  return (
    <Tabs
      small={small}
      value={a.config.theme || 'system'}
      set={(theme: string) => a.saveConfig({ theme })}
      items={[
        ['light', tr('浅色'), Sun],
        ['system', tr('跟随系统'), Monitor],
        ['dark', tr('深色'), Moon],
      ]}
    />
  );
}
export function Site({ url }: any) {
  const h = host(url);
  if (!h) return <Globe2 size={15} />;
  const hue = [...h].reduce((s, c) => (s * 23 + c.charCodeAt(0)) | 0, 0) % 360;
  return (
    <span className="site" style={{ background: 'hsl(' + hue + ' 48% 51%)' }}>
      {h[0].toUpperCase()}
    </span>
  );
}
export function MenuItem({ icon: I, label, children, tip, active, danger, ...props }: any) {
  return (
    <button
      className={'menu-item ' + (danger ? 'red ' : '') + (active ? 'tinted' : '')}
      type="button"
      {...props}
    >
      {I && <I size={15} />}
      <span className="fill">{label || children}</span>
      {tip && <small>{tip}</small>}
      {active && <Check size={14} />}
    </button>
  );
}
export function Popover({ pos, children, width = 200, close }: any) {
  const ref = useRef<HTMLDivElement>(null);
  const [top, setTop] = useState(pos.y);
  React.useLayoutEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    const el = ref.current;
    if (!el) return;
    const options = () => Array.from(el.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'));
    const key = (ev: KeyboardEvent) => {
      if (!['ArrowUp', 'ArrowDown', 'Home', 'End', 'Tab', 'Escape'].includes(ev.key) || ev.isComposing)
        return;
      ev.preventDefault();
      ev.stopPropagation();
      if (ev.key === 'Escape') {
        close();
        return;
      }
      const targets = options(),
        count = targets.length;
      if (!count) return;
      const idx = targets.indexOf(document.activeElement as HTMLButtonElement);
      const back = ev.key === 'ArrowUp' || (ev.shiftKey && ev.key === 'Tab');
      const dest =
        ev.key === 'Home'
          ? 0
          : ev.key === 'End'
            ? count - 1
            : idx < 0
              ? back
                ? count - 1
                : 0
              : (idx + (back ? -1 : 1) + count) % count;
      targets[dest].focus();
    };
    window.addEventListener('keydown', key, true);
    if (prev?.matches(':focus-visible')) options()[0]?.focus();
    return () => {
      window.removeEventListener('keydown', key, true);
      if (el.contains(document.activeElement) && prev?.isConnected) prev.focus({ preventScroll: true });
    };
  }, []);
  React.useLayoutEffect(() => {
    const h = ref.current?.offsetHeight || 0;
    setTop(Math.max(12, Math.min(pos.y, innerHeight - 12 - h)));
  }, [pos.y]);
  return (
    <div
      className="pop-layer"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <div
        ref={ref}
        className="popup"
        style={{ width, left: Math.max(10, Math.min(pos.x, innerWidth - 10 - width)), top }}
      >
        {children}
      </div>
    </div>
  );
}
export function KeyHelp() {
  const keys = [
    [tr('在总览和容器之间切换'), '⌥ S'],
    [tr('新建容器'), '⌘ N'],
    [tr('搜索容器或聚焦地址栏'), '⌘ K'],
    [tr('地址栏'), '⌘ L'],
    [tr('新建标签页'), '⌘ T'],
    [tr('关闭当前标签页'), '⌘ W'],
    [tr('恢复刚关闭的标签页'), '⇧ ⌘ T'],
    [tr('切换标签页'), '⌃ Tab'],
    [tr('显示或隐藏侧栏'), '⌘ B'],
    [tr('页内查找'), '⌘ F'],
    [tr('添加或取消书签'), '⌘ D'],
    [tr('访问记录'), '⌘ Y'],
    [tr('下载记录'), '⌘ J'],
    [tr('设置'), '⌘ ,'],
  ];
  return (
    <Dialog title={tr('键盘快捷键')} width={470}>
      <div className="keys">
        {keys.map(([name, key]) => (
          <div className="row" key={name}>
            <span className="fill">{name}</span>
            <kbd>{key}</kbd>
          </div>
        ))}
      </div>
    </Dialog>
  );
}
