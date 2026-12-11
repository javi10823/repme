export const LOCALES = ['es', 'en'] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = 'es';
export const LANG_COOKIE = 'repme_lang';
export const LOCALE_NAME: Record<Locale, string> = { es: 'Español', en: 'English' };
export const isLocale = (v: unknown): v is Locale => typeof v === 'string' && (LOCALES as readonly string[]).includes(v);

/** Browser language: first supported language of Accept-Language by quality (es-AR → es, en-US → en); null if none is supported. */
export function fromAcceptLanguage(h: string | null | undefined): Locale | null {
  const items = (h ?? '').split(',').map((part, i) => {
    const [tag, ...ps] = part.trim().split(';');
    const q = Number(ps.map(x => x.trim()).find(x => x.startsWith('q='))?.slice(2) ?? 1);
    return { lang: tag.trim().toLowerCase().split('-')[0], q: Number.isFinite(q) ? q : 0, i };
  }).filter(x => x.lang && x.q > 0).sort((a, b) => b.q - a.q || a.i - b.i);
  return items.map(x => x.lang).find(isLocale) ?? null;
}
/** The visitor's own choice (cookie) wins; otherwise the browser language; otherwise Spanish. */
export function pickLocale(cookie: string | null | undefined, acceptLanguage: string | null | undefined): Locale {
  return isLocale(cookie) ? cookie : fromAcceptLanguage(acceptLanguage) ?? DEFAULT_LOCALE;
}
