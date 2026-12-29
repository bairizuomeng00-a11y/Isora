import type { Environment } from '../types';

export const physicalName = (name: unknown): name is string =>
  typeof name === 'string' && /^en(?:0|[1-9]\d{0,3})$/.test(name);

// Existing subscriptions without a stored preference mean "follow system".
// Only the first subscription assignment gets the new default. An empty
// string supplied in the editor is an explicit user choice.
export function initialNodeRoute(env?: Pick<Environment, 'proxyMode' | 'proxyNodeId' | 'proxyInterface'>) {
  return env?.proxyMode === 'mihomo' && env.proxyNodeId ? env.proxyInterface || '' : 'auto';
}
