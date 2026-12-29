import { tr } from '../shared/i18n';
import { useEffect, useRef, useState, type ReactNode, type DragEvent } from 'react';
import {
  Layers,
  Orbit,
  Sparkles,
  Compass,
  Globe2,
  BriefcaseBusiness,
  CodeXml,
  BookOpen,
  Coffee,
  Leaf,
  Heart,
  Music2,
  Camera,
  Mountain,
  Rocket,
  Zap,
  Upload,
  Check,
  ImagePlus,
  RotateCcw,
  ZoomIn,
  ZoomOut,
  type LucideIcon,
} from 'lucide-react';
import { Button, Icon } from './common';
import {
  folderColors,
  workspaceSymbols,
  workspaceImageSize,
  validWorkspaceImage,
  type WorkspaceAppearance,
  type WorkspaceSymbol,
} from '../shared/workspaces';

const icons = (): Record<WorkspaceSymbol, [LucideIcon, string]> => ({
  layers: [Layers, tr('叠层')],
  orbit: [Orbit, tr('轨道')],
  sparkles: [Sparkles, tr('星光')],
  compass: [Compass, tr('指南针')],
  globe: [Globe2, tr('地球')],
  briefcase: [BriefcaseBusiness, tr('工作')],
  code: [CodeXml, tr('代码')],
  book: [BookOpen, tr('阅读')],
  coffee: [Coffee, tr('咖啡')],
  leaf: [Leaf, tr('叶子')],
  heart: [Heart, tr('爱心')],
  music: [Music2, tr('音乐')],
  camera: [Camera, tr('相机')],
  mountain: [Mountain, tr('山峰')],
  rocket: [Rocket, tr('火箭')],
  lightning: [Zap, tr('闪电')],
});
const colorNames = () => [tr('蓝色'), tr('紫色'), tr('莓红'), tr('橙色'), tr('绿色'), tr('灰色')];

export function WorkspaceMark({ value }: { value: WorkspaceAppearance }) {
  const [failed, setFailed] = useState('');
  const [Glyph] = icons()[value.symbol ?? 'layers'] || icons().layers;
  const picture = value.image && failed !== value.image;
  return (
    <span
      aria-hidden="true"
      className={'workspace-mark hue-' + value.color + (picture ? ' custom' : '')}
    >
      {picture ? (
        <img draggable={false} src={value.image} alt="" onError={() => setFailed(value.image!)} />
      ) : (
        <Glyph />
      )}
    </span>
  );
}

type Crop = { source: ImageBitmap; zoom: number; x: number; y: number };
const clamp = (v: number, max: number) => Math.min(max, Math.max(0, v));
function frame({ source, zoom, x, y }: Crop) {
  const side = Math.min(source.width, source.height) / zoom;
  const left = clamp(source.width / 2 + x - side / 2, source.width - side);
  const top = clamp(source.height / 2 + y - side / 2, source.height - side);
  return { side, left, top };
}
function renderCrop(crop: Crop) {
  const { source } = crop;
  const { side, left, top } = frame(crop);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = workspaceImageSize;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, left, top, side, side, 0, 0, canvas.width, canvas.height);
  const image = canvas.toDataURL('image/png');
  if (!validWorkspaceImage(image)) throw Error(tr('图片处理失败，请换一张试试'));
  return {
    image,
    crop: {
      source,
      zoom: crop.zoom,
      x: left + side / 2 - source.width / 2,
      y: top + side / 2 - source.height / 2,
    },
  };
}

// Decode only local raster files. Re-encoding a square crop drops names, EXIF and the original file.
async function decode(file: File) {
  if (file.size > 10 * 1024 * 1024) throw Error(tr('请选择 10 MB 以内的图片'));
  const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const sig = String.fromCharCode(...bytes);
  if (!(
    sig.startsWith('\x89PNG\r\n\x1a\n') ||
    sig.startsWith('\xff\xd8\xff') ||
    (sig.startsWith('RIFF') && sig.slice(8) === 'WEBP')
  ))
    throw Error(tr('请选择 PNG、JPG 或 WebP 图片'));
  let source: ImageBitmap;
  try {
    source = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw Error(tr('无法读取这张图片，请换一张试试'));
  }
  if (source.width * source.height > 50_000_000 || Math.max(source.width, source.height) > 16384) {
    source.close();
    throw Error(tr('图片尺寸过大，请先缩小图片'));
  }
  return source;
}

export function WorkspaceIconEditor({
  value,
  onChange,
  onError,
  onLoading,
  locked,
  children,
}: {
  value: WorkspaceAppearance;
  onChange: (next: WorkspaceAppearance) => void;
  onError: (message: string) => void;
  onLoading: (pending: boolean) => void;
  locked: boolean;
  children: ReactNode;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [crop, setCrop] = useState<Crop>();
  const [reading, setReading] = useState(false);
  const initial = useRef<string>('');
  const drag = useRef<{ x: number; y: number; crop: Crop }>(null);
  const pending = useRef(0);
  const choose = () => input.current?.click();
  const title = value.image ? tr('更换图片') : tr('上传图片');
  const disabled = locked || reading;
  useEffect(
    () => () => {
      pending.current++;
    },
    [],
  );
  useEffect(
    () => () => {
      crop?.source.close();
    },
    [crop?.source],
  );

  function preset(symbol: WorkspaceSymbol) {
    initial.current = '';
    setCrop(undefined);
    onError('');
    onChange({ color: value.color, symbol });
  }
  function changeCrop(draft: Crop) {
    const centered = draft.zoom === 1 && draft.x === 0 && draft.y === 0;
    const result =
      centered && initial.current ? { crop: draft, image: initial.current } : renderCrop(draft);
    if (centered) initial.current = result.image;
    setCrop(result.crop);
    onChange({ ...value, image: result.image });
  }
  async function upload(file?: File) {
    if (!file || disabled) return;
    const token = ++pending.current;
    onError('');
    setReading(true);
    onLoading(true);
    let source: ImageBitmap | undefined;
    try {
      source = await decode(file);
      if (token !== pending.current) return;
      initial.current = '';
      changeCrop({ source, x: 0, y: 0, zoom: 1 });
      source = undefined;
    } catch (e) {
      if (token === pending.current) onError(e instanceof Error ? e.message : tr('无法加载图片'));
    } finally {
      source?.close();
      if (token === pending.current) {
        setReading(false);
        onLoading(false);
      }
    }
  }
  const drop = (ev: DragEvent) => {
    ev.preventDefault();
    setDragging(false);
    if (ev.dataTransfer.files.length !== 1) {
      onError(tr('请一次拖入一张图片'));
      return;
    }
    void upload(ev.dataTransfer.files[0]);
  };
  const selected = value.symbol ?? 'layers';
  return (
    <div
      className={'edit-form space-design hue-' + value.color + (dragging ? ' dropping' : '')}
      onDragOver={(ev) => {
        ev.preventDefault();
        ev.dataTransfer.dropEffect = 'copy';
        setDragging(true);
      }}
      onDragLeave={(ev) => {
        if (!ev.currentTarget.contains(ev.relatedTarget as Node)) setDragging(false);
      }}
      onDrop={drop}
    >
      <input
        type="file"
        ref={input}
        hidden
        accept="image/jpeg,image/png,image/webp"
        data-action="iconFile"
        aria-label={tr('选择空间图片')}
        disabled={disabled}
        onChange={(ev) => {
          const file = ev.currentTarget.files?.[0];
          ev.currentTarget.value = '';
          void upload(file);
        }}
      />
      <div className="row space-identity">
        <button
          type="button"
          className="mark-preview"
          data-action="iconPreview"
          title={title}
          aria-label={title}
          disabled={disabled}
          onClick={choose}
        >
          <WorkspaceMark value={value} />
          <span className="preview-edit">
            <ImagePlus size={20} />
          </span>
        </button>
        {children}
      </div>
      <div className="space-symbols">
        <div className="row design-label">
          <span className="fill">{value.image ? tr('自定义图片') : tr('空间图标')}</span>
          {value.image && (
            <button
              className="row restore-symbol"
              data-action="restoreSymbol"
              disabled={disabled}
              onClick={() => preset(selected)}
            >
              <RotateCcw size={13} />
              {tr('还原图标')}
            </button>
          )}
          <Button
            icon={Upload}
            busy={reading}
            disabled={disabled}
            data-action="uploadIcon"
            onClick={choose}
          >
            {title}
          </Button>
        </div>
        {value.image && crop ? (
          <div className="row image-adjust">
            <div
              role="group"
              className="crop-window"
              tabIndex={0}
              title={tr('拖动或使用方向键调整图片位置')}
              aria-label={tr('图片位置，使用方向键调整')}
              onPointerDown={(ev) => {
                if (disabled || ev.button !== 0) return;
                ev.currentTarget.setPointerCapture(ev.pointerId);
                drag.current = { x: ev.clientX, y: ev.clientY, crop };
              }}
              onPointerMove={(ev) => {
                const start = drag.current;
                if (!start || !ev.currentTarget.hasPointerCapture(ev.pointerId)) return;
                const scale = frame(start.crop).side / ev.currentTarget.clientWidth;
                changeCrop({
                  ...start.crop,
                  x: start.crop.x - (ev.clientX - start.x) * scale,
                  y: start.crop.y - (ev.clientY - start.y) * scale,
                });
              }}
              onLostPointerCapture={() => {
                drag.current = null;
              }}
              onKeyDown={(ev) => {
                const step = frame(crop).side * (ev.shiftKey ? 0.12 : 0.03);
                const moves: Record<string, number[]> = {
                  ArrowLeft: [step, 0],
                  ArrowRight: [-step, 0],
                  ArrowUp: [0, step],
                  ArrowDown: [0, -step],
                };
                const move = moves[ev.key];
                if (!move || disabled) return;
                ev.preventDefault();
                changeCrop({ ...crop, x: crop.x + move[0], y: crop.y + move[1] });
              }}
            >
              <img alt="" src={value.image} draggable={false} />
            </div>
            <div className="fill crop-options">
              <div className="row">
                <span className="fill">{tr('拖动图片调整位置')}</span>
                <Icon
                  icon={RotateCcw}
                  title={tr('重置裁剪')}
                  disabled={disabled}
                  size={14}
                  onClick={() => changeCrop({ ...crop, x: 0, y: 0, zoom: 1 })}
                />
              </div>
              <div className="row">
                <ZoomOut size={16} />
                <input
                  className="fill"
                  aria-label={tr('缩放图片')}
                  type="range"
                  min={1}
                  max={4}
                  step={0.01}
                  value={crop.zoom}
                  disabled={disabled}
                  onChange={(ev) => changeCrop({ ...crop, zoom: Number(ev.target.value) })}
                />
                <ZoomIn size={16} />
              </div>
            </div>
          </div>
        ) : (
          <div className="symbol-grid" role="group" aria-label={tr('空间图标')}>
            {workspaceSymbols.map((key) => {
              const [Glyph, label] = icons()[key];
              return (
                <button
                  key={key}
                  title={label}
                  aria-label={label}
                  data-symbol={key}
                  disabled={disabled}
                  aria-pressed={!value.image && selected === key}
                  onClick={() => preset(key)}
                >
                  <Glyph size={19} />
                </button>
              );
            })}
          </div>
        )}
      </div>
      {!value.image && (
        <div className="row folder-palette" role="group" aria-label={tr('图标颜色')}>
          <span className="fill">{tr('图标颜色')}</span>
          {folderColors.map((item, i) => (
            <button
              key={item}
              title={colorNames()[i]}
              aria-label={colorNames()[i]}
              className={'folder-color hue-' + item}
              disabled={disabled}
              aria-pressed={value.color === item}
              onClick={() => onChange({ ...value, color: item })}
            >
              {value.color === item && <Check size={14} strokeWidth={3} />}
            </button>
          ))}
        </div>
      )}
      <small>
        {dragging
          ? tr('松开鼠标，使用这张图片')
          : value.image
            ? tr('仅在本机保存裁剪后的图标，原图可以移动或删除。')
            : tr('可拖入 PNG、JPG 或 WebP 图片，最大 10 MB。')}
      </small>
    </div>
  );
}
