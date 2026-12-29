import english from './ui-en.json';
import brand from './brand.json';

export type UiLocale = 'zh-CN' | 'en';
export type UiLanguage = UiLocale | 'system';
export type Message = keyof typeof english;

export function languagePreference(value: unknown): UiLanguage {
  return value === 'zh-CN' || value === 'en' ? value : 'system';
}

export function resolveLanguage(value: unknown, system: string): UiLocale {
  const pref = languagePreference(value);
  if (pref !== 'system') return pref;
  return /^(zh|cmn|yue)([-_]|$)/i.test(system.trim()) ? 'zh-CN' : 'en';
}

// Each process has its own copy. This controls Isora's UI only. It must never set
// Chromium's --lang, web session headers, or any container's fingerprint.
let locale: UiLocale = 'zh-CN';
export const uiLocale = () => locale;
export const isEnglish = () => locale === 'en';
export const appTitle = () => (isEnglish() ? brand.english : brand.name);
export const listSeparator = () => (isEnglish() ? ', ' : '、');

export function setUiLocale(next: UiLocale) {
  locale = next;
}

// Source strings are the Chinese catalog. Formatting is single-pass so braces,
// dollar signs and punctuation from names, URLs or errors are always literal.
// English may reorder fields or inflect a noun using {0|tab|tabs}.
export function tr(key: Message, ...values: unknown[]): string {
  const template = isEnglish() ? english[key] : key;
  if (!values.length) return template;
  return template.replace(
    /\{(\d+)(?:\|([^{}|]*)\|([^{}|]*))?\}/g,
    (_, index: string, one?: string, other?: string) => {
      const value = values[Number(index)];
      return one === undefined ? String(value ?? '') : Number(value) === 1 ? one : other!;
    },
  );
}

// The network layer uses this exact value as a stable stopped-core sentinel.
export const coreStopped = '代理核心 mihomo 已退出，浏览器已断网（不会直连）';
export function issueLabel(issue?: string) {
  return issue === coreStopped ? tr(coreStopped) : issue;
}
