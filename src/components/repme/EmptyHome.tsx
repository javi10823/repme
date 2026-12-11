'use client';
import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { ChevronRight, CircleCheck, Crosshair, MapPin, RotateCcw, Search, SkipForward } from 'lucide-react';
import { useI18n } from '@/i18n';
import { errText } from '@/i18n/errors';
import type { OpportunityView, QuotaKind } from '@/types/ui';
import type { RepmeApi } from '@/services/repme-api';
import { Avatar, Btn, Card, Spinner } from './ui';
import { channelLabel } from './util';
import { homeStats, searchesLeft } from './homeStats';

export type HomeData = { state: 'loading' } | { state: 'error'; message: string } | { state: 'ok'; rows: OpportunityView[] };

/** Loads "Mis contactos" once while the empty home is visible (Opportunities renders the card twice: mobile and desktop). */
export function useHomeContacts(api: RepmeApi, live: boolean, enabled: boolean): [HomeData, () => void] {
  const { t } = useI18n();
  const [data, setData] = useState<HomeData>({ state: 'loading' });
  const seq = useRef(0);
  const load = useCallback(async () => {
    const my = ++seq.current;
    if (!live) { setData({ state: 'ok', rows: [] }); return; }
    setData({ state: 'loading' });
    const r = await api.getContacts();
    if (my !== seq.current) return;
    setData(r.ok ? { state: 'ok', rows: r.data.contacts } : { state: 'error', message: errText(t, r.code, r.message) });
  }, [api, live, t]);
  useEffect(() => { if (enabled) load(); }, [enabled, load]);
  useEffect(() => () => { seq.current++; }, []);
  return [data, load];
}

const focusRing = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus';
const bar = 'rounded-lg bg-line/70 motion-safe:animate-pulse';

function Idea({ icon, title, body, onClick, disabled }: { icon: ReactNode; title: string; body: string; onClick: () => void; disabled?: boolean }) {
  return (
    <li>
      <button type="button" onClick={onClick} disabled={disabled}
        className={`flex h-full min-h-11 w-full items-start gap-3 rounded-2xl border border-line bg-surface2 p-3 text-left transition hover:bg-tint disabled:opacity-50 disabled:hover:bg-surface2 ${focusRing}`}>
        <span className="mt-0.5 shrink-0 text-primary" aria-hidden>{icon}</span>
        <span className="min-w-0 flex-1">
          <span className="block text-[14px] font-semibold text-ink">{title}</span>
          <span className="mt-0.5 block text-[13px] text-ink2">{body}</span>
        </span>
        <ChevronRight size={16} className="mt-0.5 shrink-0 text-ink2" aria-hidden />
      </button>
    </li>
  );
}

export function EmptyHome({ data, onRetry, live, city, quota, blocked, inFlight, contactedToday, skippedCount, onFind, onOpenContacts, onOpenMission, onOpenSkipped }: {
  data: HomeData; onRetry: () => void; live: boolean; city: string; quota: QuotaKind | null; blocked: boolean; inFlight: boolean;
  contactedToday: number; skippedCount: number;
  onFind: () => void; onOpenContacts?: () => void; onOpenMission?: () => void; onOpenSkipped: () => void;
}) {
  const { t } = useI18n();
  const uid = useId();
  const ids = { board: `${uid}-board`, metrics: `${uid}-metrics`, next: `${uid}-next`, ideas: `${uid}-ideas`, left: `${uid}-left` };
  const stats = useMemo(() => (data.state === 'ok' ? homeStats(data.rows) : null), [data]);
  const left = searchesLeft(quota);
  const leftText = left === null ? null : left > 0 ? t('home.left', { count: left }) : t('home.left.none');
  const canSearch = live && !inFlight && !blocked;
  const searchIcon = inFlight ? <Spinner /> : <Search size={15} aria-hidden />;

  if (data.state === 'loading') {
    return (
      <div role="status" aria-busy="true" className="space-y-4">
        <span className="sr-only">{t('home.loading')}</span>
        <div aria-hidden="true" className="rounded-3xl bg-surface p-4 shadow-soft sm:p-7">
          <div className={`${bar} h-6 w-48 max-w-full`} />
          <div className={`${bar} mt-2 h-4 w-64 max-w-full`} />
          <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">{[0, 1, 2].map(i => <div key={i} className={`${bar} h-20 rounded-2xl`} />)}</div>
          <div className="mt-5 space-y-2">{[0, 1].map(i => <div key={i} className={`${bar} h-12 rounded-xl`} />)}</div>
        </div>
      </div>
    );
  }

  if (data.state === 'error') {
    return (
      <Card>
        <div role="alert">
          <h2 className="text-[18px] font-bold">{t('home.error')}</h2>
          <p className="mt-1 text-[14px] text-ink2">{data.message}</p>
        </div>
        <Btn className="mt-4" onClick={onRetry}><RotateCcw size={15} aria-hidden /> {t('home.retry')}</Btn>
      </Card>
    );
  }

  const fresh = !stats?.hasContacted;

  const ideas = (
    <section aria-labelledby={ids.ideas} className={fresh ? '' : 'mt-6 border-t border-line pt-5'}>
      {fresh
        ? <><h2 id={ids.ideas} className="text-[20px] font-bold">{t('home.ideas.title')}</h2><p className="mt-1 text-[14px] text-ink2">{t('home.welcome')}</p></>
        : <h3 id={ids.ideas} className="text-[16px] font-bold">{t('home.ideas.title')}</h3>}
      <ul className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
        {live && (
          <Idea icon={searchIcon} onClick={onFind} disabled={!canSearch}
            title={city.trim() ? t('home.idea.search.city', { city: city.trim() }) : t('home.idea.search.any')}
            body={leftText ?? t('home.idea.search.body')} />
        )}
        {onOpenMission && <Idea icon={<MapPin size={16} />} onClick={onOpenMission} title={t('home.idea.city.title')} body={t('home.idea.city.body')} />}
        {skippedCount > 0 && <Idea icon={<SkipForward size={16} />} onClick={onOpenSkipped} title={t('home.idea.skipped', { count: skippedCount })} body={t('home.idea.skipped.body')} />}
        {onOpenMission && <Idea icon={<Crosshair size={16} />} onClick={onOpenMission} title={t('home.idea.goal.title')} body={t('home.idea.goal.body')} />}
      </ul>
    </section>
  );

  if (fresh) {
    return <Card>{ideas}</Card>;
  }

  const s = stats!;
  const metrics: [number, string][] = [
    [s.sentWeek, t('home.metric.sent', { count: s.sentWeek })],
    [s.repliedWeek, t('home.metric.replied', { count: s.repliedWeek })],
    [s.dueSoon, t('home.metric.due', { count: s.dueSoon })],
  ];

  return (
    <Card>
      <section aria-labelledby={ids.board}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 id={ids.board} className="flex items-center gap-2 text-[20px] font-bold">
              <CircleCheck size={22} className="shrink-0 text-primary" aria-hidden /> {t('home.title')}
            </h2>
            <p className="mt-1 text-[14px] text-ink2">{contactedToday > 0 ? t('opps.done.body', { count: contactedToday }) : t('opps.done.none')}</p>
          </div>
          {live && (
            <div className="flex flex-col items-start gap-1 sm:items-end">
              <Btn v="primary" onClick={onFind} disabled={!canSearch} aria-describedby={leftText ? ids.left : undefined}>{searchIcon} {t('opps.searchMore')}</Btn>
              {leftText && <p id={ids.left} className="text-[12px] text-ink2">{leftText}</p>}
            </div>
          )}
        </div>

        <section aria-labelledby={ids.metrics} className="mt-5">
          <h3 id={ids.metrics} className="text-[13px] font-semibold uppercase tracking-wide text-ink2">{t('home.metrics.title')}</h3>
          <ul className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
            {metrics.map(([n, label]) => (
              <li key={label} className="rounded-2xl border border-line bg-surface2 p-3">
                <span className="block text-[26px] font-bold tabular-nums leading-tight text-ink">{n}</span>
                <span className="block text-[13px] text-ink2">{label}</span>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby={ids.next} className="mt-5">
          <h3 id={ids.next} className="text-[16px] font-bold">{t('home.next.title')}</h3>
          {s.upcoming.length === 0
            ? <p className="mt-2 text-[14px] text-ink2">{t('home.next.empty')}</p>
            : (
              <ul className="mt-2 space-y-2">
                {s.upcoming.map(({ row: o, days, overdue }) => {
                  const when = overdue ? t('home.next.overdue') : days === 0 ? t('home.next.today') : t('home.next.in', { count: days });
                  const inner = (
                    <>
                      <Avatar name={o.full_name} url={o.photo_url} size={36} oid={o.id} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[14px] font-semibold text-ink">{o.full_name}</span>
                        <span className="block text-[13px] text-ink2">{channelLabel(t, o)}</span>
                      </span>
                      <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-[12px] font-semibold ${overdue ? 'bg-warnbg text-warn' : 'bg-tint text-primary'}`}>{when}</span>
                    </>
                  );
                  return (
                    <li key={o.id}>
                      {onOpenContacts
                        ? <button type="button" onClick={onOpenContacts}
                            className={`flex min-h-11 w-full items-center gap-3 rounded-xl border border-line bg-surface p-2 text-left hover:bg-surface2 ${focusRing}`}>
                            {inner}<span className="sr-only">. {t('home.next.open')}</span><ChevronRight size={16} className="shrink-0 text-ink2" aria-hidden />
                          </button>
                        : <div className="flex min-h-11 items-center gap-3 rounded-xl border border-line bg-surface p-2">{inner}</div>}
                    </li>
                  );
                })}
              </ul>
            )}
          {onOpenContacts && <Btn v="ghost" className="mt-2 -ml-2" onClick={onOpenContacts}>{t('home.next.all')}</Btn>}
        </section>

        {ideas}
      </section>
    </Card>
  );
}
