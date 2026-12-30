import type { WebLocales } from '../shared/web-locale';

// Chromium has one native locale per renderer. When the user chooses different
// date and number locales only supply the missing default. Never change a site's
// explicit locale, options, custom calendar or time zone. No state is shared
// between realms. This function is serialized, so keep it self-contained.
function installFormatDefaults(dateLocale: string, numberLocale: string) {
  const useDefault = (args: any[], locale: string) => {
    if (args[0] === undefined || (Array.isArray(args[0]) && args[0].length === 0)) {
      args[0] = locale;
    }
    return args;
  };
  function setDefault(obj: object, key: string, locale: string, ctor = false) {
    const def = Object.getOwnPropertyDescriptor(obj, key);
    if (!def?.configurable || typeof def.value !== 'function') return;
    const handler: ProxyHandler<any> = {
      apply(fn, receiver, args) {
        return Reflect.apply(fn, receiver, useDefault(args, locale));
      },
    };
    if (ctor)
      handler.construct = (fn, args, derived) =>
        Reflect.construct(fn, useDefault(args, locale), derived);
    const wrapper = new Proxy(def.value, handler);
    Object.defineProperty(obj, key, { ...def, value: wrapper });
    if (ctor && def.value.prototype.constructor === def.value) {
      Object.defineProperty(def.value.prototype, 'constructor', { value: wrapper });
    }
  }
  if (Intl.DateTimeFormat().resolvedOptions().locale !== dateLocale) {
    setDefault(Intl, 'DateTimeFormat', dateLocale, true);
    for (const key of ['toLocaleString', 'toLocaleDateString', 'toLocaleTimeString'])
      setDefault(Date.prototype, key, dateLocale);
    const temporal = (globalThis as any).Temporal;
    for (const key of [
      'Instant',
      'ZonedDateTime',
      'PlainDate',
      'PlainDateTime',
      'PlainTime',
      'PlainYearMonth',
      'PlainMonthDay',
    ])
      if (temporal?.[key]?.prototype) setDefault(temporal[key].prototype, 'toLocaleString', dateLocale);
  }
  if (Intl.NumberFormat().resolvedOptions().locale !== numberLocale) {
    setDefault(Intl, 'NumberFormat', numberLocale, true);
    setDefault(Number.prototype, 'toLocaleString', numberLocale);
    setDefault(BigInt.prototype, 'toLocaleString', numberLocale);
  }
}

export function formatDefaultsScript(prefs: WebLocales) {
  // Only sanitized language codes can be passed here. JSON encoding also
  // ensures this never interprets user input as script.
  const args = [prefs.dateLocale, prefs.numberLocale].map((v) => JSON.stringify(v)).join(',');
  return '(' + installFormatDefaults.toString() + ')(' + args + ');';
}
