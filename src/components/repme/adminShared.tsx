'use client';
import { useMemo } from 'react';
import { RotateCw, TriangleAlert } from 'lucide-react';
import { useI18n } from '@/i18n';
import type { RangeKey } from '@/types/admin';
import { Btn } from './ui';

export const RANGES: RangeKey[] = ['today', '7d', '30d', 'month'];
export const inp = 'mt-1 min-h-11 w-full rounded-xl border border-input bg-surface px-3 text-[15px] font-normal text-ink';
export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const DAY = 86400_000;

/** 'YYYY-MM-DD' of a Date in UTC. */
export const utcDay = (d: Date) => d.toISOString().slice(0, 10);

/** Start of a predefined range, same rule as the server (parseRange). */
export function rangeStart(r: RangeKey, now = new Date()): Date {
  if (r === 'today') return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  if (r === '7d') return new Date(now.getTime() - 7 * DAY);
  if (r === '30d') return new Date(now.getTime() - 30 * DAY);
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}

/** Days for the daily chart: whole UTC days, `to` inclusive. */
export function dailyWindow(r: RangeKey, now = new Date()): { from: string; to: string } {
  const to = utcDay(now);
  const from = r === 'today' ? to : r === '7d' ? utcDay(new Date(now.getTime() - 6 * DAY)) : r === '30d' ? utcDay(new Date(now.getTime() - 29 * DAY)) : utcDay(rangeStart('month', now));
  return { from, to };
}

/** Number formatting tied to the UI language. Null / non-finite values render as '—'. */
export function useFmt() {
  const { t, locale } = useI18n();
  return useMemo(() => {
    const L = locale === 'es' ? 'es' : 'en-US';
    const none = t('admin.none');
    const ok = (n: number | null | undefined): n is number => typeof n === 'number' && Number.isFinite(n);
    const usdF = new Intl.NumberFormat(L, { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const usdS = new Intl.NumberFormat(L, { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 4 });
    const intF = new Intl.NumberFormat(L, { maximumFractionDigits: 0 });
    const cmpF = new Intl.NumberFormat(L, { notation: 'compact', maximumFractionDigits: 1 });
    const pctF = new Intl.NumberFormat(L, { maximumFractionDigits: 1 });
    return {
      none,
      /** USD with 2 decimals, or up to 4 for amounts under one dollar. */
      usd: (n: number | null | undefined) => (ok(n) ? (Math.abs(n) > 0 && Math.abs(n) < 1 ? usdS : usdF).format(n) : none),
      int: (n: number | null | undefined) => (ok(n) ? intF.format(n) : none),
      compact: (n: number | null | undefined) => (ok(n) ? cmpF.format(n) : none),
      /** Already a percentage (0..100+). */
      pct: (n: number | null | undefined) => (ok(n) ? pctF.format(n) : none),
      /** Ratio 0..1 → "12.5 %". */
      rate: (n: number | null | undefined) => (ok(n) ? `${pctF.format(n * 100)} %` : none),
      dateTime: (iso: string | null | undefined) => { const d = iso ? new Date(iso) : null; return d && !Number.isNaN(d.getTime()) ? d.toLocaleString(L, { dateStyle: 'short', timeStyle: 'short' }) : none; },
      /** 'YYYY-MM-DD' (UTC) → short date, without shifting by the local time zone. */
      day: (s: string) => { const d = new Date(`${s}T00:00:00Z`); return Number.isNaN(d.getTime()) ? s : d.toLocaleDateString(L, { day: 'numeric', month: 'short', timeZone: 'UTC' }); },
    };
  }, [t, locale]);
}

export function Skeleton({ rows = 3, className = '' }: { rows?: number; className?: string }) {
  const { t } = useI18n();
  return (
    <div className={className} role="status" aria-live="polite">
      <span className="sr-only">{t('admin.loading')}</span>
      <div aria-hidden className="space-y-2">{Array.from({ length: rows }, (_, i) => <div key={i} className="h-10 animate-pulse rounded-xl bg-neutral" />)}</div>
    </div>
  );
}

export function ErrorBox({ text, onRetry }: { text: string; onRetry?: () => void }) {
  const { t } = useI18n();
  return (
    <div role="alert" className="rounded-2xl bg-errbg p-3 text-[14px] text-err">
      <p className="flex items-start gap-2"><TriangleAlert size={16} className="mt-0.5 shrink-0" aria-hidden /> {text}</p>
      {onRetry && <Btn className="mt-2" onClick={onRetry}><RotateCw size={15} aria-hidden /> {t('admin.retry')}</Btn>}
    </div>
  );
}

export const Msg = ({ m }: { m: { ok: boolean; text: string } | null }) =>
  <div role="status" aria-live="polite">{m && <p className={`mt-3 rounded-xl p-3 text-[14px] ${m.ok ? 'bg-tint text-primary' : 'bg-errbg text-err'}`}>{m.text}</p>}</div>;

export function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
