/**
 * HTML → plain text for persona sources, and the visible-technology fingerprint the plan assigns to code, not to the model
 * (docs/PLAN-LEADS-BUYER-PERSONA.md §3 step 1, §13.6). Pure, never throws, no dependencies.
 */
import { decodeEntities } from '../page-extract';

const DROP = /<(script|style|noscript|template|svg|nav|head|iframe|form)\b[\s\S]*?<\/\1\s*>/gi;
const BLOCK = /<\/?(p|div|section|article|header|footer|main|li|ul|ol|h[1-6]|br|tr|td|th|table|blockquote|aside)\b[^>]*>/gi;

/** Visible text of a page: drops script/style/nav/head/forms and comments, keeps paragraph breaks, decodes entities, truncates. */
export function htmlToText(html: string, maxChars = 12_000): string {
  try {
    const s = String(html ?? '')
      .replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(DROP, ' ')
      .replace(BLOCK, '\n')
      .replace(/<[^>]*>/g, ' ');
    const text = decodeEntities(s)
      .replace(/[ \t\f\v\r ]+/g, ' ')
      .split('\n').map(l => l.trim()).filter(Boolean).join('\n');
    return text.length > maxChars ? text.slice(0, maxChars) : text;
  } catch { return ''; }
}

/** Technology a visitor can see in the HTML (platforms, chat widgets, commerce). Detected by code; the model never claims it. */
const TECH: [string, RegExp][] = [
  ['WordPress', /wp-content\/|wp-includes\//i],
  ['WooCommerce', /woocommerce/i],
  ['Shopify', /cdn\.shopify\.com|myshopify\.com/i],
  ['Tiendanube', /tiendanube\.com|nuvemshop/i],
  ['VTEX', /vteximg\.com|vtexassets\.com|\.vtex\.com/i],
  ['Wix', /static\.wixstatic\.com|wix\.com/i],
  ['Squarespace', /squarespace\.com|sqspcdn/i],
  ['Webflow', /webflow\.(com|io)/i],
  ['Magento', /mage\/|magento/i],
  ['HubSpot', /js\.hs-scripts\.com|hubspot/i],
  ['Google Tag Manager', /googletagmanager\.com\/gtm/i],
  ['Google Analytics', /google-analytics\.com|gtag\(/i],
  ['Meta Pixel', /connect\.facebook\.net\/[^"']*fbevents/i],
  ['Intercom', /widget\.intercom\.io|intercomcdn/i],
  ['Zendesk', /zdassets\.com|zendesk/i],
  ['Tawk.to', /embed\.tawk\.to/i],
  ['Botón de WhatsApp', /wa\.me\/|api\.whatsapp\.com\/send/i],
  ['Mercado Pago', /mercadopago/i],
  ['Odoo', /\/web\/assets\/|odoo/i],
  ['Chat con IA', /chatbase\.co|botpress|voiceflow|landbot|chatgpt|openai/i],
];
export function techFingerprint(html: string): string[] {
  const h = String(html ?? '');
  return TECH.filter(([, re]) => re.test(h)).map(([name]) => name);
}
