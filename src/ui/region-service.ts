import { tr } from '../shared/i18n';
import compatibility from '../shared/compatibility.json';
import { useEffect, useMemo, useState } from 'react';
import { cmd } from './common';
import type { Library, RegionRequest, Matches, Place, IPHint } from '../shared/regions';

let serial = 0;
let worker: Worker | undefined;
let expiry: number | undefined;
const tasks = new Map<
  number,
  { resolve: (value: any) => void; reject: (error: Error) => void; timer: number }
>();

function stop() {
  if (worker) worker.terminate();
  worker = undefined;
  window.clearTimeout(expiry);
  for (const task of tasks.values()) {
    window.clearTimeout(task.timer);
    task.reject(new Error(tr('离线地址库未能载入')));
  }
  tasks.clear();
}
function connect() {
  window.clearTimeout(expiry);
  if (worker) return worker;
  const created = new Worker(new URL('./assets/region-worker.js', document.baseURI), {
    name: tr('离线地区检索'),
  });
  created.onmessage = ({ data }) => {
    const task = tasks.get(data.key);
    if (!task) return;
    window.clearTimeout(task.timer);
    tasks.delete(data.key);
    if (data.failure) task.reject(new Error(tr('无法查询该地点')));
    else task.resolve(data.result);
    if (!tasks.size) expiry = window.setTimeout(stop, 60000);
  };
  created.onerror = () => {
    if (worker === created) stop();
  };
  worker = created;
  return worker;
}
export function requestRegion<T>(request: RegionRequest) {
  return new Promise<T>((resolve, reject) => {
    const port = connect();
    const key = ++serial;
    tasks.set(key, { resolve, reject, timer: window.setTimeout(stop, 25000) });
    port.postMessage({ key, request });
  });
}
const locationKey = compatibility.nodeCities;
const onEdit = 'isora-node-city';
const readPreferences = (): Map<string, string> => {
  try {
    const rows = JSON.parse(localStorage.getItem(locationKey) || '[]');
    return new Map(
      rows.filter(
        (row: unknown) =>
          Array.isArray(row) &&
          typeof row[0] === 'string' &&
          typeof row[1] === 'string' &&
          /^geo:\d+$/.test(row[1]),
      ),
    );
  } catch {
    return new Map();
  }
};
// Keep only opaque node IDs and GeoNames IDs, never endpoint or subscription details.
export function saveCityPreference(id: string, placeId: string, nodes: readonly { id: string }[]) {
  const values = readPreferences();
  const live = new Set(nodes.map((node) => node.id));
  if (!live.has(id)) return false;
  for (const known of values.keys()) if (!live.has(known)) values.delete(known);
  if (placeId) values.set(id, placeId);
  else values.delete(id);
  try {
    if (values.size) localStorage.setItem(locationKey, JSON.stringify([...values]));
    else localStorage.removeItem(locationKey);
    window.dispatchEvent(new Event(onEdit));
    return true;
  } catch {
    return false;
  }
}
export interface LocationLibrary {
  hints: Library;
  counts: Map<string, number>;
  loading: boolean;
  error: boolean;
}
export function useLocationLibrary(nodes: { id: string; name: string; server?: string }[], manual = '') {
  const [hints, setHints] = useState<Library>({});
  const [state, setState] = useState<'busy' | 'ready' | 'error'>('busy');
  const [preferences, refresh] = useState(readPreferences);
  useEffect(() => {
    const read = () => refresh(readPreferences());
    window.addEventListener(onEdit, read);
    return () => window.removeEventListener(onEdit, read);
  }, []);
  const names = useMemo(
    () => JSON.stringify(nodes.map(({ name, id, server }) => ({ id, name, server }))),
    [nodes],
  );
  useEffect(() => {
    let active = true;
    setState('busy');
    const list: { name: string; id: string }[] = JSON.parse(names);
    // Don't offer the previous IP's advice while the manual input is changing.
    setHints((previous) => {
      if (!previous['@manual']) return previous;
      const copy = { ...previous };
      delete copy['@manual'];
      return copy;
    });
    if (manual.trim()) list.push({ id: '@manual', name: '' });
    if (!list.length) {
      setHints({});
      setState('ready');
      return;
    }
    const timer = window.setTimeout(
      async () => {
        const matches = list.map(({ id, name }) => ({ id, name, preferred: preferences.get(id) }));
        const provisional = requestRegion<Library>({ action: 'match', nodes: matches });
        try {
          // Run the two local indexes concurrently. Only place metadata enters the worker.
          const [byName, ips] = (await Promise.all([
            provisional,
            cmd('regionHints', { manual }).catch(() => ({})),
          ])) as [Library, Record<string, IPHint>];
          if (!active) return;
          const results = Object.keys(ips).length
            ? await requestRegion<Library>({
                action: 'match',
                nodes: matches.map((row) => ({ ...row, ip: ips[row.id] })),
              })
            : byName;
          if (active) {
            setHints(results);
            setState('ready');
          }
        } catch {
          if (active) {
            setHints({});
            setState('error');
          }
        }
      },
      manual ? 240 : 0,
    );
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [names, manual, preferences]);
  const counts = useMemo(() => {
    const totals = new Map<string, number>();
    // One recommendation per subscription node. Other namesakes stay in the candidate list.
    for (const [id, suggestion] of Object.entries(hints)) {
      const place = suggestion.places[0];
      if (id !== '@manual' && place) totals.set(place.id, (totals.get(place.id) || 0) + 1);
    }
    return totals;
  }, [hints]);
  return { hints, counts, loading: state === 'busy', error: state === 'error' };
}

export function usePlaceSearch(
  options: { query: string; page: number; ids?: string[]; size: number } | null,
) {
  const [result, save] = useState<Matches>({ rows: [], count: 0 });
  const [completed, done] = useState('');
  const [error, fail] = useState(false);
  const encoded = options ? JSON.stringify(options) : '';
  useEffect(() => {
    if (!encoded) return;
    let active = true;
    const trigger = window.setTimeout(
      () => {
        requestRegion<Matches>({ action: 'search', ...JSON.parse(encoded) }).then(
          (data) => {
            if (active) {
              save(data);
              done(encoded);
              fail(false);
            }
          },
          () => {
            if (active) {
              save({ rows: [], count: 0 });
              done(encoded);
              fail(true);
            }
          },
        );
      },
      options?.query ? 65 : 0,
    );
    return () => {
      active = false;
      window.clearTimeout(trigger);
    };
  }, [encoded]);
  const loading = !!encoded && completed !== encoded;
  return {
    loading,
    error: error && !loading,
    rows: loading ? [] : result.rows,
    count: loading ? 0 : result.count,
  };
}
export function useSavedPlace(fp?: { latitude: number; longitude: number; placeId?: string }) {
  const [place, set] = useState<Place | null>(null);
  useEffect(() => {
    if (!fp) return;
    let active = true;
    requestRegion<Place | null>({
      action: 'resolve',
      latitude: fp.latitude,
      longitude: fp.longitude,
      id: fp.placeId,
    }).then(
      (p) => {
        if (active) set(p);
      },
      () => {},
    );
    return () => {
      active = false;
    };
  }, [fp?.latitude, fp?.longitude, fp?.placeId]);
  return place;
}
