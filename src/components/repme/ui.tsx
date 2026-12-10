'use client';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { initials } from './util';

export function Btn({ v = 'secondary', className = '', ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { v?: 'primary' | 'secondary' | 'ghost' | 'mint' }) {
  const base = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 text-[14px] font-semibold transition duration-150 active:scale-[0.98] disabled:opacity-50';
  const tone = { primary: 'bg-primary text-white hover:bg-[#0f4a36]', secondary: 'border border-input bg-white text-ink hover:bg-neutral', ghost: 'text-primary hover:bg-tint', mint: 'bg-mint text-onmint hover:bg-[#a6e6c2]' }[v];
  return <button type="button" {...p} className={`${base} ${tone} ${className}`} />;
}

const TONES = { green: 'bg-[#E6F6EC] text-[#0E5A3A]', amber: 'bg-warnbg text-warn', red: 'bg-errbg text-err', gray: 'bg-neutral text-ink3', blue: 'bg-provbg text-prov', mint: 'bg-tint text-primary border border-tintline' };
export function Chip({ tone = 'gray', children, className = '' }: { tone?: keyof typeof TONES; children: ReactNode; className?: string }) {
  return <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[12px] font-semibold ${TONES[tone]} ${className}`}>{children}</span>;
}

const PALETTE = ['#2E8B65', '#1F4E80', '#7A5000', '#8A3B6B', '#3D4A43', '#B25E1A'];
export function Avatar({ name, url, size = 40, ring = false }: { name: string; url?: string | null; size?: number; ring?: boolean }) {
  const bg = PALETTE[[...name].reduce((a, c) => a + c.charCodeAt(0), 0) % PALETTE.length];
  const r = ring ? 'ring-4 ring-white shadow-soft' : '';
  if (url) return <img src={url} alt={`${name} photo`} width={size} height={size} className={`shrink-0 rounded-full object-cover ${r}`} style={{ width: size, height: size }} />;
  return <span aria-hidden className={`inline-flex shrink-0 items-center justify-center rounded-full font-bold text-white ${r}`} style={{ width: size, height: size, background: bg, fontSize: size * 0.36 }}>{initials(name)}</span>;
}

export const Card = ({ children, className = '' }: { children: ReactNode; className?: string }) =>
  <section className={`rm-in rounded-3xl bg-white p-4 shadow-soft sm:p-7 ${className}`}>{children}</section>;

export function Spinner() { return <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden />; }
