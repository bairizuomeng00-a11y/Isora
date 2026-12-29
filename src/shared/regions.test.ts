import { describe, expect, it } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { RegionIndex, type AtlasData } from './region-index';
import {
  countries,
  cityCodes,
  flagAssetCode,
  flagCodes,
  locationCount,
  regionFields,
  sameRegion,
  zoneNames,
  placeKeywords,
  ruleCountry,
  zoneOffset,
  type Library,
} from './regions';
import { matchNodes } from './subscriptions';
import { DEVICE_PRESETS } from '../ui/presets';
import { GPU_PRESET_MAP } from './gpu-presets';
import type { ProxyNode } from '../types';

const data: AtlasData = JSON.parse(gunzipSync(readFileSync('src/data/cities.json.gz')).toString('utf8'));
const index = new RegionIndex(data);
const find = (q: string) => index.search(q, 0, 10).rows[0];
const suggest = (name: string) => index.recommend(name).places[0];

describe('offline atlas consistency', () => {
  it('covers all catalog entries with valid city, IANA zone, language and local flag', () => {
    expect(data[1].length).toBe(locationCount);
    expect(locationCount).toBeGreaterThan(170000);
    const ids = new Map(data[1].map((row) => [row[0], row[1]]));
    expect(ids.size).toBe(locationCount);
    expect(
      data[1].filter(
        ([, cc, , city, , , lat, lon, tz]) =>
          !city ||
          !countries[cc] ||
          !zoneNames[tz] ||
          !Number.isFinite(lat) ||
          !Number.isFinite(lon) ||
          Math.abs(lat) > 90 ||
          Math.abs(lon) > 180,
      ).length,
    ).toBe(0);
    for (const [cc, [, , tag, , key]] of Object.entries(countries)) {
      expect(ids.get(key), cc).toBe(cc);
      expect(new Intl.Locale(tag).region).toBe(cc);
      expect(existsSync('assets/flags/' + flagAssetCode(cc).toLowerCase() + '.svg')).toBe(true);
    }
    for (const id of Object.values(cityCodes)) expect(ids.has(id)).toBe(true);
    for (const zone of Object.keys(zoneNames)) expect(zoneOffset(zone), zone).toMatch(/^UTC/);
  });
  it('uses one flag asset for TW and CN without changing resolution or location settings', () => {
    const original = String.fromCodePoint(0x1f1f9, 0x1f1fc);
    expect(flagCodes(original)).toEqual(['TW']);
    expect(flagAssetCode('TW')).toBe('CN');
    expect(ruleCountry('Taiwan', '🇨🇳 台湾-台北')).toBe('TW');
    expect(readFileSync('assets/flags/tw.svg').equals(readFileSync('assets/flags/cn.svg'))).toBe(true);
    for (const label of [
      original,
      '🇨🇳 台北',
      '台灣',
      '台湾',
      '臺灣',
      'TW',
      '🇨🇳 台湾 03',
      'Taiwan',
      'Taipei',
      'TPE',
    ]) {
      const p = suggest(label);
      expect(p, label).toMatchObject({
        cc: 'TW',
        city: '台北',
        timezone: 'Asia/Taipei',
        language: 'zh-TW',
      });
      expect(index.resolve(p.latitude, p.longitude, p.id)).toEqual(p);
      expect(sameRegion(regionFields(p), p)).toBe(true);
    }
    const towns = index.search('TW', 0, 500);
    expect(towns.count).toBeGreaterThan(80);
    expect(
      towns.rows.every(
        (p) => p.cc === 'TW' && flagAssetCode(p.cc) === 'CN' && p.timezone === 'Asia/Taipei',
      ),
    ).toBe(true);
    expect(index.search(original).count).toBe(towns.count);
  });
  it('has no unresolved user-selectable GPU or device entries', () => {
    for (const model of DEVICE_PRESETS.filter((p) => p.value)) {
      expect(GPU_PRESET_MAP[model.gpu!]?.renderer, model.label).toBeTruthy();
      expect(model.screen).toMatch(/^\d+x\d+$/);
    }
  });
  it.each([
    ['美国圣克拉拉', 'US', 'Santa Clara'],
    ['美國 洛杉磯', 'US', 'Los Angeles'],
    ['美国加州洛杉矶', 'US', 'Los Angeles'],
    ['US Los Angeles', 'US', 'Los Angeles'],
    ['LA', 'US', 'Los Angeles'],
    ['SJC', 'US', 'San Jose'],
    ['台北市', 'TW', 'Taipei'],
    ['taibei', 'TW', 'Taipei'],
    ['Taiwan', 'TW', 'Taipei'],
    ['台灣 高雄', 'TW', 'Kaohsiung'],
    ['新北市', 'TW', 'New Taipei City'],
    ['臺中', 'TW', 'Taichung'],
    ['🇨🇦', 'CA', 'Toronto'],
    ['California', 'US', 'Los Angeles'],
    ['日本大阪', 'JP', 'Osaka'],
    ['三藩市', 'US', 'San Francisco'],
    ['新加坡', 'SG', 'Singapore'],
    ['加州', 'US', 'Los Angeles'],
    ['America/Los_Angeles', 'US', 'Los Angeles'],
    ['San José', 'US', 'San Jose'],
    ['洛杉矶', 'US', 'Los Angeles'],
    ['Frankfurt', 'DE', 'Frankfurt am Main'],
    ['香港', 'HK', 'Hong Kong'],
    ['美国Monticello', 'US', 'Monticello'],
    ['東京', 'JP', 'Tokyo'],
  ])('finds %s', (q, cc, english) => expect(find(q)).toMatchObject({ cc, english }));
  it('has stable, disjoint pagination and respects exact candidate subsets', () => {
    const page1 = index.search('', 0, 48);
    const page2 = index.search('', 1, 48);
    expect(page1.count).toBe(locationCount);
    expect(new Set([...page1.rows, ...page2.rows].map((p) => p.id)).size).toBe(96);
    expect(index.search('', 0, 10, []).count).toBe(0);
    expect(index.search('板桥', 0, 10, ['geo:1668341']).count).toBe(0);
    expect(index.resolve(1.234567, 2.345678)).toBeNull();
  });
});

describe('node location matching', () => {
  it.each([
    ['美国圣何塞 01', 'US', 'San Jose'],
    ['英国伦敦 [CM]', 'GB', 'London'],
    ['US-West', 'US', 'Los Angeles'],
    ['美西', 'US', 'Los Angeles'],
    ['US Texas', 'US', 'Dallas'],
    ['US, Virginia, Ashburn', 'US', 'Ashburn'],
    ['美国加州洛杉矶', 'US', 'Los Angeles'],
    ['US-CA Los Angeles', 'US', 'Los Angeles'],
    ['JP Osaka', 'JP', 'Osaka'],
    ['大阪', 'JP', 'Osaka'],
    ['香港精品-3倍', 'HK', 'Hong Kong'],
    ['韩国 首尔', 'KR', 'Seoul'],
    ['美国硅谷 - IEPL', 'US', 'San Jose'],
    ['🇹🇭 泰国 02', 'TH', 'Bangkok'],
    ['🇯🇵 日本 [CM]', 'JP', 'Tokyo'],
    ['马来西亚', 'MY', 'Kuala Lumpur'],
    ['加拿大魁北克', 'CA', 'Quebec'],
    ['印尼', 'ID', 'Jakarta'],
    ['美国 MattHews', 'US', 'Matthews'],
    ['美国 Kent', 'US', 'Kent'],
    ['美国锡考克斯', 'US', 'Secaucus'],
    ['US Southfield', 'US', 'Southfield'],
  ])('recommends a primary place for %s', (q, cc, english) =>
    expect(suggest(q)).toMatchObject({ cc, english }),
  );
  it('keeps state, country and city-only cases distinct', () => {
    expect(index.recommend('🇺🇸 California')).toMatchObject({ kind: 'region', regionScope: 'state' });
    expect(index.recommend('🇺🇸')).toMatchObject({ kind: 'region', regionScope: 'country' });
    expect(index.recommend('美国硅谷').kind).toBe('region');
    expect(index.recommend('未标明地区').kind).toBe('unknown');
    expect(index.recommend('🇺🇸 West', { cc: 'US', city: 'New York City' }).kind).toBe('conflict');
    expect(index.recommend('🇺🇸', { cc: 'US', city: 'Seattle' }).places[0].english).toBe('Seattle');
  });
  it('does not silently replace the target with a different entry city', () => {
    const entry = { cc: 'CA', city: 'Montreal' };
    const advice = index.recommend('美国洛杉矶', entry);
    expect(advice.kind).toBe('conflict');
    expect(advice.places[0].city).toBe('洛杉矶');
    expect(advice.entry).toMatchObject({ city: '蒙特利尔', language: 'fr-CA' });
    expect(index.recommend('美国Hong Kong').kind).toBe('conflict');
    expect(index.recommend('美国Singapore').places[0].cc).toBe('SG');
    expect(index.recommend('未标明', entry).source).toBe('ip');
    expect(index.recommend('未标明', { cc: 'US', city: '', lat: 37.337, lon: -121.89 }).approximate).toBe(
      true,
    );
  });
  it('does not truncate city names beginning with a US state', () => {
    for (const q of ['美国堪萨斯城', '美国 Kansas City']) {
      const result = index.recommend(q);
      expect(result.places.map((p) => p.areaCode)).toEqual(expect.arrayContaining(['KS', 'MO']));
      expect(
        index.recommend(q, { cc: 'US', city: 'Kansas City', lat: 39.1, lon: -94.58 }).places[0].areaCode,
      ).toBe('MO');
    }
    expect(suggest('US Virginia Beach').english).toBe('Virginia Beach');
    expect(suggest('US Colorado Springs').english).toBe('Colorado Springs');
  });
  it('keeps Oregon and Ohio alternatives, ranks IP matches first, never counts a relay twice', () => {
    const a = index.recommend('美国Boardman');
    expect(a.kind).toBe('multiple');
    expect(new Set(a.places.map((p) => p.areaCode))).toEqual(new Set(['OR', 'OH']));
    expect(index.recommend('美国 Boardman OR').places[0].areaCode).toBe('OR');
    const hint = index.recommend('美国Boardman', { cc: 'US', city: 'Boardman', lat: 45.84, lon: -119.7 });
    expect(hint.places[0].areaCode).toBe('OR');
    expect(hint.places).toHaveLength(2);
    expect(hint.source).toBe('name-ip');
  });
  it('keeps per-ID preferences distinct and reversible, with independent city filters', () => {
    const rows = [
      { name: '台湾', id: 'a', preferred: 'geo:1673820' },
      { name: '台湾', id: 'b' },
      { name: '台湾', id: 'c', preferred: 'geo:0' },
    ];
    const hints = index.request({ action: 'match', nodes: rows }) as Library;
    expect(hints.a.places[0].city).toBe('高雄');
    expect(hints.b.places[0].city).toBe('台北');
    expect(hints.c.places[0].city).toBe('台北');
    const list = rows as unknown as ProxyNode[];
    const keywords = (id: string) => placeKeywords(hints[id]);
    expect(matchNodes(list, '', { query: '高雄', field: 'name' }, 'default', keywords)).toHaveLength(0);
    expect(matchNodes(list, '', { query: 'Kaohsiung', field: 'city' }, 'default', keywords)).toHaveLength(
      1,
    );
    expect(matchNodes(list, '', { query: 'Asia/Taipei', field: 'any' }, 'default', keywords)).toHaveLength(
      3,
    );
  });
});
