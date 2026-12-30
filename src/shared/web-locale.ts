/** An absent value is a live preference, not a copy of the previous region. */
export interface WebLocalePreferences {
  dateLocale?: string;
  numberLocale?: string;
  workerLanguage?: string;
  /** Additional languages only. The primary language is always first at runtime. */
  workerFallbacks?: string[];
}

export interface WebLocales {
  language: string;
  dateLocale: string;
  numberLocale: string;
  workerLanguage: string;
  workerLanguages: string[];
}

export const MAX_FALLBACKS = 7;
export const localeKeys = ['dateLocale', 'numberLocale', 'workerLanguage', 'workerFallbacks'] as const;
export type LocaleKey = (typeof localeKeys)[number];
export function canonicalTag(input: unknown, kind?: LocaleKey): string | undefined {
  if (typeof input !== 'string' || input.length > 64 || /[\x00-\x1f\x7f]/.test(input)) return;
  const text = input.trim().replaceAll('_', '-');
  if (!/^[a-zA-Z]{2,8}(?:-[a-zA-Z0-9]{1,8})*$/.test(text)) return;
  try {
    const [tag] = Intl.getCanonicalLocales(text);
    if (!tag || tag.length > 64 || tag === 'und') return;
    if (kind === 'dateLocale' && !Intl.DateTimeFormat.supportedLocalesOf(tag).length) return;
    if (kind === 'numberLocale' && !Intl.NumberFormat.supportedLocalesOf(tag).length) return;
    return tag;
  } catch {
    return;
  }
}

export function invalidLocaleKey(raw: Partial<Record<LocaleKey, unknown>>): LocaleKey | undefined {
  for (const key of localeKeys) {
    const item = raw[key];
    if (item === undefined) continue;
    if (key === 'workerFallbacks') {
      if (
        !Array.isArray(item) ||
        item.length > MAX_FALLBACKS ||
        Array.from(item).some((value) => !canonicalTag(value))
      )
        return key;
    } else if (item !== '' && !canonicalTag(item, key)) return key;
  }
}

/** Only save explicit choices. A full reset must remove old values on edit and copy. */
export function localePreferences(raw: WebLocalePreferences): WebLocalePreferences {
  const list = Array.isArray(raw.workerFallbacks)
    ? [
        ...new Set(
          raw.workerFallbacks
            .slice(0, MAX_FALLBACKS)
            .map((v) => canonicalTag(v))
            .filter(Boolean),
        ),
      ]
    : [];
  return {
    dateLocale: canonicalTag(raw.dateLocale, 'dateLocale'),
    numberLocale: canonicalTag(raw.numberLocale, 'numberLocale'),
    workerLanguage: canonicalTag(raw.workerLanguage),
    workerFallbacks: list.length ? list : undefined,
  };
}

export function webLocales(fp: WebLocalePreferences & { language?: string }): WebLocales {
  const language = canonicalTag(fp?.language) || 'zh-CN';
  const choices = localePreferences(fp || {});
  const workerLanguage = choices.workerLanguage || language;
  return {
    language,
    dateLocale: choices.dateLocale || language,
    numberLocale: choices.numberLocale || language,
    workerLanguage,
    workerLanguages: [...new Set([workerLanguage, ...(choices.workerFallbacks || [])])],
  };
}

/** Text input is accepted only by the editor. IPC and imported files use string arrays. */
export function localeDraft(data: Record<string, unknown>): WebLocalePreferences {
  return Object.fromEntries(
    localeKeys.map((key) => {
      let text = data[key];
      if (key === 'workerFallbacks' && typeof text === 'string')
        text = text
          .split(/[,，、]+/)
          .map((x) => x.trim())
          .filter(Boolean);
      else if (typeof text === 'string') text = text.trim();
      return [key, text];
    }),
  ) as WebLocalePreferences;
}
