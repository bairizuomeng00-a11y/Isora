import { readFile } from 'node:fs/promises';
import { isIP } from 'node:net';
import { join } from 'node:path';
import { gunzip } from 'node:zlib';
import { promisify } from 'node:util';
import { Reader, type CityResponse } from 'mmdb-lib';
import type { IPHint } from '../shared/regions';

// Resolve locally against a public, static dataset. No DNS, HTTP, TCP or proxy connections.
// Do not keep a full MMDB mapping resident just because a container stays open.
const unpack = promisify(gunzip);
let loading: Promise<Reader<CityResponse>> | undefined;
const cache = new Map<string, IPHint | null>();
async function database() {
  if (!loading) {
    loading = readFile(join(__dirname, 'assets', 'ip-city.mmdb.gz'))
      .then((buffer) => unpack(buffer, { maxOutputLength: 240 * 1024 * 1024 }))
      .then((data) => new Reader<CityResponse>(data))
      .finally(() => {
        loading = undefined;
      });
  }
  return loading;
}
export function extractPublicIP(value: string) {
  let host = value.trim();
  if (!host || host.length > 300) return '';
  if (!isIP(host)) {
    try {
      const url = new URL(host.includes('://') ? host : 'http://' + host);
      if (
        url.username ||
        url.password ||
        !['http:', 'https:', 'socks5:', 'socks5h:'].includes(url.protocol)
      )
        return '';
      host = url.hostname.replace(/^\[|\]$/g, '');
    } catch {
      return '';
    }
  }
  const version = isIP(host);
  if (!version) return '';
  if (version === 4) {
    if (!value.includes(host)) return '';
    const [a, b, c] = host.split('.').map(Number);
    if (
      [0, 10, 127].includes(a) ||
      a >= 224 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && (b === 168 || (b === 0 && (c === 0 || c === 2)))) ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 198 && ((b >= 18 && b <= 19) || (b === 51 && c === 100))) ||
      (a === 203 && b === 0 && c === 113)
    )
      return '';
  } else if (!/^[23][0-9a-f]{3}:/i.test(host) || /^2001:0?db8:/i.test(host)) return '';
  return host;
}
export function lookupRecord(reader: Reader<CityResponse>, ip: string): IPHint | null {
  try {
    const row = reader.get(ip);
    const cc = row?.country?.iso_code;
    if (!cc || !/^[A-Z]{2}$/.test(cc)) return null;
    return {
      cc,
      city: row?.city?.names?.en || '',
      id: row?.city?.geoname_id,
      area: row?.subdivisions?.[0]?.iso_code,
      lat: row?.location?.latitude,
      lon: row?.location?.longitude,
    };
  } catch {
    return null;
  }
}
export async function localHints(items: { id: string; server: string }[]) {
  const results: Record<string, IPHint> = Object.create(null);
  const hosts = items
    .map((item) => ({ id: item.id, ip: extractPublicIP(item.server || '') }))
    .filter((row) => row.ip);
  if (!hosts.length) return results;
  let reader: Reader<CityResponse> | undefined;
  if (hosts.some((row) => !cache.has(row.ip))) reader = await database();
  for (const { id, ip } of hosts) {
    if (!cache.has(ip) && reader) {
      if (cache.size >= 8192) cache.delete(cache.keys().next().value!);
      cache.set(ip, lookupRecord(reader, ip));
    }
    const hint = cache.get(ip);
    if (hint) results[id] = hint;
  }
  return results;
}
