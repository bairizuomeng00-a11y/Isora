import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { Reader, type CityResponse } from 'mmdb-lib';
import { extractPublicIP, localHints, lookupRecord } from './region-ip';

describe('offline city lookup', () => {
  it('only accepts literal, public IP endpoints', async () => {
    const blocked = [
      'host.example',
      '127.0.0.1:8123',
      '[::1]:8080',
      '10.3.4.5',
      'localhost',
      '[fe80::1]:8080',
      '239.1.2.3',
      '10.0.2.1',
      '192.168.0.2',
      '198.18.0.25',
      '172.17.0.1',
      '100.100.1.2',
      '192.0.2.1',
      '203.0.113.1',
      '2001:db8::2',
      '1.2.3',
      'user:test@8.8.8.8:1080',
      'socks5://customer@1.1.1.1:443',
    ];
    for (const value of blocked) expect(extractPublicIP(value), value).toBe('');
    expect(Object.keys(await localHints(blocked.map((server, i) => ({ id: String(i), server }))))).toEqual(
      [],
    );
    expect(extractPublicIP('socks5://1.1.1.1:8080')).toBe('1.1.1.1');
    expect(extractPublicIP('http://[2606:4700:4700::1111]:443')).toBe('2606:4700:4700::1111');
  });
  it('verifies the offline December 2026 snapshot and reads both address families with no network', () => {
    const packed = readFileSync('assets/ip-city.mmdb.gz');
    expect(createHash('sha256').update(packed).digest('hex')).toBe(
      '9d04994aff5295a26485012de9ef78510b62d2855f23b770f6934235afc12ae4',
    );
    const data = gunzipSync(packed);
    const reader = new Reader<CityResponse>(data);
    for (const ip of ['1.1.1.1', '2606:4700:4700::1111']) {
      const result = lookupRecord(reader, ip);
      expect(result?.cc).toMatch(/^[A-Z]{2}$/);
      expect(JSON.stringify(result)).not.toContain(ip);
    }
    expect(lookupRecord(reader, 'invalid')).toBeNull();
  });
});
