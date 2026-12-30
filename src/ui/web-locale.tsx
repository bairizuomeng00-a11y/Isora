import { useId, useState } from 'react';
import { ChevronDown, Plus, RotateCcw } from 'lucide-react';
import { tr } from '../shared/i18n';
import {
  canonicalTag,
  localeDraft,
  localeKeys,
  MAX_FALLBACKS,
  webLocales,
  type LocaleKey,
} from '../shared/web-locale';
import { AreaMenu } from './region-picker';
import type { LocationLibrary } from './region-service';
import './web-locale.css';

const labels = () => ({
  dateLocale: tr('JavaScript 日期格式'),
  numberLocale: tr('JavaScript 数字格式'),
  workerLanguage: tr('Web Worker 语言'),
  workerFallbacks: tr('Web Worker 语言列表'),
});

function example(tag: string, forDate: boolean) {
  if (!tag) return '';
  try {
    if (forDate) {
      return new Intl.DateTimeFormat(tag, { dateStyle: 'medium', timeZone: 'UTC' }).format(
        new Date(Date.UTC(2026, 10, 23)),
      );
    }
    return new Intl.NumberFormat(tag, { minimumFractionDigits: 2 }).format(12345.67);
  } catch {
    return '';
  }
}

export function LocaleFields({
  draft,
  library,
  update,
  sharedStartupReady,
}: {
  sharedStartupReady?: boolean;
  draft: Record<string, any>;
  library: LocationLibrary;
  update: (value: any) => void;
}) {
  const uid = useId();
  const [picker, setPicker] = useState<{ anchor: HTMLButtonElement; key: LocaleKey }>();
  const values = localeDraft(draft);
  const primary = canonicalTag(draft.language);
  const worker = canonicalTag(draft.workerLanguage) || primary;
  const list = values.workerFallbacks as string[] | undefined;
  const customized = localeKeys.some((key) => (key === 'workerFallbacks' ? list?.length : values[key]));
  const workerList = webLocales({ workerLanguage: worker, workerFallbacks: list }).workerLanguages;
  const name = labels();
  const reset = () =>
    update({ dateLocale: '', numberLocale: '', workerLanguage: '', workerFallbacks: '' });
  const follows = primary ? tr('跟随网页 · {0}', primary) : tr('跟随网页语言');
  const field = (key: LocaleKey) => {
    const fallback = key === 'workerFallbacks';
    const input = draft[key] ?? '';
    const text = Array.isArray(input) ? input.join(', ') : input;
    const tags = list || [];
    const bad = fallback
      ? tags.length > MAX_FALLBACKS || tags.some((t) => !canonicalTag(t))
      : !!text.trim() && !canonicalTag(text, key);
    const effective = canonicalTag(text, key) || primary || '';
    const hint = bad
      ? fallback && tags.length > MAX_FALLBACKS
        ? tr('最多 7 个备用语言，用逗号分隔')
        : tr('请输入有效的语言代码，如 en-US')
      : fallback
        ? worker
          ? workerList.join(' → ')
          : [tr('首选语言'), ...tags].join(' → ')
        : key === 'workerLanguage'
          ? tr('语言列表的第一项')
          : example(effective, key === 'dateLocale') || tr('选择网页语言后预览');
    const id = uid + key;
    const caption = fallback ? tr('添加备用语言') : tr('选择{0}', name[key]);
    const open = (anchor: HTMLButtonElement) => setPicker({ anchor, key });
    return (
      <div className="locale-option" key={key}>
        <label htmlFor={id}>{name[key]}</label>
        <div className={'locale-entry' + (bad ? ' invalid' : '')}>
          <input
            id={id}
            data-locale={key}
            aria-describedby={id + '-hint'}
            aria-invalid={bad}
            value={text}
            maxLength={fallback ? 460 : 64}
            autoCapitalize="off"
            spellCheck={false}
            autoComplete="off"
            placeholder={fallback ? tr('添加备用语言，可留空') : follows}
            onKeyDown={(event) => {
              if (event.key === 'ArrowDown' && !event.nativeEvent.isComposing) {
                event.preventDefault();
                open(event.currentTarget.nextElementSibling as HTMLButtonElement);
              }
            }}
            onChange={(event) => update({ [key]: event.target.value })}
          />
          <button
            type="button"
            data-locale-menu={key}
            title={caption}
            aria-label={caption}
            aria-haspopup="dialog"
            aria-expanded={picker?.key === key}
            onClick={(event) => open(event.currentTarget)}
          >
            {fallback ? <Plus size={15} /> : <ChevronDown size={14} />}
          </button>
        </div>
        <small
          dir="auto"
          id={id + '-hint'}
          title={hint}
          lang={
            !bad && (key === 'dateLocale' || key === 'numberLocale') ? effective || undefined : undefined
          }
          data-example={!bad && effective && key === 'dateLocale' ? 'date' : undefined}
          className={'cut' + (bad ? ' invalid' : '')}
        >
          {hint}
        </small>
      </div>
    );
  };
  return (
    <section aria-labelledby={uid} className="wide locale-options">
      <div className="locale-head">
        <strong id={uid}>{tr('网页格式与后台语言')}</strong>
        <button
          type="button"
          data-action="localeReset"
          disabled={!customized}
          onClick={reset}
          title={tr('四项恢复为跟随网页语言')}
        >
          <RotateCcw size={13} />
          {customized ? tr('恢复推荐') : tr('已用推荐')}
        </button>
      </div>
      <div className="locale-grid">{localeKeys.map(field)}</div>
      <div className="locale-startup-note">
        {sharedStartupReady
          ? tr('保存后请重启容器，共享线程将在启动前加载这些设置。')
          : tr('共享线程启动时，首次读取可能仍是浏览器默认值。')}
      </div>
      {picker && (
        <AreaMenu
          kind="language"
          library={library}
          anchor={picker.anchor}
          value={
            picker.key === 'workerFallbacks' ? '' : canonicalTag(draft[picker.key]) || primary || ''
          }
          close={() => setPicker(undefined)}
          resetText={picker.key === 'workerFallbacks' ? tr('清空备用语言') : follows}
          onSelect={(item) => {
            if (picker.key !== 'workerFallbacks') {
              update({ [picker.key]: item.reset ? '' : item.id });
              return;
            }
            if (item.reset) {
              update({ workerFallbacks: '' });
              return;
            }
            const added = [
              ...new Set([...(list || []).map((v) => canonicalTag(v) || v), item.id]),
            ].filter((v) => v !== worker);
            update({ workerFallbacks: added.join(', ') });
          }}
        />
      )}
    </section>
  );
}
