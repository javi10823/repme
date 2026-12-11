import { DEFAULT_LOCALE, type Locale } from './core';
import { DICTS, type TKey } from './dict';

export type TParams = Record<string, string | number>;

export function translate(locale: Locale, key: string, params?: TParams): string {
  const d = DICTS[locale], fb = DICTS[DEFAULT_LOCALE];
  let k = key;
  if (typeof params?.count === 'number') {
    const cat = new Intl.PluralRules(locale).select(params.count) === 'one' ? 'one' : 'other';
    if (`${key}_${cat}` in d || `${key}_${cat}` in fb) k = `${key}_${cat}`;
  }
  let s = d[k] ?? fb[k];
  if (s === undefined) { if (process.env.NODE_ENV !== 'production') console.warn(`[i18n] missing key: ${key}`); return key; }
  if (params) for (const [p, v] of Object.entries(params)) s = s.split(`{${p}}`).join(String(v));
  return s;
}

export type T = (key: TKey, params?: TParams) => string;
