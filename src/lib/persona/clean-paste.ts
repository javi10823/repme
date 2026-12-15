/**
 * Cleans text the owner pastes from a web page or a profile (docs/PLAN-LEADS-BUYER-PERSONA.md §3): a copied profile is mostly links,
 * buttons and counters, so without cleaning the 8.000-character cap was spent on noise and the useful part (role, experience) was cut.
 * Pure and deterministic: it keeps the words, drops the link targets, the bare URLs and the interface lines, and collapses repeats.
 */
const NOISE = /^(?:endorse|show translation|show all.*|add note|message|following|follow|connect|highlights|private note to self|keep track of how you met.*|now is a great time.*|introduce myself|… ?more|\.\.\. ?more|more|see more|contact info|posts|comments|images|activity|\d+|\+\d+|\d[\d,.]*\+?\s*(?:connections|followers|conexiones|seguidores)|.*\bmutual connections|\d+\s*(?:reactions?|comments?)\b.*|\d+\s*(?:mo|yr|yrs|w|d|h)|\d+(?:st|nd|rd|th)|·|\*|-|•|\d+\/\d+)$/i;

export function cleanPasted(raw: string): string {
  let t = String(raw ?? '').replace(/\r/g, '');
  t = t.replace(/\[([^\]]*)\]\((?:[^()\s]|\([^)]*\))*\)/g, '$1');      // [text](url) → text
  t = t.replace(/\bhttps?:\/\/\S+/g, '').replace(/\blnkd\.in\/\S+/g, '');   // bare URLs
  const seen = new Set<string>(); const out: string[] = [];
  for (const line of t.split('\n')) {
    const l = line.replace(/[ \t]+/g, ' ').trim();
    if (!l) { if (out.length && out[out.length - 1] !== '') out.push(''); continue; }
    if (NOISE.test(l) || /^[\W_]+$/u.test(l)) continue;
    if (l.length > 25) { if (seen.has(l)) continue; seen.add(l); }
    out.push(l);
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}
