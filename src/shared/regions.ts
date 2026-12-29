import { tr, isEnglish } from './i18n';
import metadata from '../data/region-meta.json';

export type CountryInfo = [
  name: string,
  english: string,
  locale: string,
  other: string,
  primary: number,
];
export const countries = metadata.countries as unknown as Record<string, CountryInfo>;
export const zoneNames = metadata.zones as unknown as Record<string, [string, string, string]>;
export const cityCodes: Readonly<Record<string, number>> = metadata.cityCodes;
export const locationCount = metadata.count;
export const countryCount = Object.keys(countries).length;

export interface Place {
  id: string;
  cc: string;
  city: string;
  english: string;
  area: string;
  englishArea?: string;
  areaCode: string;
  timezone: string;
  language: string;
  latitude: number;
  longitude: number;
}
export interface IPHint {
  cc: string;
  city: string;
  id?: number;
  area?: string;
  lat?: number;
  lon?: number;
}
export interface Suggestion {
  source?: 'name' | 'ip' | 'name-ip' | 'custom';
  entry?: Place;
  approximate?: boolean;
  regionScope?: 'country' | 'state' | 'metro';
  kind: 'city' | 'region' | 'multiple' | 'conflict' | 'unknown';
  places: Place[];
  countries: string[];
}
export type Library = Record<string, Suggestion>;
export type RegionRequest =
  | { action: 'match'; nodes: { id: string; name: string; ip?: IPHint; preferred?: string }[] }
  | { action: 'search'; query: string; page: number; ids?: string[]; size: number }
  | { action: 'resolve'; latitude: number; longitude: number; id?: string };
export interface Matches {
  rows: Place[];
  count: number;
}

// Display a single national flag without changing the geographic, locale or timezone keys.
export const flagAssetCode = (cc: string) => (cc === 'TW' ? 'CN' : cc);
export function flagCodes(s: string) {
  return Array.from(s.matchAll(/\p{Regional_Indicator}{2}/gu), (m) =>
    Array.from(m[0], (ch) => String.fromCharCode(ch.codePointAt(0)! - 0x1f1e6 + 65)).join(''),
  ).filter((cc) => countries[cc]);
}
export const withoutFlags = (s: string) => s.replace(/\p{Regional_Indicator}{2}\ufe0f?/gu, '').trim();
export function textKey(text: string) {
  return text
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, '');
}
export function cityLabel(p?: Place | null) {
  return (isEnglish() ? p?.english : p?.city) || p?.city || p?.english || '';
}
export function areaLabel(p: Place) {
  return (isEnglish() ? p.englishArea : p.area) || p.area;
}
export function regionLabel(p: Place) {
  const region = countryLabel(p.cc);
  const city = cityLabel(p);
  return region === city ? region : region + ' · ' + city;
}
export const regionFields = (p: Place) => ({
  geoPreset: '',
  geoLatitude: p.latitude,
  geoLongitude: p.longitude,
  timezone: p.timezone,
  language: p.language,
});
export const samePlace = (f: any, p: Place) =>
  f.geoLatitude != null &&
  f.geoLongitude != null &&
  f.geoLatitude !== '' &&
  f.geoLongitude !== '' &&
  Number(f.geoLatitude) === p.latitude &&
  Number(f.geoLongitude) === p.longitude;
export const sameRegion = (f: any, p: Place) =>
  samePlace(f, p) && f.timezone === p.timezone && f.language === p.language;

const offsets = new Map<string, string>();
let currentHour = 0;
export function zoneOffset(zone: string) {
  if (!zone) return '';
  const hour = Math.floor(Date.now() / 3600000);
  if (currentHour !== hour) {
    offsets.clear();
    currentHour = hour;
  }
  if (!offsets.has(zone)) {
    let value = '';
    try {
      const part = new Intl.DateTimeFormat('en-GB', { timeZone: zone, timeZoneName: 'longOffset' })
        .formatToParts(new Date())
        .find((f) => f.type === 'timeZoneName')?.value;
      value = part?.replace('GMT', 'UTC').replace(/:00$/, '') || '';
    } catch {
      /* Old user-defined rules can still be edited. */
    }
    offsets.set(zone, value);
  }
  return offsets.get(zone)!;
}
const languageDisplay = new Intl.DisplayNames('zh-CN', { type: 'language' });
const englishLanguages = new Intl.DisplayNames('en', { type: 'language' });
export const langLabel = (tag: string) => {
  try {
    return (isEnglish() ? englishLanguages : languageDisplay).of(tag) || tag;
  } catch {
    return tag;
  }
};
export function countryLabel(cc: string) {
  return countries[cc]?.[isEnglish() ? 1 : 0] || cc;
}
// Country / city labels are suggestions. No request is sent to the selected server.
export function hintSource(hint: Suggestion) {
  if (hint.source === 'custom') return tr('手动指定');
  if (hint.kind === 'conflict') return tr('标注冲突');
  if (hint.kind === 'multiple') return tr('同名地点');
  if (hint.source === 'ip') return hint.approximate ? tr('入口 IP 附近') : tr('入口 IP 推测');
  if (hint.kind === 'region') return tr('代表城市');
  if (hint.source === 'name-ip') return tr('名称与入口 IP');
  return tr('节点名称');
}
export function placeKeywords(hint?: Suggestion) {
  const p = hint?.places[0];
  return p
    ? [
        countries[p.cc]?.[0],
        countries[p.cc]?.[1],
        p.cc,
        p.city,
        p.english,
        p.area,
        p.englishArea,
        p.areaCode,
        p.language,
        p.timezone,
        hintSource(hint!),
      ]
        .filter(Boolean)
        .join(' ')
    : '';
}
export function matchTerms(compiled: string, query: string) {
  return query
    .trim()
    .split(/\s+/)
    .every((word) => compiled.includes(textKey(word)));
}
const flagRule: Record<string, string> = {
  Shanghai: 'CN',
  Beijing: 'CN',
  HongKong: 'HK',
  Taiwan: 'TW',
  Tokyo: 'JP',
  Seoul: 'KR',
  Singapore: 'SG',
  NewYork: 'US',
  LosAngeles: 'US',
  Chicago: 'US',
  London: 'GB',
  Paris: 'FR',
  Berlin: 'DE',
  Moscow: 'RU',
  Sydney: 'AU',
};
export function ruleCountry(id: string, label: string) {
  return (
    flagRule[id] || (id === 'Asia/Taipei' ? 'TW' : '') || flagCodes(label)[0] || zoneNames[id]?.[0] || ''
  );
}
