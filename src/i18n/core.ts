export const LOCALES = ['es', 'en'] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = 'es';
export const LANG_COOKIE = 'repme_lang';
export const LOCALE_NAME: Record<Locale, string> = { es: 'Español', en: 'English' };
export const isLocale = (v: unknown): v is Locale => typeof v === 'string' && (LOCALES as readonly string[]).includes(v);
