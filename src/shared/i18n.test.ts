import { afterEach, describe, expect, it } from 'vitest';
import english from './ui-en.json';
import {
  appTitle,
  coreStopped,
  issueLabel,
  languagePreference,
  resolveLanguage,
  setUiLocale,
  tr,
} from './i18n';

afterEach(() => setUiLocale('zh-CN'));

describe('app language', () => {
  it('accepts only explicit UI preferences and defaults existing profiles to the OS', () => {
    for (const value of [undefined, null, 'system', 'en-GB', {}, true, 0, 'unknown']) {
      expect(languagePreference(value)).toBe('system');
    }
    expect(resolveLanguage('en', 'zh-Hans-CN')).toBe('en');
    expect(resolveLanguage('zh-CN', 'en-GB')).toBe('zh-CN');
  });
  it('maps Chinese system locales to Simplified Chinese and other locales to English', () => {
    for (const locale of ['zh', 'zh-CN', 'ZH_Hant', 'zh-Hans-CN', 'yue-HK', 'cmn-Hans-CN']) {
      expect(resolveLanguage('system', locale)).toBe('zh-CN');
    }
    for (const locale of ['en', 'de-DE', 'ja-JP', 'ko', 'zhx', '']) {
      expect(resolveLanguage(undefined, locale)).toBe('en');
    }
  });
  it('keeps substitutions literal and inflects counts independently', () => {
    const name = '工作 · {1} $& {0|tab|tabs}';
    expect(tr('已将 {0} 个容器移至「{1}」', 1, name)).toBe('已将 1 个容器移至「' + name + '」');
    expect(appTitle()).toBe('屿间');
    setUiLocale('en');
    expect(appTitle()).toBe('Isora');
    expect(tr('已将 {0} 个容器移至「{1}」', 1, name)).toBe('Moved 1 container to “' + name + '”.');
    expect(tr('{0} 次访问　{1} 个标签　{2} 个书签', 0, 1, 12)).toBe('0 visits · 1 tab · 12 bookmarks');
    expect(tr('近 {0} 天访问 {1} 次', 7, 1)).toBe('1 visit in the last 7 days');
  });
  it('translates the stored core state without rewriting unknown runtime messages', () => {
    expect(issueLabel(coreStopped)).toBe(coreStopped);
    setUiLocale('en');
    expect(issueLabel(coreStopped)).toBe(tr(coreStopped));
    expect(issueLabel('Local host · 自定义')).toBe('Local host · 自定义');
    expect(issueLabel()).toBeUndefined();
  });
  it('contains nonempty English text with the same interpolation slots for every message', () => {
    const fields = (text: string) =>
      [...new Set([...text.matchAll(/\{(\d+)(?:\|[^{}|]*\|[^{}|]*)?\}/g)].map((m) => m[1]))].sort();
    for (const [key, value] of Object.entries(english)) {
      expect(value.trim(), key).not.toBe('');
      expect(value, key).not.toMatch(/\p{Script=Han}/u);
      expect(fields(value), key).toEqual(fields(key));
    }
  });
});
