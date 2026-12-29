// Runs only in a dedicated worker. Never sends a name to a network service.
import {
  countries,
  cityCodes,
  flagCodes,
  textKey,
  withoutFlags,
  type Place,
  type RegionRequest,
  type Library,
  type Suggestion,
  type Matches,
  type IPHint,
} from './regions';
type City = [
  id: number,
  cc: string,
  area: string,
  en: string,
  zh: string,
  aliases: string,
  lat: number,
  lon: number,
  zone: string,
];
export type AtlasData = [areas: Record<string, [string, string]>, rows: City[]];
const regionKeys = new Map<string, string>();
const countryWords = new Map<string, string>();
const normalizedCountry = new Map<string, string>();
const bypass = new Set([
  'isp',
  'node',
  'test',
  'ipv',
  'auto',
  'home',
  'relay',
  'direct',
  'premium',
  'vip',
  'high',
  'low',
  'line',
  'service',
  'server',
  'public',
  'private',
  'basic',
  'vless',
  'http',
  'https',
  'socks',
  'wifi',
  'media',
  'game',
  'vmess',
  'proxy',
  'edge',
  'warp',
  'cdn',
  'plus',
  'only',
  'asia',
  'africa',
  'europe',
  'oceania',
  'random',
  'global',
  'world',
  'direct',
  'auto',
  'streaming',
  'mixed',
  'download',
  'netflix',
  'youtube',
  'disney',
  'hbo',
  'udp',
  'tcp',
  'wireguard',
  'ip',
  'iplc',
  'iepl',
  'bgp',
  'gia',
  'vps',
  'ipv4',
  'ipv6',
  'mobile',
  'best',
  '高速',
  '试用',
  '免费',
  '通用',
]);
const uppercaseCity = new Set(Object.keys(cityCodes).filter((k) => !['MEX', 'AUS', 'BLR'].includes(k)));
const stateCodes = new Set(
  'AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY'.split(
    ' ',
  ),
);
const areaAliases: Record<string, string[]> = {
  CA: [
    '加州',
    '加利福尼亞',
    '加利福尼亞州',
    '美西',
    '美国西部',
    '美國西部',
    '西海岸',
    'west',
    'westcoast',
    'uswest',
  ],
  NY: ['美东', '美東', '东海岸', '東海岸', 'east', 'eastcoast', 'useast', '紐約州'],
  TX: ['德州', '德克萨斯', '德克薩斯', '德克萨斯州', '德克薩斯州'],
  VA: ['维吉尼亚', '維吉尼亞', '弗吉尼亞'],
  WA: ['华州', '華州', '華盛頓州', 'washingtonstate'],
  NJ: ['新澤西', '纽泽西', '紐澤西'],
  OR: ['俄勒岡', '奧勒岡', '奥勒冈'],
  IL: ['伊利诺', '伊利諾', '美中', 'central', 'uscentral'],
  FL: ['佛州', '佛羅里達'],
  MA: ['麻省', '麻州'],
  NV: ['内华达', '內華達'],
  DC: ['华盛顿特区', '華盛頓特區', 'washingtondc'],
};
const stateHubs: Record<string, number> = {
  CA: 5368361,
  NY: 5128581,
  TX: 4684888,
  VA: 4744870,
  WA: 5809844,
  IL: 4887398,
  NJ: 5101798,
  OR: 5746545,
  FL: 4164138,
  HI: 5856195,
  AZ: 5308655,
  NV: 5506956,
  DC: 4140963,
  MO: 4393217,
  OH: 4509177,
};
const directional = new Set(['west', 'east', 'central', 'westcoast', 'eastcoast']);

const territoryWords: [string, string][] = [];
for (const [cc, [zh, en, , aliases]] of Object.entries(countries)) {
  const names = [zh, en, ...aliases.split(' ')];
  const words = [cc, ...names].filter(Boolean);
  normalizedCountry.set(cc, words.map(textKey).join(' '));
  for (const word of words) {
    if (/^[A-Z]{2,3}$/.test(word)) regionKeys.set(word, cc);
    else if (/^[\p{Script=Han}]{2,}$/u.test(word)) territoryWords.push([word, cc]);
    else if (word.length > 2) countryWords.set(textKey(word), cc);
  }
}
regionKeys.set('UK', 'GB');
for (const [name, cc] of Object.entries({
  hongkong: 'HK',
  taiwan: 'TW',
  macao: 'MO',
  macau: 'MO',
  korea: 'KR',
  uae: 'AE',
  unitedstatesofamerica: 'US',
}))
  countryWords.set(name, cc);
territoryWords.push(['韩國', 'KR'], ['韩囯', 'KR']);
territoryWords.sort((a, b) => b[0].length - a[0].length);

const empty = (): Suggestion => ({ kind: 'unknown', places: [], countries: [] });
const uniq = <T>(items: T[]) => Array.from(new Set(items));
function langFor(cc: string, area: string) {
  if (cc === 'CA' && area === '10') return 'fr-CA';
  if (cc === 'CH' && ['GE', 'VD', 'JU', 'NE'].includes(area)) return 'fr-CH';
  if (cc === 'CH' && area === 'TI') return 'it-CH';
  if (cc === 'BE' && ['WAL', 'BRU'].includes(area)) return 'fr-BE';
  return countries[cc][2];
}
function tokens(raw: string) {
  const clean = withoutFlags(raw.normalize('NFKC'))
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/[-|_]\s*(?:中|高|低|普通|专线|标准|优选)\s*[-|_].*$/, '')
    .replace(/(?:\d+(?:\.\d+)?)\s*(?:x|倍|倍率|gb|mb|ms|g|m|tb|天)/gi, ' ')
    .replace(
      /[\[(【]\s*(?:CM(?:I|CC)?|CT(?:G|CC)?|CU(?:N)?|IPLC|IEPL|BGP|CN2|GIA|IPV[46]|ISP|VIP|倍率|原生)\s*[\])】]/gi,
      ' ',
    )
    .replace(
      /(独享|原生|直连|转发|中转|节点|专线|精品|家宽|家庭|流媒体|线路|普通|宽带|落地|游戏|倍率|高速|标准|解锁|优选|备用|电信|移动|联通|自动|地区)/gu,
      ' ',
    );
  return clean.trim();
}
type Components = { codes: string[]; cityWords: string[]; state: string; regional: boolean };
function parseLabel(raw: string): Components {
  let label = tokens(raw);
  const explicit: string[] = [];
  for (const [word, cc] of territoryWords) {
    if (!label.includes(word)) continue;
    explicit.push(cc);
    label = label.replaceAll(word, ' ');
  }
  const flags = uniq(flagCodes(raw));
  if (
    flags.includes('CN') &&
    /(?:台北|臺北|台中|臺中|台南|臺南|高雄|新北|桃園|桃园|台東|臺東|台东|新竹|基隆|花蓮|花莲|Taipei|Kaohsiung|Taichung)/i.test(
      label,
    )
  )
    explicit.push('TW');
  const parts =
    label
      .match(/[\p{L}\p{M}]+/gu)
      ?.flatMap((t) => t.match(/[\p{Script=Han}]+|[^\p{Script=Han}]+/gu) || []) || [];
  const cityWords: string[] = [];
  let state = '';
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    const key = part.toUpperCase();
    if (
      bypass.has(part.toLowerCase()) ||
      part.length < 2 ||
      (part === 'CM' && (explicit.length || flags.length))
    )
      continue;
    let found = false;
    for (let count = Math.min(4, parts.length - i); count > 0; count--) {
      const phrase = textKey(parts.slice(i, i + count).join(''));
      const cc = countryWords.get(phrase);
      if (!cc) continue;
      explicit.push(cc);
      i += count - 1;
      found = true;
      break;
    }
    if (found) continue;
    if (
      (explicit.includes('US') || flags.includes('US')) &&
      stateCodes.has(key) &&
      part === key &&
      !uppercaseCity.has(key)
    ) {
      state = key;
      continue;
    }
    const cc = regionKeys.get(key);
    if (cc && !uppercaseCity.has(key) && (part.length === 2 || key === part)) {
      explicit.push(cc);
      continue;
    }
    if (part.length >= 3 || uppercaseCity.has(key) || /[\p{Script=Han}]/u.test(part))
      cityWords.push(part);
  }
  // Some subscriptions group Taiwan, Hong Kong and Macau under an umbrella flag.
  // Prefer the specific written destination; preserve other genuine conflicts for review.
  const specific = explicit.some((c) => ['TW', 'HK', 'MO'].includes(c));
  const codes = uniq([...explicit, ...flags]).filter((c) => !specific || c !== 'CN');
  return {
    codes,
    cityWords: cityWords.slice(0, 10),
    state,
    regional: /硅谷|矽谷|silicon\s*valley/i.test(label),
  };
}

export class RegionIndex {
  private areas: AtlasData[0];
  private rows: City[];
  private byID = new Map<number, number>();
  private byName = new Map<string, number | number[]>();
  private lookup: string[] = [];
  private regionAreas = new Map<string, string>();
  private hot = new Map<string, number[]>();
  private stateNames = new Map<string, string>();
  private stateTop = new Map<string, number>();
  private statePhrases: string[] = [];
  private labelsCache = new Map<string, Suggestion>();
  private grid = new Map<string, number[]>();
  private lastSearch?: { key: string; indexes: number[] };

  constructor([areas, rows]: AtlasData) {
    this.rows = rows;
    this.areas = areas;
    for (const [key, [name, en]] of Object.entries(areas)) {
      this.regionAreas.set(
        key,
        [
          textKey(name),
          textKey(en),
          key.substring(3).toLowerCase(),
          (
            {
              'US.CA': '加州',
              'US.TX': '德州 德克萨斯',
              'US.VA': '维吉尼亚',
              'US.WA': '华州',
              'US.NJ': '新泽西 新澤西',
            } as Record<string, string>
          )[key] || '',
        ].join(' '),
      );
    }
    for (const code of stateCodes) {
      const [zh, en] = areas['US.' + code] || [];
      const names = [zh, ...(areaAliases[code] || [])];
      // London/Paris etc. have namesakes; New York / Washington are also city names.
      if (!['WA', 'NY', 'GA', 'DC'].includes(code)) names.push(zh?.replace(/州$/, ''), en);
      for (const name of names.filter(Boolean)) this.stateNames.set(textKey(name), code);
    }
    this.statePhrases = [...this.stateNames.keys()].sort((a, b) => b.length - a.length);
    for (let i = 0; i < rows.length; i++) {
      const [id, cc, area, english, zh, aliases] = rows[i];
      if (cc === 'US' && (!this.stateTop.has(area) || stateHubs[area] === id))
        this.stateTop.set(area, i);
      this.byID.set(id, i);
      const square = cc + '.' + Math.floor(rows[i][6]) + '.' + Math.floor(rows[i][7]);
      let bucket = this.grid.get(square);
      if (!bucket) {
        bucket = [];
        this.grid.set(square, bucket);
      }
      bucket.push(i);
      const en = textKey(english),
        other = aliases.split(' ').map(textKey).filter(Boolean);
      const terms = [en, zh, ...other];
      this.lookup.push(terms.join(' '));
      if (!this.hot.has(cc)) this.hot.set(cc, []);
      const top = this.hot.get(cc)!;
      if (top.length < 8) top.push(i);
      const variants = [
        en,
        zh,
        ...aliases
          .split(' ')
          .filter((t) => /^[A-Z]{2,3}$/.test(t) || /[\p{Script=Han}]/u.test(t) || t.length >= 5)
          .map(textKey),
      ];
      for (const word of new Set(variants)) {
        if (word.length < 2 || bypass.has(word)) continue;
        const known = this.byName.get(word);
        if (known === undefined) this.byName.set(word, i);
        else if (typeof known === 'number') this.byName.set(word, [known, i]);
        else known.push(i);
      }
    }
  }
  private place(index: number): Place {
    const [id, cc, areaCode, english, zh, , latitude, longitude, timezone] = this.rows[index];
    const area = this.areas[cc + '.' + areaCode]?.[0] || '';
    return {
      id: 'geo:' + id,
      cc,
      city: zh || english,
      english,
      englishArea: this.areas[cc + '.' + areaCode]?.[1] || area,
      area,
      areaCode,
      timezone,
      language: langFor(cc, areaCode),
      latitude,
      longitude,
    };
  }
  private main(cc: string) {
    return this.byID.get(countries[cc]?.[4]) ?? this.hot.get(cc)?.[0];
  }
  private index(id: string) {
    return this.byID.get(Number(id.replace(/^geo:/, '')));
  }
  resolve(latitude: number, longitude: number, id?: string): Place | null {
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
    let i = id ? this.index(id) : undefined;
    if (i === undefined || this.rows[i][6] !== latitude || this.rows[i][7] !== longitude)
      i = this.rows.findIndex((c) => c[6] === latitude && c[7] === longitude);
    return i < 0 ? null : this.place(i);
  }
  private parseState(raw: string[], allowDirection: boolean) {
    const words = raw.map(textKey).filter(Boolean);
    for (let pos = 0; pos < words.length; pos++) {
      // Kansas City (堪萨斯城), Virginia Beach etc. are cities in their own right.
      // Do not drop a state-name prefix if the complete phrase matches a US city.
      let span = 0;
      for (let n = Math.min(words.length - pos, 4); n > 0; n--) {
        const phrase = words.slice(pos, pos + n).join('');
        if (this.stateNames.has(phrase)) continue;
        const hit = this.byName.get(phrase);
        if (
          hit !== undefined &&
          (Array.isArray(hit) ? hit : [hit]).some((i) => this.rows[i][1] === 'US')
        ) {
          span = n;
          break;
        }
      }
      if (span) {
        pos += span - 1;
        continue;
      }
      for (let width = Math.min(words.length - pos, 4); width > 0; width--) {
        const term = words.slice(pos, pos + width).join('');
        const code = this.stateNames.get(term);
        if (code && (allowDirection || !directional.has(term))) {
          return { code, words: [...words.slice(0, pos), ...words.slice(pos + width)] };
        }
      }
      const word = words[pos];
      if (/[\p{Script=Han}]/u.test(word)) {
        const prefix = this.statePhrases.find((p) => word.startsWith(p) && word.length > p.length);
        if (prefix)
          return {
            code: this.stateNames.get(prefix)!,
            words: [...words.slice(0, pos), word.slice(prefix.length), ...words.slice(pos + 1)],
          };
      }
    }
    return { code: '', words };
  }
  private identify(name: string): Suggestion {
    const { codes, cityWords, state: abbr, regional } = parseLabel(name);
    const area =
      !codes.length || codes.includes('US') ? this.parseState(cityWords, codes.includes('US')) : null;
    const state = area?.code || abbr;
    if (state && !codes.length) codes.push('US');
    const representatives = codes
      .map((cc) => (cc === 'US' && state ? (this.stateTop.get(state) ?? this.main(cc)) : this.main(cc)))
      .filter((i): i is number => i !== undefined);
    const mapped = area?.words || cityWords.map(textKey);
    let suggestions: number[] = [];
    for (let width = Math.min(mapped.length, 5); width > 0 && !suggestions.length; width--) {
      for (let i = 0; i <= mapped.length - width; i++) {
        const word = mapped.slice(i, i + width).join('');
        const code = word.toUpperCase();
        const hit = uppercaseCity.has(code) ? this.byID.get(cityCodes[code]) : undefined;
        const match = hit ?? this.byName.get(word);
        if (match === undefined) continue;
        suggestions.push(...(typeof match === 'number' ? [match] : match));
      }
    }
    suggestions = uniq(suggestions);
    const cityInCountry = suggestions.filter((i) => codes.includes(this.rows[i][1]));
    if (codes.length > 1 || (codes.length === 1 && suggestions.length > 0 && !cityInCountry.length)) {
      const choices = uniq([...suggestions.slice(0, 22), ...representatives.reverse()]).slice(0, 24);
      return {
        kind: 'conflict',
        countries: uniq([...codes, ...choices.map((i) => this.rows[i][1])]),
        places: choices.map((i) => this.place(i)),
      };
    }
    if (cityInCountry.length) suggestions = cityInCountry;
    if (state) {
      const inState = suggestions.filter((i) => this.rows[i][2] === state && this.rows[i][1] === 'US');
      if (inState.length) suggestions = inState;
      else if (suggestions.length && representatives.length)
        return {
          kind: 'conflict',
          countries: codes,
          places: uniq([...suggestions.slice(0, 22), ...representatives]).map((i) => this.place(i)),
        };
    }
    if (suggestions.length) {
      return {
        kind: suggestions.length > 1 ? 'multiple' : regional ? 'region' : 'city',
        ...(regional ? { regionScope: 'metro' as const } : {}),
        countries: uniq(suggestions.map((i) => this.rows[i][1])),
        places: suggestions.slice(0, 36).map((i) => this.place(i)),
      };
    }
    if (representatives.length) {
      return {
        kind: 'region',
        regionScope: state ? 'state' : 'country',
        countries: codes,
        places: [this.place(representatives[0])],
      };
    }
    return empty();
  }

  private fromIP(ip: IPHint): { p: Place; approximate: boolean } | null {
    if (!countries[ip.cc]) return null;
    const point = Number.isFinite(ip.lat) && Number.isFinite(ip.lon);
    const id = ip.id ? this.byID.get(ip.id) : undefined;
    if (id !== undefined && this.rows[id][1] === ip.cc) return { p: this.place(id), approximate: false };
    const key = textKey(ip.city.replace(/\s*\(.*\)\s*$/, ''));
    const found = this.byName.get(key);
    const indexes = (found === undefined ? [] : typeof found === 'number' ? [found] : found).filter(
      (i) => this.rows[i][1] === ip.cc,
    );
    const distance = (i: number) => {
      const row = this.rows[i];
      return Math.hypot(row[6] - ip.lat!, (row[7] - ip.lon!) * Math.cos((ip.lat! * Math.PI) / 180));
    };
    if (indexes.length) {
      if (point) indexes.sort((a, b) => distance(a) - distance(b));
      else if (ip.area)
        indexes.sort(
          (a, b) => Number(this.rows[b][2] === ip.area) - Number(this.rows[a][2] === ip.area),
        );
      if (!point || distance(indexes[0]) < 1) return { p: this.place(indexes[0]), approximate: false };
    }
    if (point) {
      let best = -1;
      let closest = 0.5;
      for (let x = Math.floor(ip.lat!) - 1; x <= Math.floor(ip.lat!) + 1; x++) {
        for (let y = Math.floor(ip.lon!) - 1; y <= Math.floor(ip.lon!) + 1; y++) {
          for (const i of this.grid.get(ip.cc + '.' + x + '.' + y) || []) {
            const d = distance(i);
            if (d < closest) {
              best = i;
              closest = d;
            }
          }
        }
      }
      if (best >= 0) return { p: this.place(best), approximate: true };
    }
    const capital = this.main(ip.cc);
    return capital == null ? null : { p: this.place(capital), approximate: true };
  }
  recommend(raw: string, ip?: IPHint): Suggestion {
    const named = this.fromName(raw);
    if (!ip) return named;
    const mapped = this.fromIP(ip);
    if (!mapped) return named;
    const entry = mapped.p;
    if (!named.places.length)
      return {
        kind: 'city',
        places: [entry],
        countries: [entry.cc],
        source: 'ip',
        entry,
        approximate: mapped.approximate,
      };
    const exact = named.places.some((p) => p.id === entry.id);
    const isRegion =
      named.kind === 'region' &&
      named.countries.includes(entry.cc) &&
      (named.regionScope === 'country' ||
        (named.regionScope === 'state' && named.places[0].areaCode === entry.areaCode));
    const combined = uniq([...named.countries, entry.cc]);
    const agree = exact || isRegion;
    // A relay IP can be in a different city or country from its exit. Keep the written
    // destination first unless the endpoint helps narrow a country or a namesake.
    const places = agree
      ? [entry, ...named.places.filter((p) => p.id !== entry.id)]
      : [...named.places, entry];
    return {
      kind:
        named.kind === 'conflict' || !agree
          ? 'conflict'
          : isRegion && mapped.approximate
            ? 'region'
            : 'city',
      places,
      countries: combined,
      source: agree ? 'name-ip' : 'name',
      entry,
      approximate: mapped.approximate,
    };
  }
  withPreference(result: Suggestion, preferred?: string): Suggestion {
    if (!preferred || !/^geo:\d+$/.test(preferred)) return result;
    const i = this.index(preferred);
    if (i === undefined) return result;
    const p = this.place(i);
    return {
      kind: 'city',
      source: 'custom',
      entry: result.entry,
      places: [p, ...result.places.filter((row) => row.id !== p.id)],
      countries: uniq([p.cc, ...result.countries]),
    };
  }
  private fromName(raw: string): Suggestion {
    const name = raw.slice(0, 240);
    const key = flagCodes(name).join(',') + '|' + tokens(name).replace(/\d+/g, ' ');
    const cached = this.labelsCache.get(key);
    if (cached) return cached;
    const result: Suggestion = { ...this.identify(name), source: 'name' };
    if (this.labelsCache.size > 4000) this.labelsCache.clear();
    this.labelsCache.set(key, result);
    return result;
  }

  search(query: string, page = 0, size = 48, ids?: string[]): Matches {
    const q = query.normalize('NFKC').trim().slice(0, 140);
    const key = JSON.stringify([q, ids]);
    if (this.lastSearch?.key !== key) {
      const eligible = ids
        ? uniq(ids.map((id) => this.index(id)).filter((i): i is number => i !== undefined))
        : null;
      const directCountry =
        flagCodes(q)[0] || (!uppercaseCity.has(q.toUpperCase()) && regionKeys.get(q.toUpperCase()));
      let needle = withoutFlags(q);
      const filters: string[] = [];
      for (const [name, cc] of territoryWords) {
        if (needle.startsWith(name)) {
          filters.push(cc);
          needle = needle.slice(name.length);
          break;
        }
      }
      if (directCountry && !filters.length) {
        filters.push(directCountry);
        if (!flagCodes(q).length) needle = '';
      }
      const words = needle
        .split(/[\s,，·/]+/)
        .map(textKey)
        .filter(Boolean);
      if (
        words.length > 1 &&
        words[0].length === 2 &&
        regionKeys.has(words[0].toUpperCase()) &&
        !filters.length
      ) {
        filters.push(regionKeys.get(words.shift()!.toUpperCase())!);
      }
      if (
        words.length > 1 &&
        filters.includes('US') &&
        stateCodes.has(words[0].toUpperCase()) &&
        words[0] !== 'la'
      ) {
        const code = words.shift()!.toUpperCase();
        words.unshift(textKey(this.areas['US.' + code][0]));
      }
      const state =
        !filters.length || filters.includes('US')
          ? this.parseState(words, filters.includes('US'))
          : null;
      if (state?.code) words.splice(0, words.length, ...state.words);
      const joined = words.join('');
      const searchedZone = q.includes('/') ? q.toLowerCase().replace(/\s+/g, '_') : '';
      const cityCode =
        words.length === 1 && uppercaseCity.has(joined.toUpperCase())
          ? cityCodes[joined.toUpperCase()]
          : null;
      const specialArea = state?.code ? 'US.' + state.code : '';
      const scores: number[][] = Array.from({ length: 6 }, () => []);
      const matchesCountry = new Map<string, boolean[]>();
      const fullCountry = new Set<string>();
      for (const [cc, terms] of normalizedCountry) {
        matchesCountry.set(
          cc,
          words.map((word) => word.length >= 2 && terms.includes(word)),
        );
        if (joined.length > 2 && terms.split(' ').includes(joined)) fullCountry.add(cc);
      }
      if (eligible?.length === 0) this.lastSearch = { key, indexes: [] };
      else {
        const n = eligible?.length ?? this.rows.length;
        for (let pos = 0; pos < n; pos++) {
          const i = eligible ? eligible[pos] : pos;
          const [id, cc, area, en, zh, , , , zone] = this.rows[i];
          if (filters.length && !filters.includes(cc)) continue;
          const fields = this.lookup[i];
          if (specialArea && specialArea !== cc + '.' + area) continue;
          if (searchedZone && zone.toLowerCase().includes(searchedZone)) {
            scores[1].push(i);
            continue;
          }
          if (cityCode && id !== cityCode) continue;
          if (cityCode && id === cityCode) {
            scores[0].push(i);
            continue;
          }
          const top = specialArea ? this.stateTop.get(area) === i : countries[cc][4] === id;
          if (!words.length || fullCountry.has(cc)) {
            scores[(specialArea || filters.length || words.length) && top ? 0 : 3].push(i);
            continue;
          }
          const countryHints = matchesCountry.get(cc)!;
          let match = true;
          for (let w = 0; w < words.length; w++) {
            const word = words[w];
            if (
              fields.includes(word) ||
              countryHints[w] ||
              this.regionAreas.get(cc + '.' + area)?.includes(word) ||
              zone.toLowerCase().includes(word)
            )
              continue;
            match = false;
            break;
          }
          if (!match) continue;
          const score =
            joined === zh ||
            joined === en.toLowerCase() ||
            (' ' + fields + ' ').includes(' ' + joined + ' ')
              ? 0
              : fields.startsWith(joined) || zh.startsWith(joined)
                ? 1
                : fields.includes(joined)
                  ? 2
                  : words.every((w) => fields.includes(w))
                    ? 3
                    : 4;
          scores[score].push(i);
        }
        this.lastSearch = { key, indexes: scores.flat() };
      }
    }
    const selected = this.lastSearch.indexes;
    return {
      count: selected.length,
      rows: selected.slice(page * size, (page + 1) * size).map((i) => this.place(i)),
    };
  }

  request(req: RegionRequest) {
    switch (req.action) {
      case 'match': {
        const hints: Library = Object.create(null);
        for (const row of req.nodes)
          hints[row.id] = this.withPreference(this.recommend(row.name, row.ip), row.preferred);
        return hints;
      }
      case 'resolve':
        return this.resolve(req.latitude, req.longitude, req.id);
      case 'search':
        return this.search(req.query, req.page, req.size, req.ids);
    }
  }
}
