import type { T } from '@/i18n';
import type { TKey } from '@/i18n/dict';

/** Text for an API error: translated by stable `code` when a key exists (errors.<CODE>), else the server message. */
export function errText(t: T, code: string | undefined, message: string): string {
  if (!code) return message;
  const out = t(`errors.${code}` as TKey);
  return out === `errors.${code}` ? message : out;
}
