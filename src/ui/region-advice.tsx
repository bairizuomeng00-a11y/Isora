import { webLocales, localeDraft } from '../shared/web-locale';
import { tr } from '../shared/i18n';
import { useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  ChevronRight,
  MapPin,
  MapPinCheck,
  TriangleAlert,
  LoaderCircle,
  Undo2,
} from 'lucide-react';
import { Button, Dialog, Select, useApp } from './common';
import { AreaMenu, RegionDetails } from './region-picker';
import { labelForRegion } from './region-options';
import { Flag } from './region-flag';
import type { LocationLibrary } from './region-service';
import {
  regionLabel,
  cityLabel,
  areaLabel,
  zoneOffset,
  sameRegion,
  countryLabel,
  hintSource,
  type Place,
  type Suggestion,
} from '../shared/regions';
import { GPU_PRESET_MAP } from '../shared/gpu-presets';
import { DEVICE_PRESETS } from './presets';

export function devicePatch(k: string, engine?: string) {
  const r = DEVICE_PRESETS.find((p) => p.value === k);
  if (!r?.ua) return {};
  const g = GPU_PRESET_MAP[r.gpu!];
  return {
    userAgent:
      engine && /^\d+\./.test(engine)
        ? r.ua.replace(/Chrome\/\d+(?:\.\d+){3}/, 'Chrome/' + engine.split('.')[0] + '.0.0.0')
        : r.ua,
    screenPreset: r.screen,
    hardwareConcurrency: r.hw,
    deviceMemory: r.mem,
    screenRefreshRate: r.rate,
    platform: r.platform,
    architecture: r.arch,
    maxTouchPoints: r.touch,
    devicePixelRatio: r.dpr,
    networkEffectiveType: r.net,
    batteryCharging: r.charging,
    batteryLevel: r.battery,
    gpuVendor: g?.vendor,
    gpuRenderer: g?.renderer,
  };
}
export const deviceOptions = () =>
  DEVICE_PRESETS.map((p) => ({
    value: p.value,
    label: p.label.replace(/^[^\x00-\x7F]+\s+/, ''),
  }));
type Apply = (place: Place, device?: string) => void;
interface AdviceProps {
  library: LocationLibrary;
  nodeId: string;
  place?: Place | null;
  fp: any;
  apply: Apply;
  device: string;
  manual?: boolean;
  allowUndo?: boolean;
  undo: () => void;
  forFingerprint?: boolean;
}
export function RegionAdvice({
  library,
  nodeId,
  place,
  fp,
  apply,
  device,
  manual,
  allowUndo,
  undo,
  forFingerprint,
}: AdviceProps) {
  const hint = library.hints[nodeId];
  const candidates = hint?.places || [];
  const first = candidates[0];
  const [choose, setChoose] = useState<HTMLElement | null>(null);
  const [preview, view] = useState<Place | null>(null);
  const conflict = hint?.kind === 'conflict',
    multiple = hint?.kind === 'multiple';
  const missing = !!nodeId && library.loading;
  const inactive = !nodeId && !manual && !forFingerprint;
  const matched = place && sameRegion(fp, place);
  const chosen =
    matched &&
    (first?.id === place.id || ((multiple || conflict) && candidates.some((p) => p.id === place.id)));
  const available = !!first && !missing;
  const review = (multiple || conflict) && !chosen;
  const selected = !!place && (chosen || (forFingerprint && matched) || (!available && !inactive));
  const p = selected ? place : first;
  const warning = review && !selected;
  const title = inactive
    ? tr('按代理节点推荐地区')
    : missing
      ? tr('正在识别节点地点…')
      : warning
        ? labelForRegion(first)
        : p
          ? labelForRegion(p)
          : manual
            ? tr('手动代理 · 选择目标地点')
            : tr('未识别到确定地点');
  const detail = inactive
    ? tr('选择节点后可预览时区、语言、坐标与设备设置')
    : missing
      ? tr('正在查询本机地址库')
      : warning
        ? conflict
          ? (hint.entry && hint.entry.id !== first.id
              ? tr('入口可能在{0}', cityLabel(hint.entry))
              : tr('{0} 标注冲突', hint.countries.map(countryLabel).join(' / '))) +
            ' · ' +
            first.timezone
          : tr(
              '{0} · {1} · {2} 个同名地点',
              areaLabel(first) || first.english,
              first.timezone,
              candidates.length,
            )
        : p
          ? [
              !selected && hint
                ? hintSource(hint)
                : selected && !chosen && first
                  ? tr('节点建议 {0}', cityLabel(first))
                  : '',
              p.timezone,
              zoneOffset(p.timezone),
              p.language,
            ]
              .filter(Boolean)
              .join(' · ')
          : library.error
            ? tr('地址库载入失败，可在浏览器指纹中手动设置')
            : tr('可从离线地址库选择，代理地址不会上传');
  const open = (target: HTMLElement) => setChoose(target);
  const useTarget = (target: Place, template?: string) => {
    apply(target, template);
    view(null);
  };
  return (
    <div
      className={
        'region-advice' +
        (forFingerprint ? ' wide' : '') +
        (warning ? ' caution' : '') +
        (selected && matched ? ' applied' : '')
      }
      data-hint={inactive ? 'empty' : missing ? 'loading' : hint?.kind || 'manual'}
    >
      <div className="advice-emblem">
        {inactive ? (
          <MapPin size={17} />
        ) : missing ? (
          <LoaderCircle size={16} className="spin" />
        ) : p ? (
          <Flag cc={p.cc} />
        ) : (
          <MapPinCheck size={17} />
        )}
      </div>
      <div className="fill" aria-live="polite">
        <div className="advice-title">
          {warning && (
            <span>
              <TriangleAlert size={12} />
              {tr('待确认')}
            </span>
          )}
          {!inactive && !missing && !warning && p && (
            <span>{selected && matched ? tr('已选地区') : selected ? tr('已调整') : tr('推荐')}</span>
          )}
          <strong className="cut" title={title}>
            {title}
          </strong>
        </div>
        <small className="cut" title={detail}>
          {detail}
        </small>
      </div>
      {!inactive && !missing && (
        <>
          {allowUndo && (
            <button
              type="button"
              className="undo-region"
              title={tr('撤销上次应用')}
              aria-label={tr('撤销上次应用')}
              onClick={undo}
            >
              <Undo2 size={14} />
            </button>
          )}
          {p && (
            <button
              type="button"
              data-action="previewRegion"
              className="region-review"
              onClick={() => view(p)}
            >
              {tr('全部设置')}
              <ChevronRight size={13} />
            </button>
          )}
          {warning || !p ? (
            <Button data-action="reviewPlaces" onClick={(ev: any) => open(ev.currentTarget)}>
              {warning ? tr('确认地点') : tr('选择地点')}
            </Button>
          ) : !selected || !matched ? (
            <Button data-action="applyRegion" onClick={() => useTarget(p)}>
              {tr('应用地区')}
            </Button>
          ) : (
            <button
              type="button"
              className="region-pick-again"
              data-action="reviewPlaces"
              onClick={(ev) => open(ev.currentTarget)}
            >
              <Check size={14} />
              {tr('更换')}
            </button>
          )}
        </>
      )}
      {choose && (
        <AreaMenu
          kind="region"
          library={library}
          candidates={candidates}
          value={place?.id || ''}
          initial={candidates.length && warning ? 'candidates' : 'all'}
          anchor={choose}
          close={() => setChoose(null)}
          onSelect={(item) => {
            if (item.place) view(item.place);
          }}
        />
      )}
      {preview && (
        <FullRecommendation
          fp={fp}
          hint={hint}
          target={preview}
          device={device}
          close={() => view(null)}
          apply={useTarget}
        />
      )}
    </div>
  );
}

function origin(target: Place, hint?: Suggestion) {
  if (!hint?.places.some((p) => p.id === target.id)) return tr('手动选择的地点，坐标取自城市参考点。');
  if (hint.source === 'custom' && target.id === hint.places[0].id)
    return tr('已在代理与订阅中为此节点指定推荐城市。');
  if (hint.kind === 'conflict')
    return hint.entry
      ? tr('节点标注与入口信息有出入。入口 IP 可能在{0}，请核对实际出口。', regionLabel(hint.entry))
      : tr('节点标注包含多个地区，应用前请核对目标城市。');
  if (hint.kind === 'multiple') return tr('有多个同名地点，请根据所在州或地区确认。');
  if (hint.kind === 'region') return tr('节点仅标明地区，已选用代表城市。你可以更换城市。');
  if (hint.entry) return tr('参考本机 DB-IP 城市库。入口 IP 的位置可能与出口不同。');
  return tr('按节点名称匹配。坐标取自城市参考点，未检测实际出口。');
}

function FullRecommendation({
  fp,
  hint,
  target,
  device,
  close,
  apply,
}: {
  fp: any;
  hint?: Suggestion;
  target: Place;
  device: string;
  close: () => void;
  apply: Apply;
}) {
  const { engine } = useApp();
  const [template, pick] = useState(
    () =>
      device ||
      (fp.userAgent || fp.platform || fp.edited || fp.screenPreset || fp.gpuVendor || fp.gpuRenderer
        ? ''
        : 'mac'),
  );
  const model = { ...fp, ...devicePatch(template, engine) };
  const web = webLocales({ ...localeDraft(fp), language: target.language });
  const field = (label: string, text: string | undefined) => (
    <div>
      <dt>{label}</dt>
      <dd>{text || tr('沿用当前设置')}</dd>
    </div>
  );
  const value = (k: string, unit = '') =>
    model[k] != null && model[k] !== '' ? String(model[k]) + unit : tr('生成时确定');
  return createPortal(
    <div
      className="region-review-layer"
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !event.nativeEvent.isComposing) {
          event.preventDefault();
          event.stopPropagation();
          close();
        }
      }}
    >
      <Dialog
        width={538}
        className="region-review-sheet"
        title={tr('推荐设置')}
        sub={tr('应用后可以继续修改，保存容器时生效')}
        close={close}
        footer={
          <>
            <Button onClick={close}>{tr('取消')}</Button>
            <span className="fill" />
            <Button
              data-action="onlyRegion"
              className={template ? '' : 'primary'}
              onClick={() => apply(target)}
            >
              {tr('仅应用地区')}
            </Button>
            {template && (
              <Button
                data-action="completeProfile"
                className="primary"
                onClick={() => apply(target, template)}
              >
                {tr('应用整套设置')}
              </Button>
            )}
          </>
        }
      >
        <div className="review-location">
          <div className="row">
            <Flag cc={target.cc} />
            <strong>{regionLabel(target)}</strong>
            <span className="fill" />
            <small className="cut">
              {[...new Set([target.english, areaLabel(target)])]
                .filter((part) => part && part !== cityLabel(target))
                .join(' · ')}
            </small>
          </div>
          <RegionDetails place={target} />
          <dl className="region-details review-web-locale">
            {field(tr('日期与数字格式'), web.dateLocale + ' / ' + web.numberLocale)}
            {field(tr('后台语言顺序'), web.workerLanguages.join(' → '))}
          </dl>
          <p className="review-note">{origin(target, hint)}</p>
        </div>
        <div className="row review-model">
          <strong className="fill">{tr('设备预设')}</strong>
          <Select
            aria-label={tr('选择设备预设')}
            value={template}
            set={pick}
            items={deviceOptions().map((o) =>
              o.value ? o : { value: '', label: tr('保留当前设备设置') },
            )}
          />
        </div>
        <p className="review-caption">
          {tr('仅应用地区会保留设备设置。已有的自定义格式和后台语言也会保留。')}
        </p>
        <dl className="region-details review-device">
          {field(tr('平台与架构'), value('platform') + ' · ' + value('architecture'))}
          {field(
            tr('处理器与内存'),
            value('hardwareConcurrency', tr(' 核')) + ' · ' + value('deviceMemory', ' GB'),
          )}
          {field(
            tr('屏幕与刷新率'),
            value('screenPreset').replace('x', '×') + ' · ' + value('screenRefreshRate', ' Hz'),
          )}
          {field(
            tr('像素比与触控'),
            value('devicePixelRatio', '×') + ' · ' + value('maxTouchPoints', tr(' 点')),
          )}
          {field(tr('网络类型'), value('networkEffectiveType').toUpperCase())}
          {field(
            tr('电池'),
            model.batteryLevel == null || model.batteryLevel === ''
              ? tr('生成时确定')
              : Math.round(Number(model.batteryLevel) * 100) +
                  '% · ' +
                  (String(model.batteryCharging) === 'true' ? tr('充电中') : tr('未充电')),
          )}
          {field(tr('色深'), model.colorDepth ? value('colorDepth', tr(' 位')) : tr('创建时生成'))}
          {field('Canvas / WebGL', model.canvasSeed ? tr('保留现有种子') : tr('每个容器单独生成'))}
          <div className="wide">
            <dt>{tr('显卡厂商与渲染器')}</dt>
            <dd>
              {[model.gpuVendor, model.gpuRenderer?.replace('{HASH}', '…')]
                .filter(Boolean)
                .join(' · ') || tr('生成时确定')}
            </dd>
          </div>
          <div className="wide">
            <dt>User-Agent</dt>
            <dd>{model.userAgent?.trim() || tr('生成时确定')}</dd>
          </div>
        </dl>
      </Dialog>
    </div>,
    document.body,
  );
}
