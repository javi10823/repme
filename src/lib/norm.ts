/**
 * Person-name key used to dedupe people across searches and URLs ("one row per person").
 * NFD + strip Latin diacritics (U+0300–U+036F) + lowercase + drop everything that is not a letter, number, combining mark or space + trim.
 * Uses Unicode classes (\p{L}\p{N}\p{M}) instead of the old [^a-z ]: that version erased non-Latin names entirely
 * ("Дмитрий Петров", "王伟" -> ""), so every such person collapsed into the same empty key. Pure: safe on client and server.
 */
export function normName(n: unknown): string {
  return String(n ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\p{M} ]/gu, '')
    .trim();
}
