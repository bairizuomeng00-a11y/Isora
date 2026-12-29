import { RegionIndex } from '../shared/region-index';
import type { RegionRequest } from '../shared/regions';
import packed from '../data/cities.json.gz';

// The bundled atlas is only inflated in this worker. It needs no file reads,
// network access, permissions or browser profile data.
const ready = (async () => {
  const data = new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip'));
  const index = new RegionIndex(await new Response(data).json());
  return index;
})();
self.onmessage = async (event: MessageEvent<{ key: number; request: RegionRequest }>) => {
  const { key, request } = event.data;
  try {
    const result = (await ready).request(request);
    self.postMessage({ key, result });
  } catch {
    self.postMessage({ key, failure: true });
  }
};
