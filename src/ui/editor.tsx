import { alignedAgent, presetPlatform } from '../shared/client-platform';
import { LocaleFields } from './web-locale';
import { localePreferences, localeDraft, invalidLocaleKey } from '../shared/web-locale';
import { tr } from '../shared/i18n';
import { useLayoutEffect, useRef, useState, type KeyboardEvent, type UIEvent } from 'react';
import {
  SlidersHorizontal,
  Globe2,
  Fingerprint,
  Check,
  Plus,
  FileUp,
  ArrowRight,
  MapPin,
} from 'lucide-react';
import { api, useApp, Button, Dialog, Field, Select, Switch, names, cover } from './common';
import { NodeRoute } from './node-route';
import { initialNodeRoute } from '../shared/node-route';
import { NodeDelay, NodeToolbar, SourceSelect, useNodeList, useSubscriptionFiles } from './node-picker';
import * as P from './presets';
import { GPU_PRESET_MAP } from '../shared/gpu-presets';
import { parseGoogleMapsUrl } from '../shared/google-maps';
import { RegionAdvice, deviceOptions, devicePatch } from './region-advice';
import { AreaField } from './region-picker';
import { useLocationLibrary, useSavedPlace } from './region-service';
import { FlagText, NodeCity, flagTextOnly } from './region-flag';
import { labelForRegion, optionForRule, type AreaOption } from './region-options';
import {
  samePlace,
  sameRegion,
  regionFields,
  zoneNames,
  zoneOffset,
  langLabel,
  type Place,
} from '../shared/regions';

function fieldsFrom(env: any) {
  const f = env?.fingerprint || {};
  return {
    ...f,
    userAgent: env?.userAgent || '',
    screenPreset: f.screenWidth ? f.screenWidth + 'x' + f.screenHeight : '',
    geoLatitude: f.latitude,
    geoLongitude: f.longitude,
  };
}
function actualFp(f: any) {
  const obj: any = { ...localePreferences(localeDraft(f)) };
  for (const k of [
    'timezone',
    'language',
    'platform',
    'architecture',
    'networkEffectiveType',
    'gpuVendor',
    'gpuRenderer',
  ])
    if (f[k]) obj[k] = f[k];
  for (const k of [
    'hardwareConcurrency',
    'deviceMemory',
    'screenRefreshRate',
    'maxTouchPoints',
    'devicePixelRatio',
    'batteryLevel',
    'colorDepth',
    'canvasSeed',
    'webglSeed',
  ])
    if (f[k] !== '' && f[k] != null) obj[k] = Number(f[k]);
  if (f.batteryCharging !== '' && f.batteryCharging != null)
    obj.batteryCharging = String(f.batteryCharging) === 'true';
  if (f.geoLatitude !== '' && f.geoLongitude !== '' && f.geoLatitude != null && f.geoLongitude != null) {
    obj.latitude = Number(f.geoLatitude);
    obj.longitude = Number(f.geoLongitude);
  }
  if (f.screenPreset) {
    const v = f.screenPreset.split('x');
    obj.screenWidth = +v[0];
    obj.screenHeight = +v[1];
  }
  return obj;
}
function makeOverride(f: any) {
  const actual = actualFp(f);
  const { screenWidth, screenHeight, latitude, longitude, ...other } = actual;
  return {
    ...other,
    screenPreset: f.screenPreset,
    geoLatitude: latitude,
    geoLongitude: longitude,
    geoPreset: f.geoPreset,
    userAgent: f.userAgent?.trim() || undefined,
  };
}
function suggestedName(items: { name: string }[]) {
  const used = new Set(items.map((e) => e.name));
  let i = items.length + 1;
  while (used.has(tr('容器 {0}', i))) i++;
  return tr('容器 {0}', i);
}
const editorTabs = () =>
  [
    ['general', tr('常规'), SlidersHorizontal],
    ['proxy', tr('网络代理'), Globe2],
    ['fp', tr('浏览器指纹'), Fingerprint],
  ] as const;
type EditorPage = ReturnType<typeof editorTabs>[number][0];

function EditorTabs({ value, set }: { value: EditorPage; set: (v: EditorPage) => void }) {
  const tabs = editorTabs();
  const index = tabs.findIndex(([key]) => key === value);
  function navigate(event: KeyboardEvent<HTMLDivElement>) {
    if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    const n = tabs.length;
    let next;
    switch (event.key) {
      case 'ArrowLeft':
        next = (index + n - 1) % n;
        break;
      case 'ArrowRight':
        next = (index + 1) % n;
        break;
      case 'Home':
        next = 0;
        break;
      case 'End':
        next = n - 1;
        break;
      default:
        return;
    }
    event.preventDefault();
    event.currentTarget.querySelectorAll('button')[next].focus({ preventScroll: true });
    set(tabs[next][0]);
  }
  return (
    <div className="editnav">
      <div className="segments" role="tablist" aria-label={tr('容器设置')} onKeyDown={navigate}>
        <span
          className="editor-slider"
          aria-hidden="true"
          style={{ transform: `translateX(${index * 100}%)` }}
        />
        {tabs.map(([key, label, Icon]) => (
          <button
            type="button"
            role="tab"
            id={'editor-tab-' + key}
            key={key}
            aria-selected={value === key}
            aria-controls="editor-pane"
            tabIndex={value === key ? 0 : -1}
            title={label}
            className={value === key ? 'selected' : ''}
            onClick={() => set(key)}
          >
            <Icon size={15} />
            <span>{label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

export function Editor({ data: d }: any) {
  const a = useApp(),
    base = d.e || d.copy,
    editing = !!d.e,
    running = a.live[base?.id] && editing;
  const [pg, page] = useState<EditorPage>(d.tab || 'general'),
    [busy, b] = useState(false);
  const nameField = useRef<HTMLInputElement>(null);
  const form = useRef<HTMLDivElement>(null);
  const nodes = useRef<HTMLDivElement>(null);
  const offsets = useRef({ general: 0, proxy: 0, fp: 0, nodes: 0 });
  // Focus the name only on first open. Returning to General should leave focus on the tab.
  useLayoutEffect(() => {
    nameField.current?.focus({ preventScroll: true });
  }, []);
  useLayoutEffect(() => {
    if (form.current) form.current.scrollTop = offsets.current[pg];
    if (nodes.current) nodes.current.scrollTop = offsets.current.nodes;
    if (
      document.activeElement === document.body ||
      document.activeElement?.matches('.editnav [role="tab"]')
    ) {
      document.getElementById('editor-tab-' + pg)?.focus({ preventScroll: true });
    }
  }, [pg]);
  const panel = {
    ref: form,
    id: 'editor-pane',
    role: 'tabpanel',
    className: 'edit-form editor-pane',
    'aria-labelledby': 'editor-tab-' + pg,
    onScroll: (event: UIEvent<HTMLDivElement>) => {
      offsets.current[pg] = event.currentTarget.scrollTop;
    },
  };
  const [e, set] = useState<any>({
    name: editing ? base.name : d.copy ? tr('{0} 副本', base.name) : suggestedName(a.envs),
    homePage: base?.homePage || '',
    notes: base?.notes || '',
    count: 1,
    cover: base?.cover ?? a.envs.length % 6,
    proxyMode: base?.proxyMode || '',
    proxySimple: base?.proxySimple || '',
    proxyNodeId: base?.proxyNodeId || '',
    proxyInterface: initialNodeRoute(d.e),
    proxySourceId: base?.proxySourceId || '',
  });
  const [fp, f] = useState<any>(fieldsFrom(d.e)),
    [loc, L] = useState<Place | null>(null),
    [device, D] = useState(''),
    [gpu, G] = useState(
      Object.keys(GPU_PRESET_MAP).find((k) => GPU_PRESET_MAP[k].renderer === fp.gpuRenderer) || '',
    ),
    [maps, mp] = useState('');
  const [beforeRegion, rememberRegion] = useState<any>(null);
  const library = useLocationLibrary(a.nodes, e.proxyMode === 'simple' ? e.proxySimple : '');
  const sourcePlace = useSavedPlace(base?.fingerprint);
  const resolved =
    loc && samePlace(fp, loc) ? loc : sourcePlace && samePlace(fp, sourcePlace) ? sourcePlace : null;
  const view = useNodeList(base?.proxySourceId, library.hints);
  const { add, upload, reading } = useSubscriptionFiles((items) =>
    view.pick(items.length === 1 ? items[0].id : ''),
  );
  const [mirror, m] = useState(false);
  useLayoutEffect(() => {
    offsets.current.nodes = 0;
    if (nodes.current) nodes.current.scrollTop = 0;
  }, [view.filter, view.scope, view.order, e.proxyMode]);
  const change = (v: any) => set((s: any) => ({ ...s, ...v }));
  const update = (v: any) => {
    rememberRegion(null);
    f((s: any) => {
      const next = { ...s, ...v, edited: true };
      if (v.platform && !('userAgent' in v) && s.userAgent?.trim())
        next.userAgent = alignedAgent(s.userAgent, v.platform);
      return next;
    });
  };
  const node = a.nodes.find((n: any) => n.id === e.proxyNodeId);
  const options = view.list;
  const runtime = editing ? a.live[base.id] : undefined;
  const sameLiveNode =
    runtime?.proxyMode === 'mihomo' &&
    e.proxyMode === 'mihomo' &&
    runtime.proxyNodeId === e.proxyNodeId &&
    runtime.proxySourceId === e.proxySourceId;
  const reconnect = sameLiveNode && (runtime.proxyInterface || '') !== e.proxyInterface;
  const deviceFor = (value: string) => P.DEVICE_PRESETS.find((item) => item.value === value)?.gpu || '';
  const setDevice = (k: string) => {
    D(k);
    if (!k) return;
    G(deviceFor(k));
    update(devicePatch(k, a.engine));
  };
  const applyRegion = (place: Place, template?: string) => {
    rememberRegion({ loc, fp, device, gpu });
    L(place);
    if (template) {
      D(template);
      G(deviceFor(template));
    }
    f({ ...fp, ...regionFields(place), ...(template ? devicePatch(template, a.engine) : {}) });
  };
  const undoRegion = () => {
    if (!beforeRegion) return;
    L(beforeRegion.loc);
    D(beforeRegion.device);
    G(beforeRegion.gpu);
    f(beforeRegion.fp);
    rememberRegion(null);
  };
  const initial = fieldsFrom(editing || mirror ? base : null);
  const setPlace = (item: AreaOption, all: boolean) => {
    if (item.reset) {
      L(null);
      update({
        geoPreset: '',
        geoLatitude: initial.geoLatitude,
        geoLongitude: initial.geoLongitude,
        ...(all ? { timezone: initial.timezone, language: initial.language } : {}),
      });
    } else if (item.place && all) applyRegion(item.place);
    else if (item.place || item.rule) {
      const target = item.place || item.rule;
      L(item.place || null);
      update({
        geoPreset: item.rule?.id || '',
        geoLatitude: target.latitude,
        geoLongitude: target.longitude,
      });
    }
  };
  const customPlace = a.config.geoRules.find(
    (item: any) =>
      item.id === fp.geoPreset ||
      (fp.geoLatitude !== '' &&
        fp.geoLongitude !== '' &&
        item.latitude === Number(fp.geoLatitude) &&
        item.longitude === Number(fp.geoLongitude)),
  );
  const coords = resolved
    ? { id: resolved.id, label: labelForRegion(resolved), cc: resolved.cc, sub: resolved.english }
    : customPlace
      ? optionForRule(customPlace, true)
      : fp.geoLatitude != null &&
          fp.geoLatitude !== '' &&
          fp.geoLongitude != null &&
          fp.geoLongitude !== ''
        ? { id: 'custom', label: tr('自定义坐标 · {0}, {1}', fp.geoLatitude, fp.geoLongitude) }
        : undefined;
  const selectedRegion = resolved && sameRegion(fp, resolved) ? coords : undefined;
  const selectedNode =
    e.proxyMode === 'simple' && e.proxySimple.trim()
      ? '@manual'
      : e.proxyMode === 'mihomo' && node?.sourceId === e.proxySourceId
        ? node?.id || ''
        : '';
  const recommendation = {
    nodeId: selectedNode,
    manual: e.proxyMode === 'simple',
    library,
    fp,
    place: resolved,
    apply: applyRegion,
    device,
    allowUndo: !!beforeRegion,
    undo: undoRegion,
  };
  const code = fp.language?.split('-')?.at(-1);
  const activeZone = a.config.timezoneRules.find((r: any) => r.timezoneId === fp.timezone);
  const activeLang = fp.language
    ? {
        id: fp.language,
        label: langLabel(fp.language) + ' · ' + fp.language,
        cc: /^[A-Z]{2}$/.test(code) ? code : '',
      }
    : undefined;
  const zone = fp.timezone
    ? {
        id: fp.timezone,
        label: fp.timezone + ' · ' + zoneOffset(fp.timezone),
        sub: activeZone ? optionForRule(activeZone, false).label : '',
        cc: zoneNames[fp.timezone]?.[0],
      }
    : undefined;
  const save = async (enter = false) => {
    if (!e.name.trim()) {
      page('general');
      a.toast(tr('请填写容器名称'), true);
      return;
    }
    if (!editing && (!Number.isInteger(Number(e.count)) || e.count < 1 || e.count > 100)) {
      page('general');
      a.toast(tr('可以一次创建 1 到 100 个容器'), true);
      return;
    }
    if (e.proxyMode === 'mihomo' && (!node || node.sourceId !== e.proxySourceId)) {
      page('proxy');
      a.toast(tr('请选择代理节点'), true);
      return;
    }
    if (
      e.proxyMode === 'simple' &&
      !/^(?:(?:https?|socks5h?):\/\/)?(?:[\w.-]+|\[[a-f\d:]+\]):\d{1,5}\/?$/i.test(e.proxySimple.trim())
    ) {
      page('proxy');
      a.toast(tr('请填写正确的代理地址和端口'), true);
      return;
    }
    if (
      e.proxyMode === 'simple' &&
      (+e.proxySimple.split(':').pop().replace('/', '') > 65535 ||
        !+e.proxySimple.split(':').pop().replace('/', ''))
    ) {
      page('proxy');
      a.toast(tr('端口应在 1 到 65535 之间'), true);
      return;
    }
    if (
      e.homePage.trim() &&
      !/^https?:\/\/[^ ]+/i.test(e.homePage.trim()) &&
      !/^[\w.-]+\.\w+(\/.*)?$/.test(e.homePage.trim())
    ) {
      page('general');
      a.toast(tr('请填写有效的网页地址'), true);
      return;
    }
    const invalid = invalidLocaleKey(localeDraft(fp));
    if (invalid) {
      page('fp');
      a.toast(tr('请检查语言代码和备用语言列表'), true);
      requestAnimationFrame(() => {
        const field = form.current?.querySelector<HTMLInputElement>('[data-locale="' + invalid + '"]');
        field?.scrollIntoView({ block: 'center' });
        field?.focus({ preventScroll: true });
      });
      return;
    }
    const lat = fp.geoLatitude,
      lon = fp.geoLongitude;
    if (
      (lat != null && lat !== '' && !Number.isFinite(+lat)) ||
      (lon != null && lon !== '' && !Number.isFinite(+lon)) ||
      (lat == null || lat === '') !== (lon == null || lon === '') ||
      Math.abs(+lat) > 90 ||
      Math.abs(+lon) > 180
    ) {
      page('fp');
      a.toast(tr('请检查经纬度'), true);
      return;
    }
    const data = {
      ...e,
      name: e.name.trim(),
      count: Number(e.count),
      homePage: e.homePage.trim(),
      proxySimple: e.proxyMode === 'simple' ? e.proxySimple.trim() : '',
      proxyNodeId: e.proxyMode === 'mihomo' ? e.proxyNodeId : '',
      proxySourceId: e.proxyMode === 'mihomo' ? e.proxySourceId : '',
      proxyInterface: e.proxyMode === 'mihomo' ? e.proxyInterface : '',
    };
    b(true);
    try {
      let v;
      if (editing) {
        const fields = {
          ...data,
          userAgent: fp.userAgent?.trim() || base.userAgent,
          fingerprint: { ...base.fingerprint, ...actualFp(fp) },
        };
        delete fields.count;
        v = await api.envUpdate(base.id, fields);
        if (reconnect) {
          try {
            await api.envRestartProxy(base.id);
          } catch (err) {
            await a.refresh();
            a.fail(err);
            return;
          }
        }
      } else {
        const req = { ...data, fpOverride: makeOverride(fp) };
        v = await api.envCreate(req);
        if (d.copy && mirror)
          for (const item of Array.isArray(v) ? v : [v])
            await api.envUpdate(item.id, {
              fingerprint: { ...base.fingerprint, ...actualFp(fp) },
              userAgent: fp.userAgent || base.userAgent,
            });
      }
      await a.refresh();
      a.close();
      if (enter && !Array.isArray(v)) a.enter(v);
      else
        a.toast(
          reconnect
            ? tr('节点连接已更新，其他设置在重启容器后生效')
            : running
              ? tr('已保存，关闭并重新开启容器后生效')
              : editing
                ? tr('已保存容器设置')
                : tr('已创建 {0} 个容器', data.count),
        );
    } catch (err) {
      a.fail(err);
    } finally {
      b(false);
    }
  };
  const coord = (label: string, k: string) => (
    <Field label={label}>
      <input
        type="number"
        step="any"
        value={fp[k] ?? ''}
        min={k === 'geoLatitude' ? -90 : -180}
        max={k === 'geoLatitude' ? 90 : 180}
        placeholder={editing ? tr('保持原值') : tr('随机')}
        onChange={(v) => update({ [k]: v.target.value, geoPreset: '' })}
      />
    </Field>
  );
  const choose = (label: string, k: string, opts: any[]) => {
    const val = fp[k] == null ? '' : String(fp[k]);
    const items = [...opts];
    if (val && !items.some((o) => String(o.value) === val)) items.push({ value: val, label: val });
    if (editing && items[0]?.value === '') items[0] = { value: '', label: tr('保持原值') };
    return (
      <Field label={label}>
        <Select value={val} items={items} set={(v: string) => update({ [k]: v, edited: true })} />
      </Field>
    );
  };
  return (
    <Dialog
      className="container-editor"
      width={670}
      title={editing ? tr('编辑容器') : d.copy ? tr('复制容器配置') : tr('新建容器')}
      sub={tr('所在空间 · {0}', a.workspace.name)}
      busy={busy}
      footer={
        <>
          {pg === 'proxy' && e.proxyMode === 'mihomo' ? (
            <>
              <NodeRoute
                runtime={runtime}
                nodeId={e.proxyNodeId}
                mode={e.proxyInterface}
                busy={busy}
                change={(proxyInterface) => change({ proxyInterface })}
              />
              {running && (
                <small>
                  {reconnect ? tr('保存后立即重连此节点') : sameLiveNode ? '' : tr('重启容器后生效')}
                </small>
              )}
            </>
          ) : (
            running && <small className="fill">{tr('网络和指纹修改在重启容器后生效')}</small>
          )}
          <Button disabled={busy} onClick={a.close}>
            {tr('取消')}
          </Button>
          {!editing && Number(e.count) === 1 && (
            <Button onClick={() => save(true)} disabled={busy}>
              {tr('创建并进入')}
            </Button>
          )}
          <Button className="primary" data-action="save" busy={busy} onClick={() => save()}>
            {editing
              ? tr('保存更改')
              : d.copy
                ? tr('复制')
                : Number(e.count) > 1
                  ? tr('创建 {0} 个容器', e.count)
                  : tr('创建容器')}
          </Button>
        </>
      }
    >
      <EditorTabs value={pg} set={page} />
      {pg === 'general' && (
        <div {...panel}>
          <div className="form-grid">
            <Field label={tr('容器名称')} wide={editing}>
              <input
                id="envName"
                ref={nameField}
                maxLength={100}
                value={e.name}
                onFocus={(ev) => ev.target.select()}
                onChange={(ev) => change({ name: ev.target.value })}
                onKeyDown={(ev) => {
                  if (ev.key === 'Enter' && !ev.nativeEvent.isComposing) save();
                }}
              />
            </Field>
            {!editing && (
              <Field label={tr('创建数量')}>
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={e.count}
                  onChange={(ev) => change({ count: ev.target.value })}
                />
              </Field>
            )}
          </div>
          <div className="field">
            <span className="label">{tr('容器封面')}</span>
            <div className="covers">
              {names().map((v, i) => (
                <button
                  className={i === e.cover ? 'picked' : ''}
                  key={v}
                  title={v}
                  onClick={() => change({ cover: i })}
                >
                  <img src={cover(i)} />
                  {i === e.cover && (
                    <span>
                      <Check size={12} />
                    </span>
                  )}
                </button>
              ))}
            </div>
          </div>
          <Field label={tr('启动页')}>
            <input
              placeholder={a.config.homePage || tr('默认使用容器起始页')}
              value={e.homePage}
              onChange={(v) => change({ homePage: v.target.value })}
            />
          </Field>
          <Field label={tr('备注')}>
            <textarea
              rows={2}
              value={e.notes}
              maxLength={3000}
              placeholder={tr('选填')}
              onChange={(v) => change({ notes: v.target.value })}
            />
          </Field>
          <button className="go-row" onClick={() => page('proxy')}>
            <Globe2 size={16} />
            {tr('网络代理')}
            <span className="fill" />
            <span className="cut">
              {e.proxyMode === 'mihomo' ? (
                node ? (
                  <FlagText text={(view.labels.get(node.sourceId) || '') + ' · ' + node.name} />
                ) : (
                  tr('请选择节点')
                )
              ) : e.proxyMode === 'simple' ? (
                tr('手动代理')
              ) : (
                tr('系统网络')
              )}
            </span>
            <ArrowRight size={15} />
          </button>
          {d.copy && (
            <RowMirror
              mirror={mirror}
              m={(next: boolean) => {
                m(next);
                const fields = fieldsFrom(next ? base : null);
                f(fields);
                D('');
                L(null);
                rememberRegion(null);
                G(
                  Object.keys(GPU_PRESET_MAP).find(
                    (k) => GPU_PRESET_MAP[k].renderer === fields.gpuRenderer,
                  ) || '',
                );
              }}
            />
          )}
        </div>
      )}
      {pg === 'proxy' && (
        <div {...panel}>
          <div className="pick-method">
            {[
              ['', tr('系统网络'), tr('使用 macOS 默认连接')],
              ['mihomo', tr('订阅代理'), tr('绑定到独立节点')],
              ['simple', tr('手动代理'), tr('HTTP 或 SOCKS5')],
            ].map(([k, title, h]) => (
              <button
                className={e.proxyMode === k ? 'picked' : ''}
                key={k}
                onClick={() => change({ proxyMode: k })}
              >
                <strong>{title}</strong>
                <small>{h}</small>
              </button>
            ))}
          </div>
          {!e.proxyMode && (
            <p className="note">
              {tr(
                '此容器会沿用 Mac 的网络设置。如需独立出口，请选择订阅中的节点，或填写单独的代理地址。',
              )}
            </p>
          )}
          {e.proxyMode === 'simple' && (
            <Field
              label={tr('代理地址')}
              hint={tr('支持 HTTP、HTTPS、SOCKS5 的主机与端口。需要认证的节点请使用订阅。')}
            >
              <input
                placeholder="socks5://127.0.0.1:1080"
                value={e.proxySimple}
                onChange={(v) => change({ proxySimple: v.target.value })}
              />
            </Field>
          )}
          {e.proxyMode === 'simple' && <RegionAdvice {...recommendation} />}
          {e.proxyMode === 'mihomo' && (
            <>
              <div className="row editor-sources">
                {a.sources.length > 0 && <SourceSelect view={view} />}
                <span
                  className="fill cut current-node"
                  title={
                    node ? flagTextOnly(view.labels.get(node.sourceId) + ' · ' + node.name) : undefined
                  }
                >
                  {node ? (
                    <FlagText
                      text={tr('已选 · {0} / {1}', view.labels.get(node.sourceId) || '', node.name)}
                    />
                  ) : a.sources.length ? (
                    tr('请选择节点')
                  ) : (
                    ''
                  )}
                </span>
                <Button icon={Plus} data-action="addSub" onClick={add}>
                  {tr('添加订阅')}
                </Button>
                <Button icon={FileUp} data-action="importFile" busy={reading} onClick={upload}>
                  {tr('导入文件')}
                </Button>
              </div>
              {a.sources.length > 0 && <NodeToolbar view={view} compact />}
              {a.sources.length > 0 && <RegionAdvice {...recommendation} />}
              <div
                className="pick-nodes"
                ref={nodes}
                onScroll={(event) => {
                  offsets.current.nodes = event.currentTarget.scrollTop;
                }}
              >
                {options.map((n: any) => (
                  <button
                    key={n.id}
                    className={n.id === e.proxyNodeId ? 'selected' : ''}
                    data-node={n.id}
                    aria-pressed={n.id === e.proxyNodeId}
                    onClick={() => change({ proxyNodeId: n.id, proxySourceId: n.sourceId })}
                  >
                    <span className="cut fill">
                      <FlagText text={n.name} />
                    </span>
                    <small
                      className="cut picker-source"
                      title={flagTextOnly(view.labels.get(n.sourceId) || '')}
                    >
                      <FlagText text={view.labels.get(n.sourceId) || ''} />
                    </small>
                    <NodeCity hint={library.hints[n.id]} type={n.type} />
                    <NodeDelay node={n} />
                    <span className="node-check">{n.id === e.proxyNodeId && <Check size={15} />}</span>
                  </button>
                ))}
                {!options.length && (
                  <p className="note">
                    {a.sources.length
                      ? tr('未找到节点')
                      : tr('添加订阅链接，或导入 TXT 链接列表、Clash YAML 文件。')}
                  </p>
                )}
              </div>
            </>
          )}
        </div>
      )}
      {pg === 'fp' && (
        <div {...panel}>
          <div className="form-grid">
            <AreaField
              kind="region"
              library={library}
              candidates={library.hints[selectedNode]?.places}
              value={selectedRegion?.id || ''}
              display={selectedRegion}
              resetText={editing ? tr('还原地区') : tr('随机地区')}
              onSelect={(item) => setPlace(item, true)}
            />
            <Field label={tr('设备预设')}>
              <Select
                value={device}
                set={setDevice}
                items={deviceOptions()}
                aria-label={tr('设备预设')}
              />
            </Field>
            {(selectedNode || resolved || e.proxyMode === 'simple' || beforeRegion) && (
              <RegionAdvice {...recommendation} forFingerprint />
            )}
            <h4 className="wide">{tr('地区与语言')}</h4>
            <AreaField
              kind="zone"
              library={library}
              value={fp.timezone || ''}
              display={zone}
              resetText={editing ? tr('还原时区') : tr('随机时区')}
              onSelect={(item) => update({ timezone: item.reset ? initial.timezone : item.id })}
            />
            <AreaField
              kind="language"
              library={library}
              value={fp.language || ''}
              display={activeLang}
              resetText={editing ? tr('还原语言') : tr('随机语言')}
              onSelect={(item) => update({ language: item.reset ? initial.language : item.id })}
            />
            <LocaleFields
              draft={fp}
              library={library}
              update={update}
              sharedStartupReady={a.sharedStartupReady}
            />
            <AreaField
              kind="coordinates"
              library={library}
              wide
              candidates={library.hints[selectedNode]?.places}
              value={coords?.id || ''}
              display={coords}
              resetText={editing ? tr('还原坐标') : tr('随机地点')}
              onSelect={(item) => setPlace(item, false)}
            />
            {coord(tr('纬度'), 'geoLatitude')}
            {coord(tr('经度'), 'geoLongitude')}
            <div className="wide row">
              <input
                className="fill"
                placeholder={tr('粘贴 Google 地图链接解析坐标')}
                value={maps}
                onChange={(e) => mp(e.target.value)}
              />
              <Button
                icon={MapPin}
                onClick={() => {
                  const v = parseGoogleMapsUrl(maps);
                  if (v) update({ geoLatitude: v.latitude, geoLongitude: v.longitude, geoPreset: '' });
                  else a.toast(tr('未找到经纬度，请使用完整地图链接'), true);
                }}
              >
                {tr('解析')}
              </Button>
            </div>
            <h4 className="wide">{tr('浏览器与设备')}</h4>
            <Field wide label="User-Agent">
              <Select
                value={P.UA_OPTIONS.some((x) => x.value === fp.userAgent) ? fp.userAgent : 'custom'}
                items={[...P.UA_OPTIONS, { value: 'custom', label: tr('自定义') }]}
                set={(v: string) => {
                  const platform = presetPlatform(v);
                  update({ userAgent: v === 'custom' ? ' ' : v, ...(platform ? { platform } : {}) });
                }}
              />
              <textarea
                rows={2}
                value={fp.userAgent || ''}
                onChange={(v) => update({ userAgent: v.target.value, edited: true })}
                placeholder={editing ? tr('保持原值') : tr('随机生成，可输入自定义值')}
              />
            </Field>
            {choose(tr('系统平台'), 'platform', P.PLATFORM_OPTIONS)}
            {choose(tr('处理器架构'), 'architecture', P.ARCH_OPTIONS)}
            {choose(tr('硬件并发数'), 'hardwareConcurrency', P.HARDWARE_OPTIONS)}
            {choose(tr('内存'), 'deviceMemory', P.MEMORY_OPTIONS)}
            {choose(tr('屏幕尺寸'), 'screenPreset', P.SCREEN_OPTIONS)}
            {choose(tr('屏幕刷新率'), 'screenRefreshRate', P.REFRESH_RATE_OPTIONS)}
            {choose(tr('设备像素比'), 'devicePixelRatio', P.DPR_OPTIONS)}
            {choose(tr('触控点数'), 'maxTouchPoints', P.TOUCH_OPTIONS)}
            {choose(tr('连接类型'), 'networkEffectiveType', P.NETWORK_OPTIONS)}
            {choose(tr('充电状态'), 'batteryCharging', P.CHARGING_OPTIONS)}
            {choose(tr('剩余电量'), 'batteryLevel', P.BATTERY_OPTIONS)}
            <Field label={tr('显卡预设')}>
              <Select
                value={gpu}
                set={(v: string) => {
                  G(v);
                  update({
                    gpuRenderer: GPU_PRESET_MAP[v]?.renderer || '',
                    gpuVendor: GPU_PRESET_MAP[v]?.vendor || '',
                  });
                }}
                items={[
                  ['', editing ? tr('当前值或自定义') : tr('随机或自定义')],
                  ...Object.entries(GPU_PRESET_MAP).map(([k, v]) => [k, v.label]),
                ]}
              />
            </Field>
            <Field label="GPU Vendor" wide>
              <input
                value={fp.gpuVendor || ''}
                placeholder={tr('自定义显卡厂商')}
                onChange={(v) => {
                  G('');
                  update({ gpuVendor: v.target.value });
                }}
              />
            </Field>
            <Field label="GPU Renderer" wide>
              <input
                value={fp.gpuRenderer || ''}
                placeholder={tr('自定义渲染器')}
                onChange={(v) => {
                  G('');
                  update({ gpuRenderer: v.target.value });
                }}
              />
            </Field>
            {base && (
              <div className="wide note">
                {tr(
                  'Canvas 种子 {0}　·　WebGL 种子 {1}·　色深 {2} 位',
                  base.fingerprint.canvasSeed,
                  base.fingerprint.webglSeed,
                  base.fingerprint.colorDepth,
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </Dialog>
  );
}
function RowMirror({ mirror, m }: any) {
  return (
    <div className="row">
      <small className="fill">{tr('沿用原容器的指纹。仅复制配置，不复制登录或网站数据。')}</small>
      <Switch label={tr('沿用原指纹')} value={mirror} set={m} />
    </div>
  );
}
