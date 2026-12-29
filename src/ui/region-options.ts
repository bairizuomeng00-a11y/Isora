import { tr, isEnglish } from '../shared/i18n';
import {
  type Place,
  areaLabel,
  countries,
  zoneNames,
  withoutFlags,
  ruleCountry,
  regionLabel,
  zoneOffset,
  langLabel,
  countryLabel,
  textKey,
} from '../shared/regions';
import { LANGUAGE_OPTIONS } from './presets';

export type AreaKind = 'region' | 'coordinates' | 'zone' | 'language';
export type AreaOption = {
  id: string;
  label: string;
  cc?: string;
  sub?: string;
  badge?: string;
  key?: string;
  place?: Place;
  rule?: any;
  reset?: boolean;
};
const availableLanguages = [
  ...new Set([
    ...Object.values(countries).map((v) => v[2]),
    ...LANGUAGE_OPTIONS.map((o) => o.value),
    'fr-CA',
    'zh-SG',
    'en-HK',
    'zh-MO',
    'fr-CH',
    'it-CH',
    'fr-BE',
    'es-US',
    'hi-IN',
    'en-MY',
    'en-PH',
    'zh-Hant-TW',
    'zh-Hant-HK',
    'en-DE',
    'de-AT',
    'en-GB',
    'en-AU',
    'en-NZ',
    'en-IN',
    'ar-AE',
    'en-AE',
  ]),
]
  .filter(Boolean)
  .sort();
export const labelForRegion = (place: Place) =>
  regionLabel(place) + (place.cc === 'US' && place.areaCode ? ' · ' + place.areaCode : '');
export function optionForPlace(p: Place, counts?: Map<string, number>): AreaOption {
  const count = counts?.get(p.id);
  const area =
    p.area && p.area !== p.english && p.area !== p.city && !['TW', 'HK', 'SG', 'MO'].includes(p.cc)
      ? areaLabel(p)
      : '';
  return {
    id: p.id,
    place: p,
    cc: p.cc,
    label: regionLabel(p),
    sub: [!isEnglish() && p.english !== p.city ? p.english : '', area, p.timezone]
      .filter(Boolean)
      .join(' · '),
    badge: count ? tr('{0} 节点', count) : zoneOffset(p.timezone),
  };
}
function defaultZone(id: string) {
  const [cc, native, english] = zoneNames[id] || [];
  const city = isEnglish() ? english || id.split('/').at(-1)?.replaceAll('_', ' ') : native;
  return {
    id,
    label: cc
      ? [countryLabel(cc), city !== countryLabel(cc) ? city : ''].filter(Boolean).join(' · ')
      : id.replaceAll('_', ' '),
    cc,
    sub: id,
    key: [native, english].join(' '),
    badge: zoneOffset(id),
  };
}
export function optionForRule(rule: any, geo: boolean): AreaOption {
  const raw = withoutFlags(rule.name);
  const cc = ruleCountry(rule.id, rule.name);
  const label =
    isEnglish() && rule.builtin
      ? geo
        ? cc === 'TW'
          ? 'Taipei'
          : rule.id.replace(/([a-z])([A-Z])/g, '$1 $2')
        : defaultZone(rule.timezoneId).label
      : raw;
  return {
    id: geo ? rule.id : rule.timezoneId,
    cc,
    label: label.replace(/\s*\(UTC[^)]*\)/, ''),
    key: raw,
    sub: geo ? rule.latitude + ', ' + rule.longitude : rule.timezoneId,
    rule,
    badge: rule.builtin ? tr('原版预设') : tr('自定义'),
  };
}
export function staticOptions(kind: AreaKind, config: any, extra = ''): AreaOption[] {
  const rows: AreaOption[] = [];
  if (kind === 'language') {
    const selected = new Set([
      ...LANGUAGE_OPTIONS.map((p) => p.value).filter(Boolean),
      ...availableLanguages,
    ]);
    if (extra) selected.add(extra);
    for (const id of selected) {
      const cc = id.split('-').at(-1);
      const code = cc && /^[A-Z]{2}$/.test(cc) ? cc : undefined;
      const english = code ? countries[code]?.[1] : '';
      const native = LANGUAGE_OPTIONS.find((o) => o.value === id)?.label;
      rows.push({ id, label: langLabel(id), sub: id, cc: code, key: [native, english].join(' ') });
    }
  } else if (kind === 'zone') {
    const used = new Set<string>();
    for (const rule of [...config.timezoneRules].sort(
      (a, b) => Number(!!a.builtin) - Number(!!b.builtin),
    )) {
      if (used.has(rule.timezoneId)) continue;
      const entry = optionForRule(rule, false);
      const catalog = defaultZone(rule.timezoneId);
      rows.push({
        ...entry,
        key: [entry.key, catalog.key, catalog.label].join(' '),
        badge: zoneOffset(rule.timezoneId),
      });
      used.add(entry.id);
    }
    const zones = [
      ...new Set([...Object.keys(zoneNames), ...Intl.supportedValuesOf('timeZone'), 'UTC', extra]),
    ];
    for (const zone of zones) if (zone && !used.has(zone)) rows.push(defaultZone(zone));
  } else if (kind === 'coordinates') {
    for (const rule of [...config.geoRules].sort((a, b) => Number(!!a.builtin) - Number(!!b.builtin)))
      rows.push(optionForRule(rule, true));
  }
  for (const item of rows) {
    const alt = item.cc ? (countries[item.cc] || []).slice(0, 4).join(' ') : '';
    item.key = [item.label, item.cc || '', item.sub || '', item.key || '', alt, item.badge || '']
      .map(textKey)
      .join(' ');
  }
  return rows;
}
