'use client';
import { MapPin } from 'lucide-react';
import { createContext, useContext, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { initials } from './util';
import { assignAvatars, fallbackAvatar } from '@/lib/avatars';
export { assignAvatars };
import { useT } from '@/i18n';
import type { TKey } from '@/i18n/dict';
import { ringOf } from '@/lib/affinity';

export function Btn({ v = 'secondary', className = '', ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { v?: 'primary' | 'secondary' | 'ghost' | 'mint' }) {
  const base = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 text-[14px] font-semibold transition duration-150 active:scale-[0.98] disabled:opacity-50';
  const tone = { primary: 'bg-primary text-onprimary hover:bg-primaryhover', secondary: 'border border-input bg-surface text-ink hover:bg-neutral', ghost: 'text-primary hover:bg-tint', mint: 'bg-mint text-onmint hover:bg-minthover' }[v];
  return <button type="button" {...p} className={`${base} ${tone} ${className}`} />;
}

const TONES = { green: 'bg-okbg text-ok', amber: 'bg-warnbg text-warn', red: 'bg-errbg text-err', gray: 'bg-neutral text-ink3', blue: 'bg-provbg text-prov', mint: 'bg-tint text-primary border border-tintline' };
export function Chip({ tone = 'gray', children, className = '' }: { tone?: keyof typeof TONES; children: ReactNode; className?: string }) {
  return <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[12px] font-semibold ${TONES[tone]} ${className}`}>{children}</span>;
}

/** Where the person is: their town when it is not the search city, else the search city (so a list with people from several cities is readable). */
export function PlaceChip({ o }: { o: { place?: string | null; place_km?: number | null; city?: string | null } }) {
  const t = useT();
  const name = (o.place || o.city || '').split(',')[0].trim();
  if (!name) return null;
  const title = o.place && o.place_km != null && o.city ? t('place.from', { place: o.place, km: o.place_km, city: o.city }) : undefined;
  return <Chip tone="gray" className="shrink-0"><span title={title} className="inline-flex items-center gap-1"><MapPin size={12} aria-hidden />{name}</span></Chip>;
}

/** One color per affinity circle, the same as the orbit diagram on the sign-in page: green = very close, blue = close, orange = community connector. */
export const RING_COLOR: Record<1 | 2 | 3, string> = { 1: '#1D9E75', 2: '#378ADD', 3: '#EF9F27' };
/** Affinity circle as a colored dot plus its word (never color alone). `text` overrides the short label (the detail view adds the fit score). */
export function RingChip({ o, text }: { o: { dimensions?: { goal?: { value?: number } } | null }; text?: string }) {
  const t = useT();
  const ring = ringOf(o.dimensions?.goal?.value);
  if (!ring) return null;
  return <Chip tone="gray" className="shrink-0"><span aria-hidden className="inline-block h-2 w-2 rounded-full" style={{ background: RING_COLOR[ring] }} />{text ?? t(`ring.short.${ring}` as TKey)}</Chip>;
}

/** Marks a person whose work complements the user's instead of matching it (strategy key set by the evaluator). */
export function ComplementChip({ o }: { o: { strategy_key?: string | null } }) {
  const t = useT();
  return o.strategy_key === 'complementary_expertise' ? <Chip tone="gray" className="shrink-0"><span title={t('opp.complementary.hint')}>{t('opp.complementary')}</span></Chip> : null;
}

const PALETTE = ['#2E8B65', '#1F4E80', '#7A5000', '#8A3B6B', '#3D4A43', '#B25E1A'];
export const AvatarCtx = createContext<Record<string, string>>({});
export const avatarSrc = (i: number) => `/avatars/avatar-${String(i).padStart(2, '0')}.webp`;
export const youSrc = (p: { avatar_url: string | null; avatar_id: number | null }) => p.avatar_url ?? (p.avatar_id ? avatarSrc(p.avatar_id) : null);

/**
 * Round avatar. Sources, in order: `url` (the user's own photo, or a person's photo link from their own site), the illustrated
 * avatar of the search (`oid`), then initials. A remote image is loaded directly by the browser (no referrer, lazy); if it fails,
 * the next source is shown.
 */
export function Avatar({ name, url, size = 40, ring = false, oid, eager = false }: { name: string; url?: string | null; size?: number; ring?: boolean; oid?: string; /** Load at once (the printed sheet: a lazy image may not be fetched before printing). */ eager?: boolean }) {
  const ctx = useContext(AvatarCtx);
  // Their own portrait if the page declares one; else an illustrated avatar of their gender (assigned per list); initials if even that fails to load.
  const auto = oid ? ctx[oid] ?? fallbackAvatar(oid, name) : null; // people only (oid given); the user's own avatar never gets an invented face
  const srcs = [url, auto].filter((x): x is string => !!x);
  const key = srcs.join('|');
  const [failed, setFailed] = useState<{ key: string; n: number }>({ key, n: 0 });
  const n = failed.key === key ? failed.n : 0;
  const src = srcs[n] ?? null;
  const bg = PALETTE[[...name].reduce((a, c) => a + c.charCodeAt(0), 0) % PALETTE.length];
  const r = ring ? 'ring-4 ring-surface shadow-soft' : '';
  if (src) return <img key={src} src={src} alt="" width={size} height={size} loading={eager ? 'eager' : 'lazy'} decoding="async" referrerPolicy="no-referrer" onError={() => setFailed({ key, n: n + 1 })} className={`shrink-0 rounded-full bg-neutral object-cover ${r}`} style={{ width: size, height: size }} />;
  return <span aria-hidden className={`inline-flex shrink-0 items-center justify-center rounded-full font-bold text-white ${r}`} style={{ width: size, height: size, background: bg, fontSize: size * 0.36 }}>{initials(name)}</span>;
}

export const Card = ({ children, className = '' }: { children: ReactNode; className?: string }) =>
  <section className={`rm-in rounded-3xl bg-surface p-4 shadow-soft sm:p-7 ${className}`}>{children}</section>;

export function Spinner() { return <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden />; }
