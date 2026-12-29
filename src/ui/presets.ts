import { tr } from '../shared/i18n';
export const LANGUAGE_OPTIONS: Array<{ value: string; label: string }> = [
  {
    value: '',
    get label() {
      return tr('随机');
    },
  },
  {
    value: 'zh-CN',
    get label() {
      return tr('简体中文 (zh-CN)');
    },
  },
  {
    value: 'zh-TW',
    get label() {
      return tr('繁體中文 (zh-TW)');
    },
  },
  { value: 'en-US', label: 'English US (en-US)' },
  { value: 'en-GB', label: 'English UK (en-GB)' },
  {
    value: 'ja',
    get label() {
      return tr('日本語 (ja)');
    },
  },
  { value: 'ko', label: '한국어 (ko)' },
  { value: 'fr-FR', label: 'Français (fr-FR)' },
  { value: 'de-DE', label: 'Deutsch (de-DE)' },
  { value: 'es-ES', label: 'Español (es-ES)' },
  { value: 'pt-BR', label: 'Português BR (pt-BR)' },
  { value: 'ru', label: 'Русский (ru)' },
  { value: 'ar', label: 'العربية (ar)' },
];

export const UA_OPTIONS: Array<{ value: string; label: string }> = [
  {
    value: '',
    get label() {
      return tr('随机');
    },
  },
  {
    value:
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/132.0.0.0 Safari/537.36',
    label: 'Chrome 132 / Windows 10',
  },
  {
    value:
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    label: 'Chrome 131 / Windows 10',
  },
  {
    value:
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/132.0.0.0 Safari/537.36',
    label: 'Chrome 132 / macOS',
  },
  {
    value:
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_7_2) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    label: 'Chrome 131 / macOS 14',
  },
  {
    value:
      'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/132.0.0.0 Safari/537.36',
    label: 'Chrome 132 / Linux',
  },
  {
    value:
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/132.0.0.0 Safari/537.36 Edg/132.0.0.0',
    label: 'Edge 132 / Windows 10',
  },
  {
    value: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0',
    label: 'Firefox 133 / Windows 10',
  },
  {
    value: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14.7; rv:133.0) Gecko/20100101 Firefox/133.0',
    label: 'Firefox 133 / macOS',
  },
];

export const SCREEN_OPTIONS: Array<{ value: string; label: string }> = [
  {
    value: '',
    get label() {
      return tr('随机');
    },
  },
  // 桌面
  { value: '1920x1080', label: '1920×1080 (Full HD)' },
  { value: '2560x1440', label: '2560×1440 (2K)' },
  { value: '3840x2160', label: '3840×2160 (4K)' },
  { value: '1440x900', label: '1440×900' },
  { value: '1680x1050', label: '1680×1050' },
  { value: '1600x900', label: '1600×900' },
  { value: '1366x768', label: '1366×768 (HD)' },
  { value: '1280x800', label: '1280×800' },
  { value: '1280x1024', label: '1280×1024' },
  // 移动端
  { value: '393x852', label: '393×852 (iPhone 15/16/17)' },
  { value: '390x844', label: '390×844 (iPhone 14)' },
  { value: '384x824', label: '384×824 (Samsung Galaxy S25)' },
  { value: '412x915', label: '412×915 (Google Pixel 9)' },
  {
    value: '360x800',
    get label() {
      return tr('360×800 (Android 通用)');
    },
  },
];

export const HARDWARE_OPTIONS: Array<{ value: string; label: string }> = [
  {
    value: '',
    get label() {
      return tr('随机');
    },
  },
  {
    value: '2',
    get label() {
      return tr('2 核');
    },
  },
  {
    value: '4',
    get label() {
      return tr('4 核');
    },
  },
  {
    value: '6',
    get label() {
      return tr('6 核');
    },
  },
  {
    value: '8',
    get label() {
      return tr('8 核');
    },
  },
  {
    value: '12',
    get label() {
      return tr('12 核');
    },
  },
  {
    value: '16',
    get label() {
      return tr('16 核');
    },
  },
];

export const MEMORY_OPTIONS: Array<{ value: string; label: string }> = [
  {
    value: '',
    get label() {
      return tr('随机');
    },
  },
  { value: '2', label: '2 GB' },
  { value: '4', label: '4 GB' },
  { value: '8', label: '8 GB' },
  { value: '16', label: '16 GB' },
  { value: '32', label: '32 GB' },
];

export const REFRESH_RATE_OPTIONS: Array<{ value: string; label: string }> = [
  {
    value: '',
    get label() {
      return tr('随机');
    },
  },
  { value: '60', label: '60 Hz' },
  { value: '90', label: '90 Hz' },
  { value: '120', label: '120 Hz' },
  { value: '144', label: '144 Hz' },
  { value: '165', label: '165 Hz' },
  { value: '240', label: '240 Hz' },
];

export const PLATFORM_OPTIONS: Array<{ value: string; label: string }> = [
  {
    value: '',
    get label() {
      return tr('随机');
    },
  },
  { value: 'Win32', label: 'Win32 (Windows)' },
  { value: 'MacIntel', label: 'MacIntel (macOS)' },
  { value: 'Linux x86_64', label: 'Linux x86_64' },
  { value: 'iPhone', label: 'iPhone (iOS)' },
  { value: 'Linux armv8l', label: 'Linux armv8l (Android)' },
];

export const ARCH_OPTIONS: Array<{ value: string; label: string }> = [
  {
    value: '',
    get label() {
      return tr('随机');
    },
  },
  {
    value: 'x86',
    get label() {
      return tr('x86 (Intel/AMD 64位)');
    },
  },
  {
    value: 'arm',
    get label() {
      return tr('arm (Apple/移动端)');
    },
  },
];

export const TOUCH_OPTIONS: Array<{ value: string; label: string }> = [
  {
    value: '',
    get label() {
      return tr('随机');
    },
  },
  {
    value: '0',
    get label() {
      return tr('0 (无触屏)');
    },
  },
  {
    value: '5',
    get label() {
      return tr('5 (标准触屏)');
    },
  },
  {
    value: '10',
    get label() {
      return tr('10 (多点触控)');
    },
  },
];

export const DPR_OPTIONS: Array<{ value: string; label: string }> = [
  {
    value: '',
    get label() {
      return tr('随机');
    },
  },
  {
    value: '1',
    get label() {
      return tr('1× (标准)');
    },
  },
  { value: '1.25', label: '1.25×' },
  { value: '1.5', label: '1.5×' },
  { value: '2', label: '2× (Retina)' },
  {
    value: '3',
    get label() {
      return tr('3× (旗舰手机)');
    },
  },
];

export const NETWORK_OPTIONS: Array<{ value: string; label: string }> = [
  {
    value: '',
    get label() {
      return tr('随机');
    },
  },
  { value: '4g', label: '4G' },
  { value: '3g', label: '3G' },
  { value: '2g', label: '2G' },
  { value: 'slow-2g', label: 'Slow 2G' },
];

export const CHARGING_OPTIONS: Array<{ value: string; label: string }> = [
  {
    value: '',
    get label() {
      return tr('随机');
    },
  },
  {
    value: 'true',
    get label() {
      return tr('⚡ 充电中');
    },
  },
  {
    value: 'false',
    get label() {
      return tr('🔋 使用电池');
    },
  },
];

export const BATTERY_OPTIONS: Array<{ value: string; label: string }> = [
  {
    value: '',
    get label() {
      return tr('随机');
    },
  },
  { value: '0.2', label: '20%' },
  { value: '0.4', label: '40%' },
  { value: '0.6', label: '60%' },
  { value: '0.8', label: '80%' },
  { value: '1', label: '100%' },
];

interface QuickPreset {
  label: string;
  ua?: string;
  screen?: string;
  hw?: string;
  mem?: string;
  rate?: string;
  platform?: string;
  arch?: string;
  touch?: string;
  dpr?: string;
  net?: string;
  charging?: string;
  battery?: string;
  gpu?: string;
}

export const DEVICE_PRESETS: Array<{ value: string; label: string } & QuickPreset> = [
  {
    value: '',
    get label() {
      return tr('选择设备模板');
    },
  },
  {
    value: 'win_fhd',
    label: '🖥️ Windows PC (1080p)',
    ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/132.0.0.0 Safari/537.36',
    screen: '1920x1080',
    hw: '8',
    mem: '8',
    rate: '60',
    platform: 'Win32',
    arch: 'x86',
    touch: '0',
    dpr: '1',
    net: '4g',
    charging: 'true',
    battery: '0.8',
    gpu: 'nvidia_gtx1060',
  },
  {
    value: 'win_2k',
    label: '🖥️ Windows PC (2K)',
    ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/132.0.0.0 Safari/537.36',
    screen: '2560x1440',
    hw: '8',
    mem: '16',
    rate: '144',
    platform: 'Win32',
    arch: 'x86',
    touch: '0',
    dpr: '1.25',
    net: '4g',
    charging: 'true',
    battery: '0.8',
    gpu: 'nvidia_rtx3080',
  },
  {
    value: 'mac',
    label: '🍎 MacBook Pro (2K)',
    ua: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/132.0.0.0 Safari/537.36',
    screen: '2560x1440',
    hw: '12',
    mem: '16',
    rate: '120',
    platform: 'MacIntel',
    arch: 'arm',
    touch: '0',
    dpr: '2',
    net: '4g',
    charging: 'true',
    battery: '0.8',
    gpu: 'apple_m3',
  },
  {
    value: 'linux',
    label: '🐧 Linux Desktop (1080p)',
    ua: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/132.0.0.0 Safari/537.36',
    screen: '1920x1080',
    hw: '8',
    mem: '8',
    rate: '60',
    platform: 'Linux x86_64',
    arch: 'x86',
    touch: '0',
    dpr: '1',
    net: '4g',
    charging: 'true',
    battery: '0.8',
    gpu: 'nvidia_rtx3060',
  },
  {
    value: 'iphone17',
    label: '📱 iPhone 17 (Safari)',
    ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.4 Mobile/15E148 Safari/604.1',
    screen: '393x852',
    hw: '6',
    mem: '8',
    rate: '120',
    platform: 'iPhone',
    arch: 'arm',
    touch: '5',
    dpr: '3',
    net: '4g',
    charging: 'false',
    battery: '0.6',
    gpu: 'apple_m3',
  },
  {
    value: 'iphone16',
    label: '📱 iPhone 16 (Safari)',
    ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1',
    screen: '393x852',
    hw: '6',
    mem: '8',
    rate: '120',
    platform: 'iPhone',
    arch: 'arm',
    touch: '5',
    dpr: '3',
    net: '4g',
    charging: 'false',
    battery: '0.6',
    gpu: 'apple_m3',
  },
  {
    value: 'android_s25',
    label: '📱 Samsung Galaxy S25 (Chrome)',
    ua: 'Mozilla/5.0 (Linux; Android 15; SM-S931B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/132.0.6834.163 Mobile Safari/537.36',
    screen: '384x824',
    hw: '8',
    mem: '8',
    rate: '120',
    platform: 'Linux armv8l',
    arch: 'arm',
    touch: '5',
    dpr: '3',
    net: '4g',
    charging: 'false',
    battery: '0.6',
    gpu: 'adreno_650',
  },
  {
    value: 'android_pixel',
    label: '📱 Google Pixel 9 (Chrome)',
    ua: 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/132.0.6834.163 Mobile Safari/537.36',
    screen: '412x915',
    hw: '8',
    mem: '8',
    rate: '120',
    platform: 'Linux armv8l',
    arch: 'arm',
    touch: '5',
    dpr: '3',
    net: '4g',
    charging: 'false',
    battery: '0.6',
    gpu: 'adreno_650',
  },
];
