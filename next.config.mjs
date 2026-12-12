import path from 'node:path';

/*
 * Security headers for every route (pages and /api).
 *
 * CSP notes / exceptions:
 * - script-src 'unsafe-inline': Next 15 App Router injects inline bootstrap/flight scripts (self.__next_f.push) without a nonce,
 *   and the layout's THEME_SCRIPT runs inline before paint. A hash for THEME_SCRIPT is NOT added on purpose: when a hash or
 *   nonce is present browsers ignore 'unsafe-inline', which would block Next's own inline scripts and break hydration.
 *   Removing 'unsafe-inline' needs nonce-based CSP via middleware (and makes every page dynamic). Pending, see DEUDA-TECNICA.
 * - 'unsafe-eval' and ws: only in `next dev` (React Refresh / HMR websocket).
 * - Supabase: the browser client talks to NEXT_PUBLIC_SUPABASE_URL over https (REST, Auth) and wss (Realtime); avatars are
 *   signed Storage URLs on the same host. Both the exact project origin and *.supabase.co are allowed (custom domains too).
 * - Google sign-in (Supabase OAuth) and Gmail connect are top-level navigations (window.location): CSP does not restrict
 *   them, and form-action 'self' only matters for native form posts (all forms here submit via fetch).
 * - Vercel preview deployments inject the Vercel toolbar from vercel.live: allowed only when VERCEL_ENV=preview.
 * - HSTS only in production (VERCEL_ENV=production, or NODE_ENV=production outside Vercel), without includeSubDomains/preload:
 *   other subdomains of a custom domain may not be HTTPS-only. Add them once the domain is confirmed.
 *
 * Manual checks after deploying a change here (DevTools console must show no "Refused to ..." CSP errors):
 *   1. Email/password login, sign-up, forgot/reset password, and "Continue with Google" round trip.
 *   2. Upload / remove profile photo; the avatar renders in the header and in Mission.
 *   3. Theme: light/dark/system switch, and reload in dark mode shows no light flash (inline THEME_SCRIPT ran).
 *   4. Start a search: polling updates the stages and results render; connect Gmail from Settings.
 *   5. Contact panel: mailto / WhatsApp / LinkedIn links open; copy to clipboard works.
 *   6. The app cannot be framed (frame-ancestors 'none' / X-Frame-Options DENY).
 */
// Development mode without OpenAI (src/lib/dev-fixtures.ts): it does not exist in production. Refuse to build or start with it set.
{
  const v = (process.env.REPME_DEV_FIXTURES ?? '').trim();
  if (v && v !== '0' && (process.env.NODE_ENV === 'production' || process.env.VERCEL_ENV === 'production')) {
    throw new Error('REPME_DEV_FIXTURES is a development-only mode (recorded AI responses, no OpenAI) and is refused in production. Remove the variable from this environment.');
  }
}
const isDev = process.env.NODE_ENV !== 'production';
const isProd = process.env.VERCEL_ENV ? process.env.VERCEL_ENV === 'production' : process.env.NODE_ENV === 'production';
const isPreview = process.env.VERCEL_ENV === 'preview';

const supabaseOrigin = (() => { try { return new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? '').origin; } catch { return null; } })();
const supabase = [...new Set([supabaseOrigin, 'https://*.supabase.co'].filter(Boolean))];
const supabaseWs = supabase.map(o => o.replace(/^https:/, 'wss:').replace(/^http:/, 'ws:'));
const vercelLive = isPreview ? ['https://vercel.live'] : [];

const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ''} ${vercelLive.join(' ')}`,
  `style-src 'self' 'unsafe-inline' ${vercelLive.join(' ')}`,
  // img-src allows any https: origin ONLY for images: a person's photo is a link to their own website (arbitrary domains), loaded
  // directly by the browser with referrerPolicy="no-referrer" (RepMe never downloads or copies it; see page-extract.ts safePhotoUrl).
  // Images cannot run script. script-src, connect-src, frame-src and the rest are NOT widened.
  `img-src 'self' data: blob: https: ${[...supabase, ...vercelLive, ...(isPreview ? ['https://vercel.com'] : [])].join(' ')}`,
  `font-src 'self' data: ${isPreview ? 'https://vercel.live https://assets.vercel.com' : ''}`,
  `connect-src 'self' ${[...supabase, ...supabaseWs, ...(isDev ? ['ws:', 'http://localhost:*', 'http://127.0.0.1:*'] : []), ...vercelLive, ...(isPreview ? ['wss://ws-us3.pusher.com'] : [])].join(' ')}`,
  `frame-src ${isPreview ? 'https://vercel.live' : "'none'"}`,
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
  "manifest-src 'self'",
  "worker-src 'self' blob:",
  ...(isProd ? ['upgrade-insecure-requests'] : []),
].map(d => d.replace(/\s+/g, ' ').trim()).join('; ');

const securityHeaders = [
  { key: 'Content-Security-Policy', value: csp },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(self), payment=(), usb=(), browsing-topics=()' },
  { key: 'X-Frame-Options', value: 'DENY' },
  ...(isProd ? [{ key: 'Strict-Transport-Security', value: 'max-age=63072000' }] : []),
];

export default {
  reactStrictMode: true,
  outputFileTracingRoot: path.resolve('.'),
  poweredByHeader: false,
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }];
  },
};
