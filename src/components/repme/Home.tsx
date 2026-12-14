'use client';
import { searchCityOf } from '@/lib/geo-steps';
import { useEffect, useMemo } from 'react';
import { ChevronRight, CircleCheck, Crosshair, MapPin, Mail, Search, Target } from 'lucide-react';
import { useI18n } from '@/i18n';
import type { DashboardView, GoogleStatus, MeView, OpportunityView, ProfileView } from '@/types/ui';
import type { RepmeApi } from '@/services/repme-api';
import { Avatar, Btn, Card, ComplementChip, PlaceChip, Spinner } from './ui';
import { isFollowDue, isTodo } from './Queue';
import { channelLabel, firstName } from './util';
import { homeStats, searchesLeft } from './homeStats';
import { useHomeContacts } from './EmptyHome';

const focusRing = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus';

/** Inicio: the dashboard. What needs attention now, this week in numbers, upcoming follow-ups, what to do next. */
/** "14:32", or "mañana 14:32"/"tomorrow 14:32"-style day prefix when it is not today (browser time zone). */
function freeAt(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso); const hm = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  return d.toDateString() === new Date().toDateString() ? hm : `${d.toLocaleDateString([], { weekday: 'short' })} ${hm}`;
}

export function Home({ dash, profile, me, google, onMeChange, api, live, running, onFind, onOpenOpps, onOpenContacts, onOpenMission, repliesCount = 0, onOpenFollowups }: {
  dash: DashboardView | null; profile: ProfileView; me: MeView | null; google?: GoogleStatus | null; onMeChange?: () => void; api: RepmeApi; live: boolean; running: boolean;
  onFind: () => void; onOpenOpps: () => void; onOpenContacts: () => void; onOpenMission: () => void; repliesCount?: number; onOpenFollowups?: () => void;
}) {
  const { t } = useI18n();
  const items = dash?.opportunities ?? [];
  const inFlight = running || dash?.run?.status === 'running';
  const queue = useMemo(() => [...items.filter(o => isFollowDue(o)), ...items.filter(isTodo)], [items]);
  const [data] = useHomeContacts(api, live, true);
  const stats = useMemo(() => (data.state === 'ok' ? homeStats(data.rows) : null), [data]);
  const rq = me && !me.is_owner ? me.quota?.run ?? null : null;
  const blocked = !!rq && (rq.day_used >= rq.day_limit || rq.month_used >= rq.month_limit);
  const left = searchesLeft(rq);
  const canSearch = live && !inFlight && !blocked;
  const searchIcon = inFlight ? <Spinner /> : <Search size={15} aria-hidden />;
  const preview: OpportunityView[] = queue.slice(0, 3);
  const city = searchCityOf(profile).split(',')[0].trim() || undefined;
  // Frees up when the oldest send in the window expires: refresh then.
  const freeIso = me?.send?.left === 0 ? me.send.next_free_at : null;
  useEffect(() => { if (!freeIso || !onMeChange) return; const ms = Date.parse(freeIso) - Date.now() + 1500; if (ms <= 0 || ms > 24 * 3600_000) return; const id = setTimeout(onMeChange, ms); return () => clearTimeout(id); }, [freeIso, onMeChange]);

  const metrics: [number, string][] = stats ? [
    [stats.sentWeek, t('home.metric.sent', { count: stats.sentWeek })],
    [stats.repliedWeek, t('home.metric.replied', { count: stats.repliedWeek })],
    [stats.meetingsWeek, t('home.metric.meetings', { count: stats.meetingsWeek })],
    [stats.dueSoon, t('home.metric.due', { count: stats.dueSoon })],
  ] : [];

  return (
    <div className="space-y-4">
      <header>
        <h1 id="home-title" tabIndex={-1} className="text-[26px] font-bold leading-tight outline-none">{t('home.hello', { name: firstName(profile.display_name || '') })}</h1>
        <p className="mt-1 text-[14px] text-ink2">{t('home.sub')}</p>
        {live && google?.connected && !google.needs_reconnect && me?.send && (
          <p className={`mt-2 inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[13px] font-semibold ${me.send.left > 0 ? 'border-line text-ink2' : 'border-warn/40 bg-warnbg text-warn'}`}>
            <Mail size={14} aria-hidden /> {me.send.left > 0 ? t('home.send.left', { left: me.send.left, limit: me.send.limit }) : t('home.send.none', { time: freeAt(me.send.next_free_at) })}
          </p>
        )}
      </header>
      {live && me?.is_owner && repliesCount > 0 && onOpenFollowups && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-primary/30 bg-tint p-4">
          <p className="text-[15px] font-bold text-primary">{t('home.replies', { count: repliesCount })}</p>
          <Btn v="primary" onClick={onOpenFollowups}>{t('home.replies.open')}</Btn>
        </div>
      )}

      {/* Lo urgente */}
      <Card>
        {inFlight ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 text-[20px] font-bold"><Spinner /> {t('home.searching.title')}</h2>
              <p className="mt-1 text-[14px] text-ink2">{t('home.searching.body')}</p>
            </div>
            <Btn onClick={onOpenOpps}>{t('home.searching.cta')}</Btn>
          </div>
        ) : queue.length > 0 ? (
          <div>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="flex items-center gap-2 text-[22px] font-bold"><Target size={22} className="shrink-0 text-primary" aria-hidden /> {t('home.todo.title', { count: queue.length })}</h2>
                <p className="mt-1 text-[14px] text-ink2">{t('home.todo.body')}</p>
              </div>
              <Btn v="primary" onClick={onOpenOpps}>{t('home.todo.cta')} <ChevronRight size={15} aria-hidden /></Btn>
            </div>
            <ul className="mt-4 space-y-2">
              {preview.map(o => (
                <li key={o.id}>
                  <button type="button" onClick={onOpenOpps} className={`flex min-h-11 w-full items-center gap-3 rounded-xl border border-line bg-surface p-2 text-left hover:bg-surface2 ${focusRing}`}>
                    <Avatar name={o.full_name} url={o.photo_url} oid={o.id} size={36} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[14px] font-semibold text-ink">{o.full_name}</span>
                      <span className="block truncate text-[13px] text-ink2">{[o.role, o.organization].filter(Boolean).join(' · ') || channelLabel(t, o)}</span><PlaceChip o={o} /><ComplementChip o={o} />
                    </span>
                    <ChevronRight size={16} className="shrink-0 text-ink2" aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="flex items-center gap-2 text-[22px] font-bold"><CircleCheck size={22} className="shrink-0 text-primary" aria-hidden /> {t('home.title')}</h2>
              <p className="mt-1 text-[14px] text-ink2">{dash?.run ? t('home.clear.body') : t('home.clear.first')}</p>
            </div>
            {live && (
              <div className="flex flex-col items-start gap-1 sm:items-end">
                <Btn v="primary" onClick={onFind} disabled={!canSearch}>{searchIcon} {dash?.run ? t('opps.searchMore') : t('opps.find')}</Btn>
                {left !== null && <p className="text-[12px] text-ink2">{left > 0 ? t('home.left', { count: left }) : t('home.left.none')}</p>}
              </div>
            )}
          </div>
        )}
      </Card>

      {/* Esta semana */}
      {stats?.hasContacted && (
        <Card>
          <h2 className="text-[13px] font-semibold uppercase tracking-wide text-ink2">{t('home.metrics.title')}</h2>
          <ul className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
            {metrics.map(([n, label]) => (
              <li key={label} className="rounded-2xl border border-line bg-surface2 p-3">
                <span className="block text-[26px] font-bold tabular-nums leading-tight text-ink">{n}</span>
                <span className="block text-[13px] text-ink2">{label}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {/* Próximos seguimientos */}
      {stats && stats.upcoming.length > 0 && (
        <Card>
          <h2 className="text-[16px] font-bold">{t('home.next.title')}</h2>
          <ul className="mt-2 space-y-2">
            {stats.upcoming.map(({ row: o, days, overdue }) => {
              const when = overdue ? t('home.next.overdue') : days === 0 ? t('home.next.today') : t('home.next.in', { count: days });
              return (
                <li key={o.id}>
                  <button type="button" onClick={onOpenContacts} className={`flex min-h-11 w-full items-center gap-3 rounded-xl border border-line bg-surface p-2 text-left hover:bg-surface2 ${focusRing}`}>
                    <Avatar name={o.full_name} url={o.photo_url} oid={o.id} size={36} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[14px] font-semibold text-ink">{o.full_name}</span>
                      <span className="block text-[13px] text-ink2">{channelLabel(t, o)}</span>
                    </span>
                    <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-[12px] font-semibold ${overdue ? 'bg-warnbg text-warn' : 'bg-tint text-primary'}`}>{when}</span>
                    <ChevronRight size={16} className="shrink-0 text-ink2" aria-hidden />
                  </button>
                </li>
              );
            })}
          </ul>
          <Btn v="ghost" className="mt-2 -ml-2" onClick={onOpenContacts}>{t('home.next.all')}</Btn>
        </Card>
      )}

      {/* Qué hacer ahora */}
      <Card>
        <h2 className="text-[16px] font-bold">{t('home.ideas.title')}</h2>
        <ul className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
          {live && (
            <li><button type="button" onClick={onFind} disabled={!canSearch} className={`flex h-full min-h-11 w-full items-start gap-3 rounded-2xl border border-line bg-surface2 p-3 text-left hover:bg-tint disabled:opacity-50 ${focusRing}`}>
              <span className="mt-0.5 text-primary" aria-hidden>{searchIcon}</span>
              <span><span className="block text-[14px] font-semibold">{city ? t('home.idea.search.city', { city }) : t('home.idea.search.any')}</span><span className="mt-0.5 block text-[13px] text-ink2">{left !== null ? (left > 0 ? t('home.left', { count: left }) : t('home.left.none')) : t('home.idea.search.body')}</span></span>
            </button></li>
          )}
          <li><button type="button" onClick={onOpenMission} className={`flex h-full min-h-11 w-full items-start gap-3 rounded-2xl border border-line bg-surface2 p-3 text-left hover:bg-tint ${focusRing}`}>
            <span className="mt-0.5 text-primary" aria-hidden><MapPin size={16} /></span>
            <span><span className="block text-[14px] font-semibold">{t('home.idea.city.title')}</span><span className="mt-0.5 block text-[13px] text-ink2">{t('home.idea.city.body')}</span></span>
          </button></li>
          <li><button type="button" onClick={onOpenMission} className={`flex h-full min-h-11 w-full items-start gap-3 rounded-2xl border border-line bg-surface2 p-3 text-left hover:bg-tint ${focusRing}`}>
            <span className="mt-0.5 text-primary" aria-hidden><Crosshair size={16} /></span>
            <span><span className="block text-[14px] font-semibold">{t('home.idea.goal.title')}</span><span className="mt-0.5 block text-[13px] text-ink2">{t('home.idea.goal.body')}</span></span>
          </button></li>
        </ul>
      </Card>
    </div>
  );
}
