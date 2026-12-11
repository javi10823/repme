import 'server-only';
import { LANG_COOKIE, pickLocale, type Locale } from '@/i18n/core';

/** Language chosen in the UI switcher (cookie), else the browser's language, else Spanish. Drives the language of generated text. */
export function langFromReq(req: Request): Locale {
  const m = (req.headers.get('cookie') ?? '').match(new RegExp(`(?:^|;\\s*)${LANG_COOKIE}=([^;]+)`));
  return pickLocale(m?.[1], req.headers.get('accept-language'));
}
export const LANG_NAME: Record<Locale, string> = { es: 'español neutro (latinoamericano, sin voseo ni regionalismos)', en: 'inglés estadounidense natural' };
export const LANG_NAME_EN: Record<Locale, string> = { es: 'neutral Latin American Spanish', en: 'American English' };
