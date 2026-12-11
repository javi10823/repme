/**
 * Deterministic contact extractor for one downloaded HTML page (docs/PLAN-SCRAPING-CONTACTO.md §2). Pure: no I/O, no JS execution,
 * no dependencies (a tolerant regex tokenizer is enough for <a>, <form>, attributes and JSON-LD; broken HTML never throws).
 *
 * What it reads: mailto: links, JSON-LD (email, telephone, sameAs, contactPoint, also inside @graph), Cloudflare email protection
 * (data-cfemail and /cdn-cgi/l/email-protection#hex, an exact XOR the site's own CDN applies), HTML entities and %40, tel:, wa.me and
 * api.whatsapp.com links, links to LinkedIn/GitHub/X/Instagram profiles and scheduling pages, contact forms on contact pages, and emails
 * in visible text. "[at]"/"(arroba)" is accepted ONLY in the strict form "user [at] domain [dot] tld" and only on the person's own
 * site (`ownSite`), with medium confidence. Images, OCR and pattern-guessing are never used. Placeholders (example.com, tu@…, Sentry,
 * Wix…) are dropped.
 */
import { intlDigits, isCalendarLink, isEmail, isPlaceholderEmail, siteKey, socialProfileKind, type Confidence, type ObservedPoint } from './contact-points';

const FREE_MAIL = /^(gmail\.com|googlemail\.com|outlook\.com|outlook\.[a-z.]+|hotmail\.com|hotmail\.[a-z.]+|live\.com|live\.[a-z.]+|yahoo\.com|yahoo\.[a-z.]+|icloud\.com|me\.com|proton\.me|protonmail\.com|gmx\.[a-z.]+|aol\.com|zoho\.com|fastmail\.com|hey\.com)$/i;
const MAX_POINTS_PER_PAGE = 40;
const MAX_JSONLD_NODES = 2000;

// ---------------------------------------------------------------- HTML helpers

const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', commat: '@', period: '.', lowbar: '_', hyphen: '-', dash: '-', plus: '+' };
/** Decodes HTML entities (&#64; &#x40; &commat; &amp; …). Unknown named entities are kept as they are. */
export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]{2,8});?/gi, (m, e: string) => {
    if (e[0] === '#') {
      const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : m;
    }
    return NAMED[e.toLowerCase()] ?? m;
  });
}
const safeDecodeUri = (s: string) => { try { return decodeURIComponent(s); } catch { return s.replace(/%40/gi, '@'); } };

/** Attributes of a start tag as a lower-cased map (values entity-decoded). */
function attrs(tag: string): Record<string, string> {
  const out: Record<string, string> = {};
  const body = tag.replace(/^<\s*[a-z0-9-]+/i, '').replace(/\/?>$/, '');
  for (const m of body.matchAll(/([^\s=/>"']+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>"']+)))?/g)) {
    const k = m[1].toLowerCase();
    if (!(k in out)) out[k] = decodeEntities(m[2] ?? m[3] ?? m[4] ?? '');
  }
  return out;
}
const stripTags = (s: string) => decodeEntities(s.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();

/** Cloudflare email protection: first byte is the XOR key for the rest (hex). Returns the UTF-8 string or null. */
export function decodeCfEmail(hex: string): string | null {
  const h = hex.trim();
  if (!/^[0-9a-f]+$/i.test(h) || h.length < 4 || h.length % 2 || h.length > 512) return null;
  const key = parseInt(h.slice(0, 2), 16);
  const bytes: number[] = [];
  for (let i = 2; i < h.length; i += 2) bytes.push(parseInt(h.slice(i, i + 2), 16) ^ key);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(bytes)); } catch { return null; }
}

// ---------------------------------------------------------------- extraction

export type ExtractOpts = {
  /** The page belongs to the person's own site (decided by the reader): enables "[at]" patterns and high confidence for free mail. */
  ownSite?: boolean;
};

const TEXT_EMAIL = /[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)*\.[A-Za-z]{2,24}\b/g;
const SEP_AT = String.raw`\s*(?:\[\s*(?:at|arroba)\s*\]|\(\s*(?:at|arroba)\s*\)|\{\s*(?:at|arroba)\s*\})\s*`;
const SEP_DOT = String.raw`\s*(?:\[\s*(?:dot|punto)\s*\]|\(\s*(?:dot|punto)\s*\)|\{\s*(?:dot|punto)\s*\})\s*`;
const AT_PATTERN = new RegExp(String.raw`([A-Za-z0-9._%+-]{1,64})${SEP_AT}([A-Za-z0-9-]{1,63}(?:(?:${SEP_DOT}|\.)[A-Za-z0-9-]{1,63})*${SEP_DOT}[A-Za-z]{2,24})\b`, 'gi');
const CONTACT_PATH = /contact|contacto|kontakt|contato/i;

/** Extracts every contact point published in one HTML page. `pageUrl` is the final URL of the page (after redirects). Never throws. */
export function extractContacts(html: string, pageUrl: string, opts: ExtractOpts = {}): ObservedPoint[] {
  try { return extract(html, pageUrl, opts); } catch { return []; }
}

function extract(rawHtml: string, pageUrl: string, opts: ExtractOpts): ObservedPoint[] {
  const page = new URL(pageUrl); page.hash = '';
  const source_url = page.toString();
  const own = !!opts.ownSite;
  const pageSite = siteKey(page.hostname);
  const out: ObservedPoint[] = []; const seen = new Set<string>();
  const add = (p: Omit<ObservedPoint, 'source_url' | 'own'>) => {
    const k = `${p.kind}:${p.kind === 'email' ? p.value.toLowerCase() : p.kind === 'whatsapp' || p.kind === 'phone' ? p.value.replace(/\D/g, '') : (p.url ?? p.value).replace(/\/+$/, '').toLowerCase()}`;
    if (seen.has(k) || out.length >= MAX_POINTS_PER_PAGE) return;
    seen.add(k); out.push({ ...p, source_url, own });
  };
  const emailConf = (email: string, via: ObservedPoint['via']): Confidence => {
    if (via === 'at_pattern') return 'medium';
    const domain = email.split('@')[1] ?? '';
    return siteKey(domain) === pageSite || (own && FREE_MAIL.test(domain)) ? 'high' : 'medium';
  };
  const addEmail = (raw: string | null | undefined, via: ObservedPoint['via']) => {
    if (!raw) return;
    const e = safeDecodeUri(decodeEntities(String(raw))).trim().replace(/^mailto:/i, '').split('?')[0].trim().toLowerCase();
    if (!isEmail(e) || isPlaceholderEmail(e)) return;
    add({ kind: 'email', value: e, url: null, label: e, via, confidence: emailConf(e, via) });
  };
  const addPhone = (raw: string, kind: 'whatsapp' | 'phone', via: ObservedPoint['via']) => {
    const d = intlDigits(raw); if (!d) return; // national numbers without country code are refused (never "fixed")
    add({ kind, value: `+${d}`, url: kind === 'whatsapp' ? `https://wa.me/${d}` : null, label: `+${d}`, via, confidence: own ? 'high' : 'medium' });
  };
  const addLink = (href: string, via: ObservedPoint['via']) => {
    let u: URL; try { u = new URL(href, page); } catch { return; }
    if (u.protocol === 'http:' && /^(www\.)?(linkedin|github|x|twitter|instagram|calendly)\.com$|^([a-z]+\.)?linkedin\.com$/i.test(u.hostname)) u.protocol = 'https:';
    if (u.protocol !== 'https:') return;
    u.hash = '';
    const s = u.toString();
    if (/(^|\.)wa\.me$/i.test(u.hostname) || /(^|\.)whatsapp\.com$/i.test(u.hostname)) { addPhone(s, 'whatsapp', via); return; }
    const social = socialProfileKind(s);
    if (social) { add({ kind: social, value: s, url: s, label: s.replace(/^https:\/\/(www\.)?/, ''), via, confidence: own ? 'high' : 'medium' }); return; }
    if (isCalendarLink(s)) add({ kind: 'calendar', value: s, url: s, label: s.replace(/^https:\/\/(www\.)?/, ''), via, confidence: own ? 'high' : 'medium' });
  };

  // Comments never count as published.
  const html = rawHtml.replace(/<!--[\s\S]*?-->/g, ' ');

  // 1) JSON-LD (before stripping scripts).
  for (const m of html.matchAll(/<script\b[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script\s*>/gi)) {
    let data: unknown; try { data = JSON.parse(m[1].trim()); } catch { continue; }
    let nodes = 0;
    const walk = (v: unknown, depth: number) => {
      if (depth > 8 || ++nodes > MAX_JSONLD_NODES || v === null || typeof v !== 'object') return;
      if (Array.isArray(v)) { v.forEach(x => walk(x, depth + 1)); return; }
      const o = v as Record<string, unknown>;
      const list = (x: unknown): unknown[] => (Array.isArray(x) ? x : x === undefined || x === null ? [] : [x]);
      for (const e of list(o.email)) if (typeof e === 'string') addEmail(e, 'jsonld');
      for (const t of list(o.telephone)) if (typeof t === 'string') addPhone(t, 'phone', 'jsonld');
      for (const s of list(o.sameAs)) if (typeof s === 'string') addLink(s, 'jsonld');
      for (const k of Object.keys(o)) if (k !== 'email' && k !== 'telephone' && k !== 'sameAs') walk(o[k], depth + 1); // contactPoint, @graph, author…
    };
    walk(data, 0);
  }

  // Scripts/styles/templates are not visible content.
  const visible = html.replace(/<(script|style|template|svg)\b[\s\S]*?<\/\1\s*>/gi, ' ');

  // 2) Cloudflare data-cfemail on any element.
  for (const m of visible.matchAll(/data-cfemail\s*=\s*["']?([0-9a-f]+)/gi)) addEmail(decodeCfEmail(m[1]), 'cfemail');

  // 3) Links.
  for (const m of visible.matchAll(/<a\b[^>]*>/gi)) {
    const href = (attrs(m[0]).href ?? '').trim();
    if (!href) continue;
    const cf = href.match(/\/cdn-cgi\/l\/email-protection#([0-9a-f]+)/i);
    if (cf) { addEmail(decodeCfEmail(cf[1]), 'cfemail'); continue; }
    if (/^mailto:/i.test(href)) { for (const e of safeDecodeUri(href.slice(7)).split('?')[0].split(',')) addEmail(e, 'mailto'); continue; }
    if (/^tel:/i.test(href)) { addPhone(safeDecodeUri(href), 'phone', 'link'); continue; }
    if (/^whatsapp:\/\/send/i.test(href)) { const ph = href.match(/phone=\+?(\d+)/i); if (ph) addPhone(`+${ph[1]}`, 'whatsapp', 'link'); continue; }
    if (/^(javascript|data|blob|file|ftp):/i.test(href)) continue;
    addLink(href, 'link');
  }

  // 4) Contact form on a contact page: a <form> with an email field.
  if (CONTACT_PATH.test(page.pathname + page.hash)) {
    for (const f of visible.matchAll(/<form\b[^>]*>([\s\S]*?)(?:<\/form\s*>|$)/gi)) {
      if (/<input\b[^>]*(type\s*=\s*["']?email|name\s*=\s*["']?[^"'>]*e-?mail)/i.test(f[1]) && /<(textarea|input)\b/i.test(f[1])) {
        add({ kind: 'contact_form', value: source_url, url: source_url, label: `${page.hostname.replace(/^www\./, '')}${page.pathname === '/' ? '' : page.pathname.replace(/\/$/, '')}`, via: 'form', confidence: own ? 'high' : 'medium' });
        break;
      }
    }
  }

  // 5) Visible text (entities decoded, tags removed). "[email protected]" (Cloudflare's placeholder) never matches.
  const text = stripTags(visible).replace(/%40/gi, '@');
  for (const m of text.matchAll(TEXT_EMAIL)) addEmail(m[0], 'text');
  if (own) {
    for (const m of text.matchAll(AT_PATTERN)) {
      const domain = m[2].replace(new RegExp(SEP_DOT, 'gi'), '.').replace(/\s+/g, '');
      addEmail(`${m[1]}@${domain}`, 'at_pattern');
    }
  }
  return out;
}

/** Same-site links that look like a contact/about/team page (for the reader's second pass), best first, without fragments. */
export function contactLinks(html: string, pageUrl: string, max = 3): string[] {
  try {
    const page = new URL(pageUrl); const site = siteKey(page.hostname);
    const scored: { url: string; s: number }[] = []; const seen = new Set<string>([page.toString().replace(/#.*$/, '')]);
    for (const m of html.replace(/<!--[\s\S]*?-->/g, ' ').matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a\s*>/gi)) {
      const href = (attrs(`<a ${m[1]}>`).href ?? '').trim();
      if (!href || /^(mailto|tel|javascript|data):/i.test(href)) continue;
      let u: URL; try { u = new URL(href, page); } catch { continue; }
      if (u.protocol !== 'https:' || siteKey(u.hostname) !== site) continue;
      u.hash = '';
      const url = u.toString();
      if (seen.has(url) || /\.(pdf|jpe?g|png|gif|svg|webp|zip|docx?|xlsx?|pptx?|mp4|mp3)$/i.test(u.pathname)) continue;
      const label = `${u.pathname} ${stripTags(m[2])}`;
      const s = /contact|contacto|kontakt|contato|escrib/i.test(label) ? 0 : /about|acerca|sobre|nosotros|equipo|team|staff|people|personas/i.test(label) ? 1 : -1;
      if (s < 0) continue;
      seen.add(url); scored.push({ url, s });
    }
    return scored.sort((a, b) => a.s - b.s).slice(0, max).map(x => x.url);
  } catch { return []; }
}
