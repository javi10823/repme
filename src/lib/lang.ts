import 'server-only';
import { DEFAULT_LOCALE, LANG_COOKIE, isLocale, type Locale } from '@/i18n/core';

/** Language chosen in the UI switcher (cookie), default Spanish. Drives the language of generated text. */
export function langFromReq(req: Request): Locale {
  const m = (req.headers.get('cookie') ?? '').match(new RegExp(`(?:^|;\\s*)${LANG_COOKIE}=([^;]+)`));
  return isLocale(m?.[1]) ? (m![1] as Locale) : DEFAULT_LOCALE;
}
export const LANG_NAME: Record<Locale, string> = { es: 'español neutro (latinoamericano, sin voseo ni regionalismos)', en: 'inglés estadounidense natural' };
export const LANG_NAME_EN: Record<Locale, string> = { es: 'neutral Latin American Spanish', en: 'American English' };
