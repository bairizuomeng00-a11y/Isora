import { describe, expect, it } from 'vitest';
import {
  canonicalTag,
  invalidLocaleKey,
  localeDraft,
  localePreferences,
  MAX_FALLBACKS,
  webLocales,
} from './web-locale';
import { generateFingerprintWithOverride } from '../main/fingerprint';
import { makeEnv } from '../main/env-bundle/fixtures.test-helper';
import { validateManifest, BUNDLE_FORMAT, BUNDLE_VERSION } from '../main/env-bundle/manifest';

const custom = {
  language: 'fr-FR',
  workerLanguage: 'it-IT',
  dateLocale: 'ja-JP',
  numberLocale: 'de-DE',
  workerFallbacks: ['fr-FR', 'en-US'],
};
function imported(raw: Record<string, unknown>) {
  const env = makeEnv();
  return validateManifest({
    format: BUNDLE_FORMAT,
    version: BUNDLE_VERSION,
    appVersion: '1.7.0',
    exportedAt: '2026-12-30T00:00:00.000Z',
    includesProfile: false,
    items: [{ env: { ...env, fingerprint: { ...env.fingerprint, ...raw } } }],
  }).items[0].env.fingerprint;
}
describe('per-container web preferences', () => {
  it('upgrades an old container without making its language a fixed override', () => {
    const fp = imported({ language: 'en-US' });
    expect(fp).not.toHaveProperty('dateLocale');
    expect(webLocales(fp)).toEqual({
      language: 'en-US',
      dateLocale: 'en-US',
      numberLocale: 'en-US',
      workerLanguage: 'en-US',
      workerLanguages: ['en-US'],
    });
    expect(webLocales({ ...fp, language: 'de-DE' }).workerLanguages).toEqual(['de-DE']);
  });
  it('keeps explicit differences through creation, JSON and import', () => {
    const fp = generateFingerprintWithOverride(custom).fingerprint;
    expect(fp).toMatchObject(custom);
    expect(imported(JSON.parse(JSON.stringify(fp)))).toMatchObject(custom);
    expect(webLocales({ ...fp, language: 'en-CA' }).dateLocale).toBe('ja-JP');
  });
  it('clears old properties on reset even when serialized through IPC', () => {
    const reset = localePreferences(
      localeDraft({ dateLocale: '', numberLocale: '', workerLanguage: '', workerFallbacks: '' }),
    );
    expect(JSON.parse(JSON.stringify({ ...custom, ...reset }))).toEqual({ language: 'fr-FR' });
    expect(webLocales({ ...custom, ...reset }).workerLanguages).toEqual(['fr-FR']);
  });
  it('accepts canonical aliases, scripts and regional subtags without changing order', () => {
    const values = localeDraft({ workerFallbacks: 'es_mx, fr-FR，zh_hans_cn、ES-MX, it-IT' });
    expect(invalidLocaleKey(values)).toBeUndefined();
    expect(webLocales({ ...custom, ...values, workerLanguage: 'it-IT' }).workerLanguages).toEqual([
      'it-IT',
      'es-MX',
      'fr-FR',
      'zh-Hans-CN',
    ]);
    expect(canonicalTag(' de_de ')).toBe('de-DE');
    expect(canonicalTag('ja-JP-u-ca-japanese', 'dateLocale')).toBe('ja-JP-u-ca-japanese');
  });
  it('rejects non-array lists outside the editor and enforces the fallback limit', () => {
    expect(invalidLocaleKey({ workerFallbacks: 'en-GB' })).toBe('workerFallbacks');
    expect(invalidLocaleKey({ workerFallbacks: new Array(MAX_FALLBACKS).fill('fr') })).toBeUndefined();
    expect(invalidLocaleKey({ workerFallbacks: new Array(MAX_FALLBACKS + 1).fill('fr') })).toBe(
      'workerFallbacks',
    );
    expect(invalidLocaleKey({ workerFallbacks: Array(2) })).toBe('workerFallbacks');
  });
  it.each([
    'en\r\nX-Test: 1',
    '\'";1+1;//',
    '-x-',
    '--lang=uk',
    '1.2',
    'en-US;q=1',
    'en US',
    '\0',
    'und',
    'en--US',
    'a'.repeat(65),
    null,
    43,
    {},
    ['fr'],
  ])('rejects malformed input %j', (raw) => {
    expect(canonicalTag(raw)).toBeUndefined();
    expect(invalidLocaleKey({ dateLocale: raw })).toBe('dateLocale');
    expect(invalidLocaleKey({ workerFallbacks: [raw] })).toBe('workerFallbacks');
    expect(() => imported({ workerFallbacks: [raw] })).toThrow();
  });
  it('only supplies supported formatting locales to Intl', () => {
    expect(canonicalTag('zz-ZZ', 'dateLocale')).toBeUndefined();
    expect(canonicalTag('zz-ZZ', 'numberLocale')).toBeUndefined();
    expect(() => imported({ dateLocale: 'zz-ZZ' })).toThrow();
    expect(() => imported({ language: 'en\nX:1' })).toThrow();
  });
});
