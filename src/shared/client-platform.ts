// Only reconcile built-in profiles. A custom UA belongs to its author.
const agents = new Map<string, readonly string[]>([
  [
    'Win32',
    [
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/132.0.0.0 Safari/537.36',
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0',
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/132.0.0.0 Safari/537.36 Edg/132.0.0.0',
    ],
  ],
  [
    'MacIntel',
    [
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/132.0.0.0 Safari/537.36',
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_7_2) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 14.7; rv:133.0) Gecko/20100101 Firefox/133.0',
    ],
  ],
  [
    'Linux x86_64',
    [
      'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/132.0.0.0 Safari/537.36',
    ],
  ],
  [
    'iPhone',
    [
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.4 Mobile/15E148 Safari/604.1',
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1',
    ],
  ],
  [
    'Linux armv8l',
    [
      'Mozilla/5.0 (Linux; Android 15; SM-S931B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/132.0.6834.163 Mobile Safari/537.36',
      'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/132.0.6834.163 Mobile Safari/537.36',
    ],
  ],
]);
const known = new Map<string, string>();
for (const [platform, values] of agents) for (const value of values) known.set(value, platform);

export function presetPlatform(ua?: string): string | undefined {
  if (!ua || typeof ua !== 'string') return;
  const exact = known.get(ua);
  if (exact) return exact;
  // Device presets use the local engine major. Match their complete templates only.
  const version = ua.match(/\bChrome\/(\d{2,3})\.0\.0\.0 /);
  if (!version) return;
  const normalized = ua.replace(version[0], 'Chrome/132.0.0.0 ');
  return (
    known.get(normalized) ??
    known.get(normalized.replace('Chrome/132.0.0.0 Mobile ', 'Chrome/132.0.6834.163 Mobile '))
  );
}

export function platformAgents(platform?: string): readonly string[] {
  const choices = agents.get(platform || '');
  return choices || (platform ? [] : [...agents.values()].slice(0, 3).flat());
}

export function alignedAgent(ua: string, platform?: string) {
  const current = presetPlatform(ua);
  if (!platform || current === platform || (ua && !current)) return ua;
  const options = platformAgents(platform);
  if (!options.length) return ua;
  const firefox = ua?.includes('Firefox/') && options.find((s) => s.includes('Firefox/'));
  if (firefox) return firefox;
  const chrome = ua?.match(/Chrome\/\d+\.0\.0\.0 /)?.[0];
  return chrome ? options[0].replace(/Chrome\/\d+(\.\d+){3} /, chrome) : options[0];
}

// Return a view. Opening a legacy container must never rewrite its files.
export function profileForLaunch<T extends { userAgent: string; fingerprint?: { platform?: string } }>(
  env: T,
): T {
  const userAgent = alignedAgent(env.userAgent, env.fingerprint?.platform);
  return userAgent === env.userAgent ? env : { ...env, userAgent };
}

export function systemName(platform?: string) {
  switch (platform) {
    case 'Win32':
      return 'Windows';
    case 'MacIntel':
      return 'macOS';
    case 'iPhone':
      return 'iOS';
    case 'Linux armv8l':
      return 'Android';
    default:
      return platform?.startsWith('Linux') ? 'Linux' : platform || '';
  }
}
