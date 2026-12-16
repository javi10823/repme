'use client';
import { searchCityOf } from '@/lib/geo-steps';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CircleCheck, ClipboardPaste, Search, Undo2 } from 'lucide-react';
import { useI18n } from '@/i18n';
import { errText } from '@/i18n/errors';
import type { TKey } from '@/i18n/dict';
import { ringOf } from '@/lib/affinity';
import type { DashboardView, GoogleStatus, MeView, OpportunityView, ProfileView, RunView, Scenario } from '@/types/ui';
import type { RepmeApi } from '@/services/repme-api';
import { Btn, Card, RING_COLOR, Spinner } from './ui';
import { SearchingPanel } from './SearchingPanel';
import { OthersList, Queue, isFollowDue, isTodo } from './Queue';
import { PersonPanel } from './PersonPanel';
import { isLocked } from './channelActions';

const NOTICE_MS = 8000;
const STAGES = ['research', 'evaluation', 'strategy'] as const;
const ringKey = (o: OpportunityView) => ringOf(o.dimensions?.goal?.value) ?? 9;
/** Owner's rule: people with a published email first, then WhatsApp, then everything else. */
export const channelTier = (o: OpportunityView) => { const ks = (o.contact_channels ?? []).map(c => c.kind); return ks.includes('email') ? 0 : ks.includes('whatsapp') ? 1 : 2; };
const SENT: OpportunityView['status'][] = ['contacted', 'replied', 'meeting_proposed', 'meeting_confirmed', 'closed'];

/** Compact "search in progress" band, shown above a queue that stays usable. */
function RunBand({ stage, startedAt }: { stage: string | null; startedAt: string | null }) {
  const { t } = useI18n();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const id = window.setInterval(() => setNow(Date.now()), 1000); return () => window.clearInterval(id); }, []);
  const found = STAGES.indexOf((stage ?? 'research') as (typeof STAGES)[number]);
  const idx = found < 0 ? 0 : found;
  const start = startedAt ? Date.parse(startedAt) : now;
  const sec = Math.max(0, Math.floor((now - start) / 1000));
  const mmss = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
  const label = t(`searching.stage.${STAGES[idx]}` as TKey);
  return (
    <div className="mt-4 rounded-2xl border border-tintline bg-tint p-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[14px]">
        <span className="inline-flex items-center gap-2 font-semibold text-primary"><Spinner /> {t('opps.band.title')}</span>
        <span role="status" aria-live="polite" className="text-ink2">{t('searching.announce', { n: idx + 1, stage: label })}</span>
        <span className="ml-auto font-mono text-[13px] tabular-nums text-ink2" aria-label={`${t('searching.elapsed')} ${mmss}`}>{mmss}</span>
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface2" aria-hidden><div className="h-full rounded-full bg-primary transition-[width] duration-700" style={{ width: `${Math.round(((idx + 0.5) / 3) * 100)}%` }} /></div>
      <p className="mt-1 text-[12px] text-ink2">{t('opps.band.note')}</p>
    </div>
  );
}

export function Opportunities({ dash, profile, api, scenario, live, google, running, runStage, runError, onFind, onSignIn, onChanged, onRemoved, me, onMeChange, onOpenContacts, onOpenMission, onOpenHome }: {
  dash: DashboardView | null; profile: ProfileView; api: RepmeApi; scenario: Scenario; live: boolean; google: GoogleStatus | null;
  running: boolean; runStage: string | null; runError: string | null;
  onFind: (provided?: string[]) => void; onSignIn: () => void; onChanged: (o: OpportunityView) => void; onRemoved?: (id: string) => void;
  me?: MeView | null; onMeChange?: () => void; onOpenContacts?: () => void; onOpenMission?: () => void; onOpenHome?: () => void;
}) {
  const { t, locale } = useI18n();
  const [selId, setSelId] = useState<string | null>(null);
  const [view, setView] = useState<'person' | 'others'>('person');
  const [mobileOpen, setMobileOpen] = useState(false);
  const [fromOthers, setFromOthers] = useState(false);
  const [focusKey, setFocusKey] = useState(0);
  const [removed, setRemoved] = useState<string[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [skipped, setSkipped] = useState<OpportunityView | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [urlsOpen, setUrlsOpen] = useState(false);
  const [urls, setUrls] = useState('');
  const parsed = urls.split(/\s+/).map(u => u.trim()).filter(Boolean);
  const urlsOk = parsed.length > 0 && parsed.length <= 3 && parsed.every(u => /^https:\/\/[^\s/]+\.[^\s]+$/i.test(u));
  const noticeTimer = useRef<number | null>(null);

  // A new search starts with an empty run: keep the previous results (and local edits to them) so the queue stays usable.
  const [prev, setPrev] = useState<{ run: RunView; items: OpportunityView[] } | null>(null);
  const [local, setLocal] = useState<Record<string, OpportunityView>>({});
  useEffect(() => { if (dash?.run && dash.run.status !== 'running') { setPrev({ run: dash.run, items: dash.opportunities }); setLocal({}); } }, [dash]);
  const inFlight = running || dash?.run?.status === 'running';
  const usePrev = inFlight && !dash?.opportunities.length && !!prev;
  const run = usePrev ? prev!.run : dash?.run && dash.run.status !== 'running' ? dash.run : (dash?.opportunities.length ? dash.run : null);
  const items = useMemo(() => (usePrev ? prev!.items.map(o => local[o.id] ?? o) : dash?.opportunities ?? []).filter(o => !removed.includes(o.id)), [usePrev, prev, local, dash, removed]);

  // Queue: overdue follow-ups first, then people to contact (affinity ring, then score).
  // People can come from several search cities: a chip row filters the queue by city (shown only when there is more than one).
  const [cityF, setCityF] = useState('');
  const cities = useMemo(() => { const m = new Map<string, number>(); for (const o of items.filter(x => isTodo(x) || isFollowDue(x))) { const c = (o.city ?? '').trim(); if (c) m.set(c, (m.get(c) ?? 0) + 1); } return [...m.entries()].sort((a, b) => b[1] - a[1]); }, [items]);
  const [ringF, setRingF] = useState<0 | 1 | 2 | 3>(0);
  const inCity = useCallback((o: OpportunityView) => (!cityF || (o.city ?? '').trim() === cityF) && (!ringF || ringKey(o) === ringF), [cityF, ringF]);
  const follow = useMemo(() => items.filter(o => isFollowDue(o) && inCity(o)).sort((a, b) => Date.parse(a.next_action_at!) - Date.parse(b.next_action_at!)), [items, inCity]);
  const todo = useMemo(() => items.filter(o => isTodo(o) && inCity(o)).sort((a, b) => channelTier(a) - channelTier(b) || ringKey(a) - ringKey(b) || b.final_score - a.final_score), [items, inCity]);
  const queue = useMemo(() => [...follow, ...todo], [follow, todo]);
  const others = useMemo(() => items.filter(o => o.decision !== 'selected'), [items]);
  const skippedList = useMemo(() => items.filter(o => o.decision === 'selected' && o.skipped && !isLocked(o.status)), [items]);

  const pid = (selId && items.some(o => o.id === selId) ? selId : null) ?? queue[0]?.id ?? null;
  const person = items.find(o => o.id === pid) ?? null;
  const idx = queue.findIndex(o => o.id === pid);

  // Quota (beta) and the run-finished refresh.
  const rq = me && !me.is_owner ? me.quota?.run ?? null : null;
  const blockReason = rq && rq.day_used >= rq.day_limit ? t('quota.blocked.day', { limit: rq.day_limit }) : rq && rq.month_used >= rq.month_limit ? t('quota.blocked.month', { limit: rq.month_limit }) : null;
  const wasRunning = useRef(running);
  useEffect(() => { if (wasRunning.current && !running) onMeChange?.(); wasRunning.current = running; }, [running, onMeChange]);

  // Honest explanation when a finished search recommends nobody (distinguish "nobody good", "good but no contact", "thin search").
  const zeroState: 'pending' | 'poor' | 'none' | null = !run || inFlight || run.status !== 'completed' || items.some(o => o.decision === 'selected') ? null
    : items.some(o => o.decision === 'pending_contact' && ringKey(o) <= 2) ? 'pending'
    : items.length === 0 || run.sources.length < 10 ? 'poor' : 'none';

  // ---------- navigation ----------
  const queueRef = useRef(queue); queueRef.current = queue;
  const pidRef = useRef(pid); pidRef.current = pid;
  const lastIdx = useRef(0);
  useEffect(() => { if (idx >= 0) lastIdx.current = idx; }, [idx]);

  const select = (id: string, keys: boolean) => {
    setSelId(id); setView('person'); setFromOthers(false);
    if (!keys) { setMobileOpen(true); setFocusKey(k => k + 1); }
  };
  /** Next person after sent / skipped / resolved. Stable: ContactPanel calls it from an 8 s timer. */
  const advance = useCallback(() => {
    const q = queueRef.current, cur = pidRef.current;
    const i = q.findIndex(o => o.id === cur);
    const rest = q.filter(o => o.id !== cur);
    const next = i >= 0 ? (q[i + 1] ?? rest[0] ?? null) : (rest[Math.min(lastIdx.current, rest.length - 1)] ?? null);
    setView('person'); setFromOthers(false);
    if (next) { setSelId(next.id); setFocusKey(k => k + 1); }
    else { setSelId(null); setMobileOpen(false); }
  }, []);
  const go = (d: -1 | 1) => { const n = queue[idx + d]; if (n) { setSelId(n.id); setFocusKey(k => k + 1); } };
  const openOthers = () => { setView('others'); setMobileOpen(true); setFocusKey(k => k + 1); };
  const back = () => {
    if (view === 'person' && fromOthers) { setView('others'); setFromOthers(false); setFocusKey(k => k + 1); return; }
    const id = view === 'others' ? null : pid;
    setMobileOpen(false); setView('person');
    requestAnimationFrame(() => (document.querySelector<HTMLElement>(id ? `[data-qid="${id}"]` : '#queue-others') ?? document.querySelector<HTMLElement>('#opps-title'))?.focus());
  };

  // Mobile: the person (or the "not recommended" list) is a full screen; lock the page behind it.
  useEffect(() => {
    if (!mobileOpen || !window.matchMedia('(max-width: 1023.98px)').matches) return;
    const o = document.body.style.overflow, h = document.documentElement.style.overflow; document.body.style.overflow = 'hidden'; document.documentElement.style.overflow = 'hidden';
    return () => { document.body.style.overflow = o; document.documentElement.style.overflow = h; };
  }, [mobileOpen]);

  // ---------- notices ----------
  const say = useCallback((text: string) => {
    setNotice(text);
    if (noticeTimer.current) window.clearTimeout(noticeTimer.current);
    noticeTimer.current = window.setTimeout(() => { setNotice(null); setSkipped(null); }, NOTICE_MS);
  }, []);
  useEffect(() => () => { if (noticeTimer.current) window.clearTimeout(noticeTimer.current); }, []);

  const changed = (n: OpportunityView) => {
    const before = items.find(o => o.id === n.id);
    if (n.skipped && before && !before.skipped) { setSkipped(n); say(t('opps.skippedNamed', { name: n.full_name })); }
    if (!n.skipped && skipped?.id === n.id) { setSkipped(null); setNotice(null); }
    setLocal(l => ({ ...l, [n.id]: n }));
    onChanged(n);
  };
  const undoSkip = async (o: OpportunityView) => {
    const r = await api.updateOpportunity({ id: o.id, action: 'undo_skip', expected_version: o.draft_version });
    if (!r.ok) { setErr(errText(t, r.code, r.message)); return; }
    changed(r.data); setSkipped(null); setNotice(null);
    setSelId(r.data.id); setView('person');
  };
  const removedOne = (id: string) => { setRemoved(r => [...r, id]); onRemoved?.(id); advance(); };

  // ---------- header ----------
  const fmtRun = (r: RunView) => {
    const d = new Date(r.started_at); const loc = locale === 'es' ? 'es' : 'en-US';
    return d.toDateString() === new Date().toDateString()
      ? t('opps.sum.runToday', { time: d.toLocaleTimeString(loc, { hour: '2-digit', minute: '2-digit' }) })
      : t('opps.sum.runOn', { date: d.toLocaleString(loc, { dateStyle: 'medium', timeStyle: 'short' }) });
  };
  const summary = run ? [
    t('opps.sum.todo', { count: todo.length }),
    ...(follow.length ? [t('opps.sum.follow', { count: follow.length })] : []),
    fmtRun(run), t('opps.run.sources', { count: run.sources.length }),
    ...(run.geo?.reached ? [t(run.geo.reached >= 2 ? 'opps.geo.province' : 'opps.geo.near')] : []),
    ...(scenario === 'demo' ? [t('opps.run.fictitious')] : []),
  ].join(' · ') : null;
  const findBtn = !live
    ? <Btn v="primary" onClick={onSignIn}>{t('opps.signInSearch')}</Btn>
    : <Btn v={run ? 'secondary' : 'primary'} onClick={() => onFind()} disabled={inFlight || !!blockReason}>
        {inFlight ? <><Spinner /> {t('opps.searching')}</> : <><Search size={15} aria-hidden /> {run ? t('opps.searchMore') : t('opps.find')}</>}
      </Btn>;

  // ---------- states ----------
  const contactedHere = items.filter(o => SENT.includes(o.status)).length;
  // Nobody left to contact (and the search did not come back empty): follow-up board + ideas. Fetched once for both copies below.
  const doneCard = (
    <Card>
      <h2 className="flex items-center gap-2 text-[20px] font-bold"><CircleCheck size={20} className="text-primary" aria-hidden /> {t('opps.noqueue.title')}</h2>
      <p className="mt-1 text-[14px] text-ink2">{contactedHere > 0 ? t('opps.done.body', { count: contactedHere }) : t('opps.noqueue.body')}</p>
      <div className="mt-4 flex flex-wrap gap-2">
        {live && <Btn v="primary" onClick={() => onFind()} disabled={inFlight || !!blockReason}>{inFlight ? <Spinner /> : <Search size={15} aria-hidden />} {t('opps.searchMore')}</Btn>}
        {onOpenHome && <Btn onClick={onOpenHome}>{t('opps.noqueue.home')}</Btn>}
        {skippedList.length > 0 && <Btn v="ghost" onClick={openOthers}>{t('home.idea.skipped', { count: skippedList.length })}</Btn>}
      </div>
      {blockReason && <p className="mt-2 text-[12px] text-ink2">{blockReason}</p>}
    </Card>
  );
  const nOthers = others.length + skippedList.length;
  const zeroCard = zeroState && (
    <Card>
      <h2 className="text-[20px] font-bold">{t(`opps.zero.${zeroState}.title` as TKey)}</h2>
      <p className="mt-1 text-[14px] text-ink2">{t(`opps.zero.${zeroState}.body` as TKey, { city: searchCityOf(profile) })}</p>
      <p className="mt-2 text-[13px] text-ink2">{t('opps.zero.tips')}</p>
      <div className="mt-4 flex flex-wrap gap-2">
        {nOthers > 0 && <Btn onClick={openOthers}>{t('opps.zero.viewAll', { count: nOthers })}</Btn>}
        <Btn v="ghost" onClick={() => setUrlsOpen(v => !v)} aria-expanded={urlsOpen} aria-controls="opps-urls"><ClipboardPaste size={15} aria-hidden /> {t('opps.zero.paste')}</Btn>
      </div>
      {urlsOpen && (
        <div id="opps-urls" className="mt-4 border-t border-line pt-4">
          <label className="block text-[13px] font-semibold">{t('opps.urls.label')} <span className="font-normal text-ink2">{t('opps.urls.hint')}</span>
            <textarea rows={3} value={urls} onChange={e => setUrls(e.target.value)} placeholder={t('opps.urls.placeholder')} aria-invalid={(!!urls.trim() && !urlsOk) || undefined} className="mt-1 w-full rounded-xl border border-input bg-surface p-3 text-[14px] font-normal text-ink" />
          </label>
          {urls.trim() && !urlsOk && <p className="mt-1 text-[12px] text-err">{t('opps.urls.invalid')}</p>}
          {live ? <Btn className="mt-2" onClick={() => onFind(parsed)} disabled={!urlsOk || inFlight || !!blockReason}><Search size={15} aria-hidden /> {t('opps.urls.research')}</Btn> : <p className="mt-2 text-[12px] text-ink2">{t('opps.urls.signIn')}</p>}
          <p className="mt-1 text-[12px] text-ink2">{t('opps.urls.note')}</p>
        </div>
      )}
    </Card>
  );
  const emptyQueueCard = zeroCard || doneCard;
  /** Nobody left to contact and no search running: the board takes the whole page (no title, no side column). */
  const homeMode = !!run && !inFlight && queue.length === 0 && !ringF && !cityF && view !== 'others';

  const panel = view === 'others'
    ? <OthersList others={others} skipped={skippedList} focusKey={focusKey} onBack={back}
        onOpen={id => { setSelId(id); setView('person'); setFromOthers(true); setMobileOpen(true); setFocusKey(k => k + 1); }} />
    : person && run
      ? <PersonPanel key={person.id} o={person} you={profile} api={api} scenario={scenario} google={google} nSources={run.sources.length}
          pos={idx >= 0 ? { i: idx + 1, n: queue.length } : null}
          onPrev={idx > 0 ? () => go(-1) : undefined} onNext={idx >= 0 && idx < queue.length - 1 ? () => go(1) : undefined}
          onAdvance={advance} onUpdated={changed} onRemoved={removedOne} onNotice={say} onBack={back} focusKey={focusKey} />
      : queue.length === 0 ? (inFlight ? null : emptyQueueCard) : <Card><p className="text-[14px] text-ink2">{t('opps.panel.pick')}</p></Card>;

  return (
    <>
    <div>
      {homeMode ? <h1 id="opps-title" tabIndex={-1} className="sr-only outline-none">{t('opps.title')}</h1> : (
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 id="opps-title" tabIndex={-1} className="text-[22px] font-bold outline-none sm:text-[28px]">{t('opps.title')}</h1>
          {summary && <p className="mt-0.5 text-[13px] text-ink2">{summary}</p>}
          {live && rq && <p className="text-[13px] text-ink2">{t('opps.quota', { used: rq.day_used, count: rq.day_limit })}</p>}
        </div>
        <div className="flex flex-wrap gap-2">{findBtn}</div>
      </header>
      )}

      {live && blockReason && <p role="status" className="mt-3 rounded-xl bg-warnbg p-3 text-[14px] text-warn">{blockReason}</p>}
      {err && <p role="alert" className="mt-3 rounded-xl bg-errbg p-3 text-[14px] text-err">{err}</p>}
      {runError && <p role="alert" className="mt-3 rounded-xl bg-errbg p-3 text-[14px] text-err">{runError}{run ? ` ${t('opps.keptResults')}` : ''}</p>}

      {/* Avisos: flotante arriba en móvil (visible sobre la persona a pantalla completa), en línea en escritorio. No roban el foco. */}
      <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-4 top-[calc(env(safe-area-inset-top)+0.75rem)] z-50 lg:pointer-events-auto lg:static">
        {notice && (
          <div className="pointer-events-auto flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface2 p-3 text-[14px] text-ink shadow-soft lg:mt-3 lg:shadow-none">
            <span>{notice}</span>
            {skipped && <button type="button" onClick={() => undoSkip(skipped)} className="inline-flex min-h-11 items-center gap-1 rounded-lg px-2 font-semibold text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus"><Undo2 size={14} aria-hidden /> {t('opps.undo')}</button>}
          </div>
        )}
      </div>

      {!dash && !inFlight && <p className="mt-6 text-[14px] text-ink2">{t('opps.loading')}</p>}
      {inFlight && <SearchingPanel goal={profile.goal} city={searchCityOf(profile)} stage={runStage} />}
      {dash && !run && !inFlight && (
        <Card className="mt-4 text-center"><h2 className="text-[20px] font-bold">{t('opps.noqueue.title')}</h2><p className="mt-1 text-[14px] text-ink2">{t('opps.noqueue.body')}</p></Card>
      )}

      {run && (
        <>
          {run.status !== 'completed' && run.status !== 'running' && <p className="mt-3 rounded-xl bg-warnbg p-3 text-[13px] text-warn">{t('opps.run.incomplete', { code: run.error_code ? `: ${errText(t, run.error_code, run.error_code)}` : '' })}</p>}
          {homeMode ? <div className="mt-2">{emptyQueueCard}</div> : (
          <div className="mt-4 grid items-start gap-6 lg:grid-cols-[280px_minmax(0,1fr)] xl:grid-cols-[360px_minmax(0,1fr)]">
            <div className={`min-w-0 space-y-4 lg:sticky lg:top-4 lg:block lg:max-h-[calc(100dvh-2rem)] lg:overflow-y-auto lg:p-1 ${mobileOpen ? 'hidden' : ''}`}>
              {items.filter(x => isTodo(x) || isFollowDue(x)).length > 2 && (
                <div role="group" aria-label={t('opps.ringFilter')} className="flex flex-wrap gap-2">
                  {([0, 1, 2, 3] as const).map(r => (
                    <button key={r} type="button" aria-pressed={ringF === r} onClick={() => setRingF(r)} className={`inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 text-[13px] font-semibold ${ringF === r ? 'border-primary bg-tint text-primary' : 'border-line text-ink2'}`}>
                      {r > 0 && <span aria-hidden className="inline-block h-2 w-2 rounded-full" style={{ background: RING_COLOR[r as 1 | 2 | 3] }} />}{r === 0 ? t('opps.ringAll') : t(`ring.short.${r}` as TKey)}
                    </button>
                  ))}
                </div>
              )}
              {cities.length > 1 && (
                <div role="group" aria-label={t('opps.cityFilter')} className="flex flex-wrap gap-2">
                  {([['', t('opps.cityAll'), cities.reduce((n, [, c]) => n + c, 0)], ...cities.map(([c, n]) => [c, c, n] as const)] as const).map(([c, label, n]) => (
                    <button key={c || 'all'} type="button" aria-pressed={cityF === c} onClick={() => setCityF(c)} className={`min-h-9 rounded-full border px-3 text-[13px] font-semibold ${cityF === c ? 'border-primary bg-tint text-primary' : 'border-line text-ink2'}`}>{label} · {n}</button>
                  ))}
                </div>
              )}
              {(queue.length > 0 || nOthers > 0) && (
                <Queue follow={follow} todo={todo} selectedId={view === 'person' ? pid : null} onSelect={select}
                  others={others.length} skipped={skippedList.length} othersOpen={view === 'others'} onOthers={openOthers} />
              )}
              {queue.length === 0 && !inFlight && <div className="lg:hidden">{emptyQueueCard}</div>}
            </div>
            <div className={mobileOpen
              ? 'fixed inset-0 z-40 overflow-y-auto overscroll-contain bg-bg px-4 pt-[env(safe-area-inset-top)] lg:static lg:z-auto lg:min-w-0 lg:overflow-visible lg:bg-transparent lg:p-0'
              : 'hidden min-w-0 lg:block'}>
              {panel}
            </div>
          </div>
          )}
        </>
      )}
    </div>
    </>
  );
}
