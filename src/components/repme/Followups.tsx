'use client';
import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Copy, ExternalLink, Mail, MailCheck, MessageCircle, RefreshCw, Send, Sparkles, TriangleAlert } from 'lucide-react';
import { useT } from '@/i18n';
import type { TKey } from '@/i18n/dict';
import { errText } from '@/i18n/errors';
import type { RepmeApi } from '@/services/repme-api';
import type { ConversationItem } from '@/lib/followups';
import type { FollowupRowView, FollowupsView, FollowState, WaViewUi } from '@/types/ui';
import { defaultTab, normalizeWaNumber, displayWa, waHref } from '@/lib/wa-reply';
import { ageOf, groupFollowups, shouldAutoReview } from '@/lib/followups';
import { Avatar, Btn, Card, Chip, Spinner } from './ui';

const TONE: Record<FollowState, 'amber' | 'red' | 'mint' | 'gray'> = { needs_reply: 'amber', meeting: 'mint', bounced: 'red', follow_up: 'gray', close: 'amber', waiting: 'gray' };
const ageText = (t: ReturnType<typeof useT>, iso: string | null | undefined, key: 'fu.ago' | 'fu.replied') => { const a = ageOf(iso); return a ? t(key, { n: a.n, u: t(`fu.unit.${a.unit}` as TKey) }) : ''; };

/** "Seguimientos": people RepMe emailed where something is missing. The agent reads only the threads RepMe sent; every send needs the owner's click. */
export function Followups({ api, onCountChange }: { api: RepmeApi; onCountChange?: (n: number) => void }) {
  const t = useT();
  const [view, setView] = useState<FollowupsView | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [reviewing, setReviewing] = useState(false);
  const [cals, setCals] = useState<string[]>([]);
  const [calErr, setCalErr] = useState<string | null>(null);
  const [speed, setSpeed] = useState<{ h: number; n: number } | null>(null);
  const alive = useRef(true);
  const top = useRef<HTMLHeadingElement>(null);

  const load = useCallback(async () => {
    const r = await api.getFollowups();
    if (!alive.current) return null;
    if (r.ok) { setView(r.data); setErr(null); onCountChange?.(r.data.rows.filter(x => x.state === 'needs_reply').length); return r.data; }
    setErr(errText(t, r.code, r.message)); return null;
  }, [api, t]);

  const review = useCallback(async () => {
    setReviewing(true); setInfo(null); setErr(null);
    const r = await api.followupAction({ action: 'review' });
    if (!alive.current) return;
    if (r.ok) {
      const d = r.data as { errors?: number; drafted?: number; calendar?: { calendars: string[]; confirmed: { name: string; at: string }[]; ambiguous: number; error?: string } };
      const c = d.calendar; setCals(c?.calendars ?? []); setCalErr(c?.error ?? null);
      if (c?.confirmed.length) setInfo(c.confirmed.map(m => t('fu.cal.confirmed', { name: m.name, when: new Date(m.at).toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) })).join(' '));
      else if (d.drafted) setInfo(t('fu.autoDrafted', { count: d.drafted })); else if (d.errors) setInfo(t('fu.reviewedErrors', { e: d.errors }).trim());
    }
    else setErr(errText(t, r.code, r.message));
    await load();
    if (alive.current) setReviewing(false);
  }, [api, load, t]);

  // Opening the view: show the list at once, then check Gmail (only if the read permission is there).
  useEffect(() => {
    alive.current = true;
    api.getFollowupCounts().then(c => { if (alive.current && c.ok && c.data.answer_median_h !== null) setSpeed({ h: c.data.answer_median_h, n: c.data.answer_n }); });
    (async () => { const v = await load(); if (v?.gmail.connected && v.gmail.can_read && !v.gmail.needs_reconnect && !v.migration_pending && shouldAutoReview(v.last_checked_at)) await review(); })();
    return () => { alive.current = false; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- once on open

  const connect = async () => {
    const r = await api.connectGoogle({ returnTo: 'followups' });
    if (!r.ok) { setErr(errText(t, r.code, r.message)); return; }
    window.location.assign(r.data.authUrl);
  };
  const g = view?.gmail;
  const la = ageOf(view?.last_checked_at);
  const lastAge = la ? `${la.n} ${t(`fu.unit.${la.unit}` as TKey)}` : '';

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 ref={top} tabIndex={-1} className="flex items-center gap-2 text-[22px] font-bold outline-none sm:text-[28px]"><MailCheck size={24} aria-hidden /> {t('fu.title')}</h1>
        <div className="flex items-center gap-3">
          <span className="text-[12px] text-ink3">{reviewing ? t('fu.reviewing') : lastAge ? t('fu.updated', { a: lastAge }) : ''}</span>
        <Btn onClick={review} disabled={reviewing}>{reviewing ? <><Spinner /> {t('fu.reviewing')}</> : <><RefreshCw size={16} aria-hidden /> {t('fu.review')}</>}</Btn>
        </div>
      </div>
      <p className="mt-1 max-w-2xl text-[14px] text-ink2">{t('fu.intro')}</p>
      <div role="status" aria-live="polite">{info && <p className="mt-3 rounded-xl bg-tint p-3 text-[14px] text-primary">{info}</p>}</div>
      {err && <p role="alert" className="mt-3 rounded-xl bg-errbg p-3 text-[14px] text-err">{err}</p>}
      {g && g.connected && g.can_read && !g.needs_reconnect && !g.can_calendar && (
        <div className="mt-3 flex max-w-2xl flex-wrap items-center justify-between gap-3 rounded-xl bg-neutral p-4 text-[14px] text-ink2">
          <div><p className="font-semibold text-ink">{t('fu.cal.title')}</p><p className="mt-1">{t('fu.cal.body')}</p></div>
          <Btn onClick={connect}>{t('fu.connect')}</Btn>
        </div>
      )}
      {calErr && <p className="mt-3 rounded-xl bg-warnbg p-3 text-[14px] text-warn">{t(`fu.cal.err.${calErr === 'CALENDAR_API_DISABLED' || calErr === 'CALENDAR_SCOPE' ? calErr : 'CALENDAR_FAILED'}` as TKey)}</p>}
      {speed && <p className="mt-1 text-[12px] text-ink3">{t('fu.speed', { h: speed.h, n: speed.n })}{speed.n < 5 ? ` ${t('fu.speed.few')}` : ''}</p>}
      {cals.length > 0 && <p className="mt-2 text-[12px] text-ink3">{t('fu.cal.reading', { list: cals.join(', ') })}</p>}
      {view?.migration_pending && <p className="mt-3 rounded-xl bg-warnbg p-3 text-[14px] text-warn">{t('fu.migration')}</p>}
      {!view?.migration_pending && view?.wa_migration_pending && <p className="mt-3 rounded-xl bg-warnbg p-3 text-[13px] text-warn">{t('fu.waMigration')}</p>}
      {g && !g.connected && <p className="mt-3 rounded-xl bg-neutral p-3 text-[14px] text-ink2">{t('fu.notConnected')}</p>}
      {g && g.connected && (!g.can_read || g.needs_reconnect) && (
        <div role="alert" className="mt-3 flex max-w-2xl flex-wrap items-center justify-between gap-3 rounded-xl bg-warnbg p-4 text-[14px] text-warn">
          <div><p className="flex items-center gap-2 font-semibold"><TriangleAlert size={16} aria-hidden /> {t('fu.noRead.title')}</p><p className="mt-1">{g.needs_reconnect ? t('fu.reauth.body') : t('fu.noRead.body')}</p></div>
          <Btn v="primary" onClick={connect}>{t('fu.connect')}</Btn>
        </div>
      )}
      {!view && !err ? <p className="mt-6 text-ink2">{t('fu.loading')}</p>
        : view && !view.rows.length ? <p className="mt-6 rounded-xl bg-neutral p-4 text-[14px] text-ink2">{t('fu.empty')}</p>
        : <div className="mt-5 grid gap-6">{groupFollowups(view?.rows ?? []).map(gp => {
            const list = <ul className="grid gap-3">{gp.rows.map(r => <li key={r.opportunity_id}><FollowCard row={r} api={api} onChange={async () => { await load(); top.current?.focus(); }} setInfo={setInfo} /></li>)}</ul>;
            return gp.state === 'waiting'
              ? <details key={gp.state}><summary className="cursor-pointer text-[14px] font-bold text-ink2">{t('fu.sec.waiting')} ({gp.rows.length})</summary><div className="mt-3">{list}</div></details>
              : <section key={gp.state} aria-label={t(`fu.sec.${gp.state}` as TKey)}><h2 className="mb-2 text-[14px] font-bold uppercase tracking-wide text-ink2">{t(`fu.sec.${gp.state}` as TKey)} ({gp.rows.length})</h2>{list}</section>;
          })}</div>}
    </div>
  );
}

type ThreadData = { messages: ConversationItem[]; wa: WaViewUi | null };

function FollowCard({ row: r, api, onChange, setInfo }: { row: FollowupRowView; api: RepmeApi; onChange: () => Promise<unknown>; setInfo: (s: string | null) => void }) {
  const t = useT();
  const [busy, setBusy] = useState<null | 'draft' | 'send' | 'dismiss' | 'meeting'>(null);
  const [err, setErr] = useState<string | null>(null);
  const [subject, setSubject] = useState(r.draft?.subject ?? '');
  const [body, setBody] = useState(r.draft?.body ?? '');
  const ver = r.draft?.version ?? 0;
  const ta = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { const el = ta.current; if (el) { el.style.height = 'auto'; el.style.height = `${el.scrollHeight + 4}px`; } }, [body, r.draft?.version]);
  useEffect(() => { setSubject(r.draft?.subject ?? ''); setBody(r.draft?.body ?? ''); }, [r.draft?.version]); // eslint-disable-line react-hooks/exhaustive-deps -- reset only when the server draft changes
  const who = [r.role, r.organization].filter(Boolean).join(' · ');
  const when = r.state === 'needs_reply' ? ageText(t, r.received_at, 'fu.replied') : r.days_since === null ? '' : r.days_since === 0 ? t('fu.sentToday') : t('fu.sent', { n: r.days_since });
  const fail = (c: string, m: string) => { setErr(errText(t, c, m)); setBusy(null); };
  const active = r.state === 'needs_reply' || r.state === 'meeting';

  // The Gmail thread, read ONCE per card and shared by "Ver conversación" and the WhatsApp tab (nothing is stored).
  const [thread, setThread] = useState<ThreadData | null>(null);
  const [threadBusy, setThreadBusy] = useState(false);
  const [threadErr, setThreadErr] = useState<string | null>(null);
  const threadOnce = useRef<Promise<void> | null>(null);
  const loadThread = useCallback(() => {
    if (!threadOnce.current) threadOnce.current = (async () => {
      setThreadBusy(true); setThreadErr(null);
      const x = await api.followupAction({ action: 'thread', opportunity_id: r.opportunity_id });
      if (x.ok) setThread(x.data as ThreadData); else { setThreadErr(errText(t, x.code, x.message)); threadOnce.current = null; }
      setThreadBusy(false);
    })();
    return threadOnce.current;
  }, [api, r.opportunity_id, t]);
  // No number precalculated (old row, migration 030 missing, number in an earlier message): look for it in the whole conversation once.
  useEffect(() => { if (active && !r.wa && r.gmail_url) void loadThread(); }, []); // eslint-disable-line react-hooks/exhaustive-deps -- once on open

  const wa = thread?.wa ?? r.wa;
  const [tabPick, setTabPick] = useState<'email' | 'wa' | null>(null);
  const tab = wa ? tabPick ?? defaultTab(wa) : 'email';
  const [waActed, setWaActed] = useState(false);
  // The WhatsApp tab refines its message with the whole conversation (once).
  useEffect(() => { if (active && wa && tab === 'wa' && r.gmail_url) void loadThread(); }, [tab, !!wa]); // eslint-disable-line react-hooks/exhaustive-deps

  const draft = async () => {
    setBusy('draft'); setErr(null);
    const x = await api.followupAction({ action: 'draft', opportunity_id: r.opportunity_id });
    if (!x.ok) return fail(x.code, x.message);
    await onChange(); setBusy(null);
  };
  /** The click on this button IS the approval: save the (possibly edited) text, then send what is stored. */
  const approve = async () => {
    setBusy('send'); setErr(null); setInfo(null);
    let version = ver;
    if (body !== r.draft?.body || subject !== r.draft?.subject) {
      const e = await api.followupAction({ action: 'edit', opportunity_id: r.opportunity_id, subject, body });
      if (!e.ok) return fail(e.code, e.message);
      version = ver + 1;
    }
    const s = await api.followupAction({ action: 'send', opportunity_id: r.opportunity_id, expected_version: version });
    if (!s.ok) return fail(s.code, s.message);
    const st = (s.data as { status?: string }).status;
    setInfo(t(st === 'closed' ? 'fu.draft.sentClosed' : st === 'meeting_proposed' ? 'fu.draft.sentMeeting' : 'fu.draft.sent'));
    await onChange(); setBusy(null);
  };
  const confirmMeeting = async () => {
    setBusy('meeting'); setErr(null);
    const x = await api.followupAction({ action: 'confirm_meeting', opportunity_id: r.opportunity_id });
    if (!x.ok) return fail(x.code, x.message);
    setInfo(t('fu.meeting.done', { name: r.full_name })); await onChange(); setBusy(null);
  };
  const dismiss = async (close: boolean, answeredElsewhere = false) => {
    setBusy('dismiss'); setErr(null);
    const x = await api.followupAction({ action: 'dismiss', opportunity_id: r.opportunity_id, close, ...(answeredElsewhere ? { answered_elsewhere: true } : {}) });
    if (!x.ok) return fail(x.code, x.message);
    await onChange(); setBusy(null);
  };
  const note = r.state === 'bounced' ? t('fu.note.bounced') : r.state === 'meeting' ? t('fu.note.meeting', { n: r.days_since ?? 0 }) : r.state === 'follow_up' ? t('fu.note.follow_up', { n: r.days_since ?? 0 }) : r.state === 'close' ? t('fu.note.close', { n: r.days_since ?? 0 }) : r.state === 'waiting' ? (r.auto_reply ? t('fu.autoReply') : t('fu.note.waiting')) : '';
  const hasLink = !!r.meeting_link && body.includes(r.meeting_link);
  const tabsId = `fu-${r.opportunity_id}`;
  const waPanel = wa ? <WaPanel key={r.opportunity_id} wa={wa} refining={threadBusy} busy={!!busy} onActed={() => setWaActed(true)} onDone={() => dismiss(false, true)} onOpen={n => { void api.followupAction({ action: 'whatsapp_opened', opportunity_id: r.opportunity_id, number: n }); }} /> : null;

  const emailPanel = r.state === 'needs_reply' ? (
    <div className="mt-3">
      {wa && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-tint p-3 text-[13px] text-primary">
          <span className="flex items-center gap-2 font-semibold"><MessageCircle size={16} aria-hidden /> {t('fu.email.waHint')}</span>
          <Btn onClick={() => { setTabPick('wa'); document.getElementById(`${tabsId}-tab-wa`)?.focus(); }}>{t('fu.email.waGo')}</Btn>
        </div>
      )}
      {!r.draft ? (
        <div className="flex flex-wrap items-center gap-2">
          <Btn v={wa ? 'secondary' : 'primary'} onClick={draft} disabled={!!busy || !r.can_draft}>{busy === 'draft' ? <><Spinner /> {t('fu.draft.busy')}</> : <><Sparkles size={16} aria-hidden /> {t('fu.draft.btn')}</>}</Btn>
          {r.classification && <p className="text-[13px] text-ink2">{t('fu.draft.none')}</p>}
        </div>
      ) : (
        <div className="rounded-xl border border-line p-3">
          <p className="text-[13px] font-semibold">{t('fu.draft.title')}</p>
          <p className="text-[12px] text-ink2">{t('fu.draft.hint')}</p>
          {r.classification === 'declines' && <p className="mt-1 text-[12px] text-ink2">{t('fu.declines.hint')}</p>}
          <label className="mt-2 block text-[12px] font-semibold text-ink2">{t('fu.draft.subject')}
            <input className="mt-1 w-full rounded-lg border border-input bg-surface px-3 py-2 text-[14px] font-normal text-ink" value={subject} onChange={e => setSubject(e.target.value)} maxLength={200} disabled={!!busy} />
          </label>
          <textarea ref={ta} aria-label={t('fu.draft.title')} className="rm-grow mt-2 min-h-48 w-full resize-y rounded-lg border border-input bg-surface px-3 py-2 text-[14px] text-ink" value={body} onChange={e => setBody(e.target.value)} maxLength={4000} disabled={!!busy} />
          {r.wants_meeting && r.classification !== 'declines' && <p className="mt-1 text-[12px] text-ink2">{hasLink ? t('fu.draft.link', { url: r.meeting_link ?? '' }) + ` (${t(`fu.link.${r.link_kind}` as TKey)})` + (r.alt_link && body.includes(r.alt_link) ? ` · ${r.alt_link} (${t('fu.link.remote')})` : '') : r.meeting_link || r.link_off || wa ? '' : t('fu.draft.noLink')}</p>}
          <div className="mt-3 flex flex-wrap gap-2">
            <Btn v={wa ? 'secondary' : 'primary'} onClick={approve} disabled={!!busy || !body.trim() || !subject.trim()}>{busy === 'send' ? <><Spinner /> {t('fu.draft.sending')}</> : <><Send size={16} aria-hidden /> {t('fu.draft.approve')}</>}</Btn>
            <Btn onClick={draft} disabled={!!busy}>{busy === 'draft' ? <><Spinner /> {t('fu.draft.busy')}</> : t('fu.draft.rewrite')}</Btn>
          </div>
        </div>
      )}
    </div>
  ) : null;

  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 items-start gap-3">
          <Avatar name={r.full_name} url={r.photo_url} oid={r.opportunity_id} size={40} />
          <div className="min-w-0">
            <h3 className="text-[16px] font-bold">{r.full_name}</h3>
            {(who || r.place) && <p className="text-[13px] text-ink2">{[who, r.place].filter(Boolean).join(' · ')}</p>}
            {r.why && r.state === 'needs_reply' && <p className="mt-1 max-w-2xl text-[13px] text-ink3">{r.why}</p>}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {r.classification && r.state === 'needs_reply' && <Chip>{t(`fu.class.${r.classification}` as TKey)}</Chip>}
          {!r.classification && r.suggested && r.state === 'needs_reply' && <Chip><span title={t('fu.suggested.hint')}>{t(`fu.class.${r.suggested}` as TKey)}?</span></Chip>}
          <Chip tone={TONE[r.state]}>{t(`fu.state.${r.state}` as TKey)}</Chip>
        </div>
      </div>
      {when && <p className="mt-1 text-[12px] text-ink3">{when}{r.sent_to ? ` · ${r.sent_to}` : ''}</p>}
      {r.snippet && r.state === 'needs_reply' && (
        <blockquote className="mt-3 rounded-xl border-l-4 border-primary bg-neutral p-3 text-[14px]"><span className="block text-[12px] font-semibold text-ink2">{t('fu.theySaid')}{r.from_name ? ` · ${r.from_name}` : ''}</span>{r.snippet}</blockquote>
      )}
      {active && !!r.gmail_url && <Thread items={thread?.messages ?? null} busy={threadBusy} err={threadErr} onOpen={loadThread} />}
      {active && !wa && threadBusy && <p role="status" className="mt-2 flex items-center gap-2 text-[13px] text-ink2"><Spinner /> {t('fu.wa.searching')}</p>}
      {note && <p className="mt-2 text-[13px] text-ink2">{note}</p>}
      {(r.state === 'follow_up' || r.state === 'close') && <FollowUpBox row={r} api={api} onChange={onChange} setInfo={setInfo} />}
      {err && <p role="alert" className="mt-2 rounded-xl bg-errbg p-2 text-[13px] text-err">{err}</p>}

      {r.state === 'needs_reply' && wa ? (
        <div className="mt-3">
          <Tabs id={tabsId} label={t('fu.tabs.label')} value={tab} onChange={setTabPick} items={[
            { key: 'wa', label: <><MessageCircle size={16} aria-hidden /> {t('fu.tab.wa')}</> },
            { key: 'email', label: <><Mail size={16} aria-hidden /> {t('fu.tab.email')}</> },
          ]} />
          {/* Both panels stay mounted (hidden) so an edited message or draft is not lost when switching tabs. */}
          <div role="tabpanel" id={`${tabsId}-panel-wa`} aria-labelledby={`${tabsId}-tab-wa`} hidden={tab !== 'wa'}>{waPanel}</div>
          <div role="tabpanel" id={`${tabsId}-panel-email`} aria-labelledby={`${tabsId}-tab-email`} hidden={tab !== 'email'}>{emailPanel}</div>
        </div>
      ) : r.state === 'needs_reply' ? emailPanel : r.state === 'meeting' && waPanel}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {r.state === 'meeting' && <Btn v="primary" onClick={confirmMeeting} disabled={!!busy}>{busy === 'meeting' ? <Spinner /> : null} {t('fu.meeting.confirm')}</Btn>}
        {(r.state === 'needs_reply' || r.state === 'meeting' || r.state === 'close' || r.state === 'follow_up') && <Btn v="ghost" onClick={() => dismiss(true)} disabled={!!busy}>{t('fu.close.btn')}</Btn>}
        {r.state === 'needs_reply' && !(waActed && tab === 'wa') && <Btn v="ghost" onClick={() => dismiss(false, true)} disabled={!!busy}>{t('fu.answeredElsewhere')}</Btn>}
        {r.state === 'bounced' && <Btn v="ghost" onClick={() => dismiss(false)} disabled={!!busy}>{t('fu.discard')}</Btn>}
        {r.gmail_url && <a href={r.gmail_url} target="_blank" rel="noopener noreferrer" className="ml-auto inline-flex min-h-11 items-center gap-1 text-[13px] font-semibold text-primary underline-offset-2 hover:underline"><ExternalLink size={14} aria-hidden /> {t('fu.openGmail')}</a>}
      </div>
    </Card>
  );
}

/** Accessible tabs (WAI-ARIA): arrows, Home and End move and select; only the selected tab is in the Tab order. */
function Tabs<K extends string>({ id, label, value, onChange, items }: { id: string; label: string; value: K; onChange: (k: K) => void; items: { key: K; label: ReactNode }[] }) {
  const onKey = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const n = items.length;
    const j = e.key === 'ArrowRight' ? (i + 1) % n : e.key === 'ArrowLeft' ? (i - 1 + n) % n : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : -1;
    if (j < 0) return;
    e.preventDefault(); onChange(items[j].key); document.getElementById(`${id}-tab-${items[j].key}`)?.focus();
  };
  return (
    <div role="tablist" aria-label={label} className="grid grid-cols-2 gap-1 rounded-xl bg-neutral p-1">
      {items.map((it, i) => {
        const sel = it.key === value;
        return <button key={it.key} type="button" role="tab" id={`${id}-tab-${it.key}`} aria-selected={sel} aria-controls={`${id}-panel-${it.key}`} tabIndex={sel ? 0 : -1} onClick={() => onChange(it.key)} onKeyDown={e => onKey(e, i)}
          className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-3 text-[14px] font-semibold transition ${sel ? 'bg-surface text-ink shadow-sm' : 'text-ink2 hover:text-ink'}`}>{it.label}</button>;
      })}
    </div>
  );
}

/** The conversation of the thread, read from Gmail on demand (nothing is stored). The card loads it once and shares it with the WhatsApp tab. */
function Thread({ items, busy, err, onOpen }: { items: ConversationItem[] | null; busy: boolean; err: string | null; onOpen: () => Promise<void> }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const toggle = () => { const next = !open; setOpen(next); if (next && !items) void onOpen(); };
  return (
    <div className="mt-2">
      <button type="button" onClick={toggle} aria-expanded={open} className="inline-flex min-h-11 items-center gap-1 text-[13px] font-semibold text-primary">{open ? t('fu.thread.hide') : t('fu.thread.show')}</button>
      {open && (
        <div className="mt-1 max-h-96 overflow-y-auto rounded-xl border border-line p-3" aria-busy={busy}>
          {busy && <p className="flex items-center gap-2 text-[13px] text-ink2"><Spinner /> {t('fu.thread.loading')}</p>}
          {err && <p role="alert" className="text-[13px] text-err">{err}</p>}
          <ol className="grid gap-3">{(items ?? []).map(m => (
            <li key={m.id} className={m.fromMe ? 'border-l-4 border-line pl-3' : 'border-l-4 border-primary pl-3'}>
              <p className="text-[12px] font-semibold text-ink2">{m.fromMe ? t('fu.thread.yours') : `${t('fu.thread.theirs')}${m.name ? ` · ${m.name}` : ''}`} · {new Date(m.at).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</p>
              <p className="mt-1 whitespace-pre-wrap text-[14px]">{m.text}</p>
            </li>))}</ol>
        </div>
      )}
    </div>
  );
}

/** Day-7 follow-up / day-14 close: a short fixed text (no AI), editable, sent in the same thread only when the owner taps the button. */
function FollowUpBox({ row: r, api, onChange, setInfo }: { row: FollowupRowView; api: RepmeApi; onChange: () => Promise<unknown>; setInfo: (s: string | null) => void }) {
  const t = useT();
  const kind = r.state === 'close' ? 'close' : 'follow_up';
  const [busy, setBusy] = useState<null | 'prep' | 'send' | 'snooze'>(null);
  const [err, setErr] = useState<string | null>(null);
  const [draft, setDraft] = useState<{ subject: string; body: string } | null>(null);
  const fail = (c: string, m: string) => { setErr(errText(t, c, m)); setBusy(null); };
  const prepare = async () => {
    setBusy('prep'); setErr(null);
    const x = await api.followupAction({ action: 'followup_prepare', opportunity_id: r.opportunity_id, kind });
    if (!x.ok) return fail(x.code, x.message);
    setDraft(x.data as { subject: string; body: string }); setBusy(null);
  };
  const send = async () => {
    if (!draft) return;
    setBusy('send'); setErr(null);
    const x = await api.followupAction({ action: 'followup_send', opportunity_id: r.opportunity_id, kind, subject: draft.subject, body: draft.body });
    if (!x.ok) return fail(x.code, x.message);
    setInfo(t(kind === 'close' ? 'fu.fu.sentClose' : 'fu.fu.sent', { name: r.full_name })); setDraft(null); await onChange(); setBusy(null);
  };
  const snooze = async () => {
    setBusy('snooze'); setErr(null);
    const x = await api.followupAction({ action: 'postpone', opportunity_id: r.opportunity_id });
    if (!x.ok) return fail(x.code, x.message);
    setInfo(t('fu.fu.snoozed', { name: r.full_name })); await onChange(); setBusy(null);
  };
  return (
    <div className="mt-3">
      {err && <p role="alert" className="mb-2 rounded-xl bg-errbg p-2 text-[13px] text-err">{err}</p>}
      {!draft ? (
        <div className="flex flex-wrap items-center gap-2">
          <Btn v="primary" onClick={prepare} disabled={!!busy}>{busy === 'prep' ? <Spinner /> : null} {t(kind === 'close' ? 'fu.fu.prepClose' : 'fu.fu.prep')}</Btn>
          <Btn onClick={snooze} disabled={!!busy}>{busy === 'snooze' ? <Spinner /> : null} {t('fu.fu.snooze')}</Btn>
        </div>
      ) : (
        <div className="rounded-xl border border-line p-3">
          <p className="text-[13px] font-semibold">{t(kind === 'close' ? 'fu.fu.titleClose' : 'fu.fu.title')}</p>
          <p className="text-[12px] text-ink2">{t('fu.draft.hint')}</p>
          <label className="mt-2 block text-[12px] font-semibold text-ink2">{t('fu.draft.subject')}
            <input className="mt-1 w-full rounded-lg border border-input bg-surface px-3 py-2 text-[14px] font-normal text-ink" value={draft.subject} onChange={e => setDraft({ ...draft, subject: e.target.value })} maxLength={200} disabled={!!busy} />
          </label>
          <textarea aria-label={t('fu.fu.title')} className="rm-grow mt-2 min-h-40 w-full resize-y rounded-lg border border-input bg-surface px-3 py-2 text-[14px] text-ink" value={draft.body} onChange={e => setDraft({ ...draft, body: e.target.value })} maxLength={4000} disabled={!!busy} />
          {kind === 'close' && <p className="mt-1 text-[12px] text-ink2">{t('fu.fu.closeHint')}</p>}
          <div className="mt-3 flex flex-wrap gap-2">
            <Btn v="primary" onClick={send} disabled={!!busy || !draft.body.trim() || !draft.subject.trim()}>{busy === 'send' ? <><Spinner /> {t('fu.draft.sending')}</> : <><Send size={16} aria-hidden /> {t('fu.draft.approve')}</>}</Btn>
            <Btn onClick={() => setDraft(null)} disabled={!!busy}>{t('fu.fu.cancel')}</Btn>
          </div>
        </div>
      )}
    </div>
  );
}

/** WhatsApp que la persona dejó escrito en el hilo: el dueño verifica el número, edita el mensaje, abre WhatsApp (o lo copia) y él toca enviar. Nada sale solo. */
function WaPanel({ wa, refining, busy, onActed, onDone, onOpen }: { wa: WaViewUi; refining: boolean; busy: boolean; onActed: () => void; onDone: () => void; onOpen: (n: string) => void }) {
  const t = useT();
  const [pick, setPick] = useState<string | null>(wa.confident ? wa.candidates[0]?.number ?? null : null);
  useEffect(() => { if (!pick && wa.confident) setPick(wa.candidates[0]?.number ?? null); }, [wa]); // eslint-disable-line react-hooks/exhaustive-deps -- a better list arrived from the thread
  const [manual, setManual] = useState(''); const [manualNum, setManualNum] = useState<string | null>(null); const [bad, setBad] = useState(false);
  const [msg, setMsg] = useState(wa.text ?? '');
  const edited = useRef(false);
  const msgRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { if (!edited.current) setMsg(wa.text ?? ''); }, [wa.text]);
  const [acted, setActed] = useState(false);
  const [copy, setCopy] = useState<null | 'ok' | 'fail'>(null);
  const number = manualNum ?? pick;
  const chosen = wa.candidates.find(c => c.number === number);
  const usable = !!number && chosen?.landline !== true;
  const href = usable && msg.trim() ? waHref(number!, msg) : null;
  const useManual = () => { const n = normalizeWaNumber(manual, wa.cc); if (n.ok) { setManualNum(n.number); setBad(false); } else setBad(true); };
  const many = wa.candidates.length > 1;
  const act = () => { setActed(true); onActed(); };
  const doCopy = async () => {
    try { await navigator.clipboard.writeText(msg.trim()); setCopy('ok'); act(); return; } catch { /* old browsers / no permission: fall back below */ }
    const el = msgRef.current;
    if (el) { el.focus(); el.select(); if (document.execCommand('copy')) { setCopy('ok'); act(); return; } }
    setCopy('fail');
  };
  return (
    <div className="mt-3 grid gap-3">
      <div>
        <p className="flex items-center gap-2 text-[13px] font-semibold"><MessageCircle size={16} aria-hidden /> {t('fu.wa.title')}</p>
        <p className="text-[12px] text-ink2">{t('fu.wa.verify')}</p>
      </div>
      {wa.needs_area && !manualNum && (
        <div>
          <p className="text-[13px] text-ink2">{t('fu.wa.area', { excerpt: wa.needs_area })}</p>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <input aria-label={t('fu.wa.areaField')} inputMode="tel" className="w-full rounded-lg border border-input bg-surface px-3 py-2 text-[14px] text-ink sm:w-56" value={manual} onChange={e => setManual(e.target.value)} maxLength={30} />
            <Btn onClick={useManual} disabled={!manual.trim()}>{t('fu.wa.areaBtn')}</Btn>
          </div>
          {bad && <p role="alert" className="mt-1 text-[12px] text-err">{t('fu.wa.areaBad')}</p>}
        </div>
      )}
      {(wa.candidates.length > 0 || manualNum) && (
        <fieldset>
          <legend className="text-[12px] font-semibold text-ink2">{many ? t('fu.wa.pick') : t('fu.wa.number')}</legend>
          <ul className="mt-1 grid gap-2">{wa.candidates.map(c => (
            <li key={c.number} className="rounded-lg bg-neutral p-2 text-[13px]">
              <label className="flex items-start gap-2">
                {many && <input type="radio" name={`wa-number-${wa.candidates[0].number}`} className="mt-1 h-4 w-4" checked={number === c.number} onChange={() => { setPick(c.number); setManualNum(null); }} disabled={c.landline} />}
                <span><span className="text-[15px] font-semibold">{c.display}</span>{c.landline && <span className="ml-2 text-warn">{t('fu.wa.landline')}</span>}<span className="mt-0.5 block text-ink3">{t('fu.wa.said')} “{c.excerpt}”</span></span>
              </label>
            </li>))}
            {manualNum && <li className="rounded-lg bg-neutral p-2 text-[15px] font-semibold">{displayWa(manualNum)}</li>}
          </ul>
        </fieldset>
      )}
      {wa.text === null && <p className="text-[12px] text-ink2">{t('fu.wa.noText')}</p>}
      <label className="block text-[12px] font-semibold text-ink2">{t('fu.wa.msg')}
        <textarea ref={msgRef} className="rm-grow mt-1 min-h-28 w-full resize-y rounded-lg border border-input bg-surface px-3 py-2 text-[14px] font-normal text-ink" value={msg} onChange={e => { edited.current = true; setMsg(e.target.value); }} maxLength={1000} disabled={busy} />
      </label>
      {refining && <p role="status" className="flex items-center gap-2 text-[12px] text-ink2"><Spinner /> {t('fu.wa.refining')}</p>}
      {msg.trim() && (
        <div aria-label={t('fu.wa.preview')} role="group">
          <p className="text-[12px] font-semibold text-ink2">{t('fu.wa.preview')}</p>
          <div className="mt-1 rounded-xl bg-[#efeae2] p-3">
            <p className="ml-auto w-fit max-w-[85%] whitespace-pre-wrap rounded-lg rounded-tr-none bg-[#d9fdd3] px-3 py-2 text-[14px] leading-snug text-[#111b21] shadow-sm">{msg.trim()}</p>
          </div>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {href
          ? <a href={href} target="_blank" rel="noopener noreferrer" onClick={() => { act(); if (number) onOpen(number); }} className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 text-[14px] font-semibold text-onprimary hover:bg-primaryhover sm:w-auto"><MessageCircle size={16} aria-hidden /> {t('fu.wa.open')}</a>
          : <Btn v="primary" disabled className="w-full sm:w-auto"><MessageCircle size={16} aria-hidden /> {t('fu.wa.open')}</Btn>}
        <Btn onClick={doCopy} disabled={!msg.trim()} className="w-full sm:w-auto"><Copy size={16} aria-hidden /> {t('fu.wa.copy')}</Btn>
      </div>
      {!href && <p className="text-[12px] text-ink2">{!usable ? t('fu.wa.pickFirst') : t('fu.wa.empty')}</p>}
      <div role="status" aria-live="polite">{copy && <p className={`text-[12px] ${copy === 'ok' ? 'text-primary' : 'text-err'}`}>{t(copy === 'ok' ? 'fu.wa.copied' : 'fu.wa.copyFail')}</p>}</div>
      <p className="text-[12px] text-ink3">{t('fu.wa.nothingSent')}</p>
      {acted && <p className="flex flex-wrap items-center gap-2 rounded-xl bg-tint p-3 text-[13px] text-ink2">{t('fu.wa.asked')} <Btn v="primary" onClick={onDone} disabled={busy}>{t('fu.wa.done')}</Btn></p>}
    </div>
  );
}
