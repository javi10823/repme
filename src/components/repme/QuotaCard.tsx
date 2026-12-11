'use client';
import { useT } from '@/i18n';
import type { MeView, QuotaKind } from '@/types/ui';
import { Chip } from './ui';

export function Meter({ label, used, limit }: { label: string; used: number; limit: number }) {
  const t = useT();
  const pct = limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 100;
  return (
    <div className="mt-1">
      <div role="progressbar" aria-valuemin={0} aria-valuemax={limit} aria-valuenow={Math.min(used, limit)} aria-label={t('quota.bar', { label, used, limit })} className="h-1.5 overflow-hidden rounded-full bg-neutral">
        <div className={`h-full rounded-full ${used >= limit ? 'bg-err' : 'bg-primary'}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function Row({ title, q }: { title: string; q: QuotaKind }) {
  const t = useT();
  return (
    <div className="min-w-0 flex-1">
      <p className="text-[13px] font-semibold">{title}</p>
      <p className="mt-1 text-[13px]">{t('quota.today', { used: q.day_used, limit: q.day_limit })}</p>
      <Meter label={`${title} · ${t('quota.today', { used: q.day_used, limit: q.day_limit })}`} used={q.day_used} limit={q.day_limit} />
      <p className="mt-2 text-[13px]">{t('quota.month', { used: q.month_used, limit: q.month_limit })}</p>
      <Meter label={`${title} · ${t('quota.month', { used: q.month_used, limit: q.month_limit })}`} used={q.month_used} limit={q.month_limit} />
    </div>
  );
}

/** Beta quota card. Renders nothing for the owner (no limits) or when the quota is unknown. */
export function QuotaCard({ me, compact = false }: { me: MeView | null | undefined; compact?: boolean }) {
  const t = useT();
  if (!me || me.is_owner || !me.quota) return null;
  const { run, cv } = me.quota, L = me.limits;
  if (compact) {
    return (
      <div className="mt-3 max-w-xl rounded-2xl border border-tintline bg-tint p-3">
        <div className="flex items-center gap-2"><Chip tone="mint">{t('quota.badge')}</Chip><span className="text-[13px] font-semibold">{t('quota.run')}</span></div>
        <div className="mt-2"><Row title={t('quota.run')} q={run} /></div>
        <p className="mt-2 text-[12px] text-ink2">{t('quota.reset')}</p>
      </div>
    );
  }
  return (
    <div className="rounded-2xl border border-tintline bg-tint p-4">
      <div className="flex items-start gap-2"><Chip tone="mint" className="shrink-0">{t('quota.badge')}</Chip>
        <p className="text-[14px]">{t('quota.intro', { runDay: L.run.day, runMonth: L.run.month, cvDay: L.cv.day, cvMonth: L.cv.month })}</p></div>
      <div className="mt-4 flex flex-col gap-4 sm:flex-row sm:gap-6">
        <Row title={t('quota.run')} q={run} />
        <Row title={t('quota.cv')} q={cv} />
      </div>
      <p className="mt-3 text-[12px] text-ink2">{t('quota.reset')}</p>
    </div>
  );
}
