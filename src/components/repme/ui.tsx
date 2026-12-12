'use client';
import { createContext, useContext, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { initials } from './util';
import { useT } from '@/i18n';

export function Btn({ v = 'secondary', className = '', ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { v?: 'primary' | 'secondary' | 'ghost' | 'mint' }) {
  const base = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 text-[14px] font-semibold transition duration-150 active:scale-[0.98] disabled:opacity-50';
  const tone = { primary: 'bg-primary text-onprimary hover:bg-primaryhover', secondary: 'border border-input bg-surface text-ink hover:bg-neutral', ghost: 'text-primary hover:bg-tint', mint: 'bg-mint text-onmint hover:bg-minthover' }[v];
  return <button type="button" {...p} className={`${base} ${tone} ${className}`} />;
}

const TONES = { green: 'bg-okbg text-ok', amber: 'bg-warnbg text-warn', red: 'bg-errbg text-err', gray: 'bg-neutral text-ink3', blue: 'bg-provbg text-prov', mint: 'bg-tint text-primary border border-tintline' };
export function Chip({ tone = 'gray', children, className = '' }: { tone?: keyof typeof TONES; children: ReactNode; className?: string }) {
  return <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[12px] font-semibold ${TONES[tone]} ${className}`}>{children}</span>;
}

/** Marks a person whose work complements the user's instead of matching it (strategy key set by the evaluator). */
export function ComplementChip({ o }: { o: { strategy_key?: string | null } }) {
  const t = useT();
  return o.strategy_key === 'complementary_expertise' ? <Chip tone="blue" className="shrink-0"><span title={t('opp.complementary.hint')}>{t('opp.complementary')}</span></Chip> : null;
}

const PALETTE = ['#2E8B65', '#1F4E80', '#7A5000', '#8A3B6B', '#3D4A43', '#B25E1A'];
export const AvatarCtx = createContext<Record<string, number>>({});
export const avatarSrc = (i: number) => `/avatars/avatar-${String(i).padStart(2, '0')}.webp`;
/** Deterministic, no repeats within one search; the user's own avatar is reserved. */
export function assignAvatars(ids: string[], reserved: (number | null)[]): Record<string, number> {
  const used = new Set(reserved.filter((x): x is number => !!x)); const out: Record<string, number> = {};
  for (const id of ids) {
    let i = ([...id].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % 10) + 1; let n = 0;
    while (used.has(i) && n < 10) { i = (i % 10) + 1; n++; }
    used.add(i); out[id] = i;
  }
  return out;
}
export const youSrc = (p: { avatar_url: string | null; avatar_id: number | null }) => p.avatar_url ?? (p.avatar_id ? avatarSrc(p.avatar_id) : null);

/**
 * Round avatar. Sources, in order: `url` (the user's own photo, or a person's photo link from their own site), the illustrated
 * avatar of the search (`oid`), then initials. A remote image is loaded directly by the browser (no referrer, lazy); if it fails,
 * the next source is shown.
 */
export function Avatar({ name, url, size = 40, ring = false, oid }: { name: string; url?: string | null; size?: number; ring?: boolean; oid?: string }) {
  const ctx = useContext(AvatarCtx);
  // People found by RepMe never get an invented illustrated face (it could contradict who they are): their own site photo, else initials.
  const srcs = [url].filter((x): x is string => !!x);
  const key = srcs.join('|');
  const [failed, setFailed] = useState<{ key: string; n: number }>({ key, n: 0 });
  const n = failed.key === key ? failed.n : 0;
  const src = srcs[n] ?? null;
  const bg = PALETTE[[...name].reduce((a, c) => a + c.charCodeAt(0), 0) % PALETTE.length];
  const r = ring ? 'ring-4 ring-surface shadow-soft' : '';
  if (src) return <img key={src} src={src} alt="" width={size} height={size} loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setFailed({ key, n: n + 1 })} className={`shrink-0 rounded-full bg-neutral object-cover ${r}`} style={{ width: size, height: size }} />;
  return <span aria-hidden className={`inline-flex shrink-0 items-center justify-center rounded-full font-bold text-white ${r}`} style={{ width: size, height: size, background: bg, fontSize: size * 0.36 }}>{initials(name)}</span>;
}

export const Card = ({ children, className = '' }: { children: ReactNode; className?: string }) =>
  <section className={`rm-in rounded-3xl bg-surface p-4 shadow-soft sm:p-7 ${className}`}>{children}</section>;

export function Spinner() { return <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden />; }
