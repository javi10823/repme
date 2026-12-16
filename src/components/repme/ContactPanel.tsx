'use client';
import { isGenericEmail, needsOffSiteAck } from '@/lib/contact-points';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { CalendarDays, Check, Copy, ExternalLink, FileText, Globe, Link2, Mail, MessageCircle, Phone, SearchX, Send, Sparkles } from 'lucide-react';
import { checkDraft, type MeetCtx } from '@/lib/style';
import { useI18n } from '@/i18n';
import { errText } from '@/i18n/errors';
import type { TKey } from '@/i18n/dict';
import type { GoogleStatus, OpportunityView, Scenario } from '@/types/ui';
import type { RepmeApi } from '@/services/repme-api';
import { Btn, Chip, Spinner } from './ui';
import { RefreshContacts } from './RefreshContacts';
import { PLACEHOLDER, confetti, firstName, uuid, words } from './util';
import {
  actionFor, buildMailto, buildWaLink, deriveChannels, followUpDate, hasUrl, isLocked, limitFor, shortUrl, styleChannel, trimNote,
  type ChannelKind, type DerivedChannel,
} from './channelActions';

type Props = { o: OpportunityView; api: RepmeApi; scenario: Scenario; google: GoogleStatus | null; /** The user's home city: an in-person coffee is only proposed to people who live there. */ homeCity?: string; onUpdated: (o: OpportunityView) => void; onNext?: () => void };
type Busy = null | 'primary' | 'copy' | 'skip' | 'send' | 'sent' | 'reload' | 'regen';

const ICON: Record<ChannelKind, typeof Mail> = {
  email: Mail, whatsapp: MessageCircle, phone: Phone, website: Globe, contact_form: FileText, linkedin: Link2,
  github: Link2, x: Link2, instagram: Link2, calendar: CalendarDays, other: Link2,
};
const keyOf = (c: DerivedChannel) => `${c.kind}:${c.value}`;
/** Channels that only allow contacting by hand from a page: offer to search again for an email/WhatsApp. */
const MANUAL_RAW = new Set(['website', 'profile', 'github', 'other']);
const TOAST_MS = 8000;
const linkCls = 'rounded font-semibold text-prov underline underline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus';
const textBtnCls = 'inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-[14px] font-semibold text-primary underline-offset-2 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus disabled:opacity-50';
const btnBase = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 text-[14px] font-semibold transition duration-150 active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:opacity-50';
const btnPrimary = `${btnBase} bg-primary text-onprimary hover:bg-primaryhover`;
const btnSecondary = `${btnBase} border border-input bg-surface text-ink hover:bg-surface2`;
const fieldCls = 'mt-1 w-full rounded-xl border border-input bg-surface px-3 text-[15px] font-normal text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus disabled:bg-surface2';

/** Modal with focus trap, Escape and focus return. */
function Dialog({ title, labelId, children, onClose, initial, canClose }: { title: string; labelId: string; children: ReactNode; onClose: () => void; initial: RefObject<HTMLButtonElement | null>; canClose: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    initial.current?.focus();
    return () => { requestAnimationFrame(() => back?.focus?.()); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && canClose) { e.preventDefault(); onClose(); return; }
      if (e.key !== 'Tab' || !box.current) return;
      const f = [...box.current.querySelectorAll<HTMLElement>('a[href],button:not([disabled]),textarea,input,select,[tabindex]:not([tabindex="-1"])')];
      if (!f.length) return;
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      else if (!box.current.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [canClose, onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-scrim p-0 sm:items-center sm:p-4" onMouseDown={e => { if (e.target === e.currentTarget && canClose) onClose(); }}>
      <div ref={box} role="dialog" aria-modal="true" aria-labelledby={labelId} className="max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-surface p-5 text-ink shadow-soft sm:rounded-3xl">
        <h3 id={labelId} className="text-[18px] font-bold">{title}</h3>
        {children}
      </div>
    </div>
  );
}

export function ContactPanel({ o, api, scenario, google, homeCity, onUpdated, onNext }: Props) {
  const { t, locale } = useI18n();
  const name = firstName(o.full_name);
  const channels = useMemo(() => deriveChannels(o), [o]);
  const recKey = channels[0] ? keyOf(channels[0]) : '';

  const [sel, setSel] = useState(recKey);
  const [subject, setSubject] = useState(o.subject ?? '');
  const [body, setBody] = useState(o.body ?? '');
  const [liTab, setLiTab] = useState<'note' | 'chat'>('note');
  const [note, setNote] = useState(() => trimNote(o.body));
  const [noteTouched, setNoteTouched] = useState(false);
  const [busy, setBusy] = useState<Busy>(null);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [conflict, setConflict] = useState(false);
  const [manual, setManual] = useState<string | null>(null);
  const [popupUrl, setPopupUrl] = useState<string | null>(null);
  const [dlg, setDlg] = useState<null | 'gmail' | 'wa'>(null);
  const [sendErr, setSendErr] = useState<string | null>(null);
  const [ask, setAsk] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const awaiting = useRef(false);
  const left = useRef(false);
  const timers = useRef<number[]>([]);
  const primaryBtn = useRef<HTMLButtonElement>(null);
  const cancelBtn = useRef<HTMLButtonElement>(null);

  const clearTimers = () => { timers.current.forEach(id => window.clearTimeout(id)); timers.current = []; };
  useEffect(() => () => clearTimers(), []);
  // New person: reset everything.
  useEffect(() => {
    setSel(recKey); setSubject(o.subject ?? ''); setBody(o.body ?? ''); setLiTab('note'); setNote(trimNote(o.body)); setNoteTouched(false);
    setMsg(null); setConflict(false); setManual(null); setPopupUrl(null); setDlg(null); setSendErr(null); setAsk(false); setToast(null);
    awaiting.current = false; left.current = false; clearTimers();
  }, [o.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // New server draft (our own save, or a reload after a conflict): take its text.
  useEffect(() => { setSubject(o.subject ?? ''); setBody(o.body ?? ''); }, [o.draft_version]); // eslint-disable-line react-hooks/exhaustive-deps
  // The connection note follows the message until the user edits it.
  useEffect(() => { if (!noteTouched) setNote(trimNote(body)); }, [body, noteTouched]);

  // "Did you send it?" when the user comes back from the other tab/app.
  useEffect(() => {
    const away = () => { if (awaiting.current) left.current = true; };
    const back = () => { if (awaiting.current && left.current && document.visibilityState === 'visible') { awaiting.current = false; left.current = false; setAsk(true); } };
    const vis = () => (document.visibilityState === 'hidden' ? away() : back());
    document.addEventListener('visibilitychange', vis); window.addEventListener('blur', away); window.addEventListener('focus', back);
    return () => { document.removeEventListener('visibilitychange', vis); window.removeEventListener('blur', away); window.removeEventListener('focus', back); };
  }, []);
  const expectReturn = (fallbackMs?: number) => {
    awaiting.current = true; left.current = false; setAsk(false);
    if (fallbackMs) timers.current.push(window.setTimeout(() => { if (awaiting.current && !left.current) { awaiting.current = false; setAsk(true); } }, fallbackMs));
  };

  const c = channels.find(x => keyOf(x) === sel) ?? channels[0];
  const locked = isLocked(o.status);
  const noChannel = !c || o.contact_status !== 'available' || o.decision !== 'selected';
  const gmailOk = !!google?.connected && google.allowed && !google.needs_reconnect;
  const action = c ? actionFor(c.kind, { gmailConnected: gmailOk, sendable: c.sendable }) : null;
  const emailDraft = o.recommended_channel === 'email';
  const showSubject = emailDraft && c?.kind === 'email';
  const dirty = body !== (o.body ?? '') || (emailDraft && subject !== (o.subject ?? ''));
  const incomplete = !body.trim() || PLACEHOLDER.test(body) || (emailDraft && (!subject.trim() || PLACEHOLDER.test(subject)));
  const isLi = c?.kind === 'linkedin';
  const useNote = isLi && liTab === 'note';
  const shown = useNote ? note : body;
  const limit = c ? limitFor(c.kind, useNote) : null;
  const over = limit != null && shown.length > limit;
  const noteLinks = useNote && hasUrl(note);
  const chName = (k: ChannelKind) => t(`cp.ch.${k}` as TKey);
  const meet = useMemo<MeetCtx | undefined>(() => (homeCity ? { userCity: homeCity, personCity: o.place || o.city || null, searchCity: o.city ?? null, km: o.place_km ?? null } : undefined), [homeCity, o.place, o.city, o.place_km]);
  const issues = useMemo(() => (c && !locked ? checkDraft(showSubject ? subject : '', shown, styleChannel(c.kind), locale === 'es' ? 'es' : 'en', meet) : []), [c, locked, showSubject, subject, shown, locale, meet]);
  const fmtDate = (d: Date) => d.toLocaleDateString(locale === 'es' ? 'es' : 'en-US', { day: 'numeric', month: 'long' });
  const blocked = !!busy || incomplete || over || noteLinks || (useNote && !note.trim());

  const fail = (code: string, message: string) => {
    if (code === 'VERSION_CONFLICT') {
      // RepMe rewrote the draft in the meantime (e.g. the online-only setting). If the owner has not edited it, load the new version silently and ask to repeat the action; only when they have unsaved edits do we keep the warning.
      if (!dirty) { void (async () => { const d = await api.getDashboard(o.mode); const f = d.ok ? d.data.opportunities.find(x => x.id === o.id) : null; if (f) { setConflict(false); onUpdated(f); setSubject(f.subject ?? ''); setBody(f.body ?? ''); setMsg({ kind: 'ok', text: t('cp.conflict.auto') }); } else { setConflict(true); setMsg({ kind: 'err', text: errText(t, code, message) }); } })(); return; }
      setConflict(true);
    }
    setMsg({ kind: 'err', text: errText(t, code, message) });
  };
  const run = async (b: Exclude<Busy, null>, fn: () => Promise<void>) => { if (busy) return; setBusy(b); setMsg(null); try { await fn(); } finally { setBusy(null); } };

  /** Save if edited, then approve: "Aprobar" is not a button anymore. Returns the approved row, or null after showing the error. */
  const ensureApproved = async (): Promise<OpportunityView | null> => {
    let cur = o;
    if (dirty) {
      const r = await api.updateOpportunity({ id: o.id, action: 'edit', expected_version: cur.draft_version, subject: emailDraft ? subject : null, body });
      if (!r.ok) { fail(r.code, r.message); return null; }
      cur = r.data; onUpdated(cur);
    }
    if (!(cur.review_status === 'ready' && cur.approved_version === cur.draft_version)) {
      const r = await api.updateOpportunity({ id: o.id, action: 'approve', expected_version: cur.draft_version });
      if (!r.ok) { fail(r.code, r.message); return null; }
      cur = r.data; onUpdated(cur);
    }
    return cur;
  };
  /** Approve + prepare_copy (server check) + "exported" event. */
  const prepare = async (): Promise<OpportunityView | null> => {
    const cur = await ensureApproved(); if (!cur) return null;
    const r = await api.updateOpportunity({ id: o.id, action: 'prepare_copy', expected_version: cur.draft_version });
    if (!r.ok) { fail(r.code, r.message); return null; }
    return r.data;
  };
  const logExport = async (cur: OpportunityView) => {
    const ev = await api.recordEvent({ id: o.id, request_id: uuid(), kind: 'exported', scenario, payload: { draft_version: cur.draft_version, channel: c?.kind } });
    return ev.ok;
  };
  const copyText = async (text: string): Promise<boolean> => {
    try { await navigator.clipboard.writeText(text); setManual(null); return true; } catch { setManual(text); setMsg({ kind: 'err', text: t('cp.copyFail') }); return false; }
  };
  const openExternal = (url: string) => {
    const w = window.open(url, '_blank');
    if (w) { try { w.opener = null; } catch { /* cross-origin: ignore */ } setPopupUrl(null); } else setPopupUrl(url);
  };
  const textFor = (cur: OpportunityView): string => {
    if (!c) return '';
    if (useNote) return note;
    if (c.kind === 'email') return showSubject ? `${t('cp.copy.subjectPrefix')} ${cur.subject ?? ''}\n\n${cur.body ?? ''}` : (cur.body ?? '');
    return cur.body ?? '';
  };

  /** The user pressed the channel's main button (it opened their mail app / WhatsApp / the profile, or copied the text): record it as contacted right away instead of asking again. */
  const autoSent = async (cur: OpportunityView) => {
    const r = await api.setStatus({ id: o.id, status: 'contacted', expected_version: cur.draft_version });
    if (r.ok) { setAsk(false); onUpdated(r.data); showToast(t('cp.sent.toast', { name, date: fmtDate(followUpDate(r.data.next_action_at)) })); }
    else setAsk(true); // could not record it: fall back to asking
  };

  const primary = () => {
    if (!c || !action) return;
    if (action.id === 'send_gmail') return run('primary', async () => { const cur = await ensureApproved(); if (cur) { setSendErr(null); setDlg('gmail'); } });
    if (action.id === 'open_wa') { setDlg('wa'); return; }
    return run('primary', async () => {
      const cur = await prepare(); if (!cur) return;
      if (action.id === 'copy_mail') {
        const mailto = buildMailto(c.value, showSubject ? cur.subject : null, cur.body);
        const copied = await copyText(textFor(cur)); const logged = await logExport(cur);
        if (mailto) { window.location.href = mailto; if (copied) setMsg({ kind: 'ok', text: logged ? t('cp.copied') : t('cp.copiedNoLog') }); }
        else { window.location.href = buildMailto(c.value, showSubject ? cur.subject : null, '') ?? `mailto:${c.value}`; if (copied) setMsg({ kind: 'ok', text: t('cp.mail.long') }); }
        confetti(primaryBtn.current); await autoSent(cur); return;
      }
      if (action.id === 'open_calendar') { await logExport(cur); if (c.url) openExternal(c.url); expectReturn(); return; }
      const copied = await copyText(textFor(cur)); const logged = await logExport(cur);
      if (copied) setMsg({ kind: 'ok', text: logged ? t('cp.copied') : t('cp.copiedNoLog') });
      if (action.external && c.url) openExternal(c.url);
      confetti(primaryBtn.current); awaiting.current = false; await autoSent(cur);
    });
  };
  const openWa = () => run('primary', async () => {
    if (!c) return;
    const cur = await prepare(); if (!cur) return;
    const link = buildWaLink(c.value, cur.body);
    await logExport(cur); setDlg(null);
    if (link) { openExternal(link); await autoSent(cur); }
  });
  const [ackGeneric, setAckGeneric] = useState(false);
  const sendGmail = () => run('send', async () => {
    const r = await api.sendOpportunity({ id: o.id, expected_version: o.draft_version });
    if (!r.ok) { if (r.code === 'VERSION_CONFLICT') { setDlg(null); fail(r.code, r.message); } else setSendErr(errText(t, r.code, r.message)); return; }
    confetti(primaryBtn.current); setDlg(null); onUpdated(r.data);
    showToast(t('cp.sent.gmail', { email: r.data.sent_to ?? c?.value ?? '', date: fmtDate(followUpDate(r.data.next_action_at)) }));
  });
  const copyOnly = () => run('copy', async () => {
    const cur = await prepare(); if (!cur) return;
    const copied = await copyText(textFor(cur)); const logged = await logExport(cur);
    if (copied) { setMsg({ kind: 'ok', text: logged ? t('cp.copied') : t('cp.copiedNoLog') }); expectReturn(); }
  });
  /** "Rewrite with AI": a new version from the saved facts. Asks first when the user edited the text (it would be replaced). Errors are shown, never faked. */
  const regen = () => run('regen', async () => {
    if (dirty && !window.confirm(t('cp.regen.confirm'))) return;
    const r = await api.updateOpportunity({ id: o.id, action: 'regenerate_draft', expected_version: o.draft_version, ...(c && c.raw !== o.recommended_channel ? { channel: c.raw } : {}) });
    if (!r.ok) return fail(r.code, r.message);
    setSubject(r.data.subject ?? ''); setBody(r.data.body ?? ''); setNoteTouched(false); onUpdated(r.data);
  });
  const skip = () => run('skip', async () => {
    const r = await api.updateOpportunity({ id: o.id, action: 'skip', expected_version: o.draft_version });
    if (!r.ok) return fail(r.code, r.message);
    onUpdated(r.data); onNext?.();
  });
  const markSent = () => run('sent', async () => {
    const r = await api.setStatus({ id: o.id, status: 'contacted', expected_version: o.draft_version });
    if (!r.ok) return fail(r.code, r.message);
    setAsk(false); onUpdated(r.data);
    showToast(t('cp.sent.toast', { name, date: fmtDate(followUpDate(r.data.next_action_at)) }));
  });
  /** Always-available "I already sent it": approves the current draft if needed, then marks it as contacted. */
  const alreadySent = () => run('sent', async () => {
    const cur = await ensureApproved();
    if (!cur) return;
    const r = await api.setStatus({ id: o.id, status: 'contacted', expected_version: cur.draft_version });
    if (!r.ok) return fail(r.code, r.message);
    setAsk(false); onUpdated(r.data);
    showToast(t('cp.sent.toast', { name, date: fmtDate(followUpDate(r.data.next_action_at)) }));
  });
  const showToast = useCallback((text: string) => {
    setToast(text); clearTimers();
    timers.current.push(window.setTimeout(() => { setToast(null); onNext?.(); }, TOAST_MS));
  }, [onNext]);
  const reload = () => run('reload', async () => {
    const d = await api.getDashboard(o.mode);
    if (d.ok) { const f = d.data.opportunities.find(x => x.id === o.id); if (f) { setConflict(false); onUpdated(f); setSubject(f.subject ?? ''); setBody(f.body ?? ''); } }
  });
  const closeDlg = useCallback(() => { setDlg(null); setSendErr(null); }, []);

  const toastEl = <div role="status" aria-live="polite" className="empty:hidden">{toast && <p className="mt-3 flex items-center gap-2 rounded-xl bg-okbg p-3 text-[14px] font-semibold text-ok"><Check size={16} aria-hidden /> {toast}</p>}</div>;

  // ---------- read-only (already contacted, or do-not-contact) ----------
  if (locked) {
    const dnc = o.status === 'do_not_contact';
    return (
      <section aria-label={t('cp.contactBy')} className="space-y-3 text-ink">
        <div className="flex flex-wrap items-center gap-2">
          <Chip tone={dnc ? 'red' : 'blue'}>{t(`cp.st.${o.status}` as TKey)}</Chip>
          {c && <span className="text-[14px] text-ink2">{chName(c.kind)} · <span className="break-all">{c.label}</span></span>}
        </div>
        <p className="text-[13px] text-ink2">{t(dnc ? 'cp.locked.dnc' : 'cp.locked', { name })}</p>
        {o.body && !dnc && <div className="max-h-60 overflow-y-auto whitespace-pre-wrap break-words rounded-xl border border-line bg-surface2 p-3 text-[14px]">{o.subject ? <><span className="font-semibold">{o.subject}</span>{'\n\n'}</> : null}{o.body}</div>}
        {toastEl}
        {onNext && !toast && <Btn onClick={onNext}>{t('cp.act.next')}</Btn>}
      </section>
    );
  }

  // ---------- no channel ----------
  if (noChannel) {
    return (
      <section aria-label={t('cp.contactBy')} className="text-ink">
        <div className="flex gap-3 rounded-2xl border-2 border-dashed border-input p-4">
          <SearchX size={22} aria-hidden className="mt-0.5 shrink-0 text-ink2" />
          <div>
            <p className="text-[15px] font-semibold">{t('cp.empty.title', { name: o.full_name })}</p>
            <p className="mt-1 text-[14px] font-semibold text-ink3">{t('cp.empty.body')}</p>
            <p className="mt-1 text-[13px] text-ink2">{t('cp.empty.hint')}</p>
            {onNext && <Btn v="primary" className="mt-3" onClick={onNext}>{t('cp.act.next')}</Btn>}
            <RefreshContacts o={o} api={api} onUpdated={onUpdated} className="mt-2 -ml-2" />
          </div>
        </div>
      </section>
    );
  }

  const Icon = ICON[c.kind];
  const counter = limit != null ? t('cp.msg.counterMax', { n: shown.length, max: limit }) : t('cp.msg.counter', { n: shown.length, w: words(shown) });
  const checkLine = issues.length ? t('cp.check.issues', { list: issues.map(i => t(`cp.style.${i}` as TKey)).join(' · ') }) : t('cp.check.ok');
  const primaryLabel = action!.id === 'copy_linkedin' && !useNote ? t('cp.act.copyLinkedInMsg') : t(action!.labelKey);

  return (
    <section aria-label={t('cp.contactBy')} className="space-y-4 text-ink">
      {/* Contactar por */}
      <fieldset>
        <legend className="text-[13px] font-semibold text-ink2">{t('cp.contactBy')}<span className="sr-only">. {t('cp.pick', { name })}</span></legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {channels.map(x => {
            const I = ICON[x.kind]; const k = keyOf(x);
            return (
              <label key={k} className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border border-input bg-surface px-3.5 text-[14px] font-semibold text-ink hover:bg-surface2 has-[:checked]:border-2 has-[:checked]:border-primary has-[:checked]:bg-tint has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus">
                <input type="radio" name={`cp-ch-${o.id}`} value={k} checked={k === (c ? keyOf(c) : '')} onChange={() => { setSel(k); setManual(null); setPopupUrl(null); }} disabled={!!busy} className="sr-only" />
                <I size={16} aria-hidden />
                <span>{chName(x.kind)}{x.recommended && <span className="font-normal text-primary"> · {t('cp.recommended')}</span>}</span>
              </label>
            );
          })}
        </div>
        <div className="mt-2 text-[13px] text-ink2">
          <p className="flex flex-wrap items-center gap-1.5 text-[14px] text-ink"><Icon size={15} aria-hidden /> <span className="break-all font-semibold">{c.label}</span>{isGenericEmail(c) && <Chip tone="amber">{t('cp.generic')}</Chip>}{c.kind === 'email' && c.mailbox === 'valid' && <Chip tone="mint">{t('cp.mailbox.valid')}</Chip>}{c.kind === 'email' && c.mailbox === 'unconfirmed' && <Chip tone="gray">{t('cp.mailbox.unconfirmed')}</Chip>}{c.kind === 'email' && c.mailbox === 'bad' && <Chip tone="amber">{t('cp.mailbox.bad')}</Chip>}{c.confidence && <Chip tone={c.confidence === 'high' ? 'mint' : c.confidence === 'medium' ? 'gray' : 'amber'}>{t('cp.confidence', { level: t(`cp.conf.${c.confidence}` as TKey) })}</Chip>}</p>
          {c.source_url && (
            <p className="mt-0.5">{t('cp.foundAt', { place: shortUrl(c.source_url) })} · <a className={linkCls} href={c.source_url} target="_blank" rel="noopener noreferrer">{t('cp.source')}<span aria-hidden> ↗</span><span className="sr-only"> {t('cp.newTab')}</span></a></p>
          )}
          {c.kind === 'calendar' && <p className="mt-1">{t('cp.calendar.note')}</p>}
          {c.kind === 'phone' && <p className="mt-1">{t('cp.phone.note')}</p>}
        </div>
      </fieldset>

      {/* Mensaje */}
      <div>
        {isLi && (
          <fieldset className="mb-2">
            <legend className="sr-only">{t('cp.li.tabs')}</legend>
            <div role="radiogroup" aria-label={t('cp.li.tabs')} className="inline-flex rounded-xl border border-line bg-surface2 p-1">
              {(['note', 'chat'] as const).map(k => (
                <label key={k} className="inline-flex min-h-11 cursor-pointer items-center rounded-lg px-3 text-[14px] font-semibold text-ink2 has-[:checked]:bg-surface has-[:checked]:text-ink has-[:checked]:shadow-soft has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-focus">
                  <input type="radio" name={`cp-li-${o.id}`} checked={liTab === k} onChange={() => setLiTab(k)} className="sr-only" />
                  {t(k === 'note' ? 'cp.li.step1' : 'cp.li.step2')}
                </label>
              ))}
            </div>
            <p className="mt-1 text-[12px] text-ink2">{useNote ? t('cp.li.limit') : t('cp.li.step2Hint')}</p>
          </fieldset>
        )}
        {showSubject && (
          <label className="mb-3 block text-[13px] font-semibold">{t('cp.msg.subject')} <span className="font-normal text-ink2">({subject.length}/120)</span>
            <input value={subject} maxLength={120} disabled={!!busy} onChange={e => setSubject(e.target.value)} className={`${fieldCls} min-h-11`} />
          </label>
        )}
        <label className="block text-[13px] font-semibold">
          {useNote ? t('cp.li.step1') : t('cp.msg.body', { name })}
          <textarea
            value={shown} rows={useNote ? 5 : 9} maxLength={useNote ? 300 : 2000} disabled={!!busy}
            aria-describedby={`cp-count-${o.id} cp-check-${o.id}`} aria-invalid={over || noteLinks || undefined}
            onChange={e => { if (useNote) { setNote(e.target.value); setNoteTouched(true); } else setBody(e.target.value); }}
            className={`${fieldCls} rm-grow p-3 leading-relaxed`}
          />
        </label>
        <div className="mt-1 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[12px]">
          <span id={`cp-count-${o.id}`} aria-live="polite" className={over ? 'font-semibold text-err' : 'text-ink2'}>{counter}</span>
          {useNote && noteTouched && <button type="button" onClick={() => { setNoteTouched(false); setNote(trimNote(body)); }} className={textBtnCls}>{t('cp.li.regen')}</button>}
          {dirty && !useNote && <span className="text-ink2">{t('cp.msg.unsaved')}</span>}
        </div>
        {over && <p role="alert" className="mt-1 text-[13px] font-semibold text-err">{t('cp.msg.over', { max: limit!, channel: chName(c.kind) })}</p>}
        {noteLinks && <p role="alert" className="mt-1 text-[13px] font-semibold text-err">{t('cp.li.hasLinks')}</p>}
        <p id={`cp-check-${o.id}`} aria-live="polite" className={`mt-1 text-[13px] ${issues.length ? 'text-warn' : 'text-ok'}`}>{checkLine}</p>
      </div>

      {/* Avisos */}
      {conflict && <div role="alert" className="rounded-xl bg-warnbg p-3 text-[14px] text-warn">{t('cp.conflict')} <button type="button" onClick={reload} className="ml-1 min-h-11 font-semibold underline">{busy === 'reload' ? <Spinner /> : null} {t('cp.reload')}</button></div>}
      <div role="status" aria-live="polite" className="empty:hidden">{msg && <p className={`rounded-xl p-3 text-[14px] ${msg.kind === 'ok' ? 'bg-tint text-primary' : 'bg-errbg text-err'}`}>{msg.text}</p>}</div>
      {manual && <textarea readOnly value={manual} rows={6} aria-label={t('cp.copyFail')} onFocus={e => e.currentTarget.select()} className={`${fieldCls} p-3 text-[14px]`} />}
      {popupUrl && <p className="rounded-xl bg-warnbg p-3 text-[14px] text-warn">{t('cp.popup')} <a className={linkCls} href={popupUrl} target="_blank" rel="noopener noreferrer" onClick={() => setPopupUrl(null)}>{t('cp.popupLink', { channel: chName(c.kind) })}<span aria-hidden> ↗</span><span className="sr-only"> {t('cp.newTab')}</span></a></p>}
      {ask && o.status === 'approved' && (
        <div role="status" className="rounded-2xl border border-tintline bg-tint p-3">
          <p className="text-[14px] font-semibold">{t('cp.sent.ask', { name })}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Btn v="primary" onClick={markSent} disabled={!!busy}>{busy === 'sent' ? <Spinner /> : <Check size={16} aria-hidden />} {t('cp.sent.yes')}</Btn>
            <Btn onClick={() => setAsk(false)} disabled={!!busy}>{t('cp.sent.no')}</Btn>
          </div>
        </div>
      )}
      {toastEl}

      {/* Barra de acción: una sola primaria */}
      <div className="sticky bottom-0 z-10 -mx-4 flex flex-wrap items-center gap-x-1 gap-y-0 border-t border-line bg-surface px-4 pb-[calc(0.5rem+env(safe-area-inset-bottom))] pt-2 shadow-[0_-6px_16px_rgba(0,0,0,0.12)] sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:p-0">
        <button ref={primaryBtn} type="button" className={`${btnPrimary} max-sm:flex-1`} onClick={primary} disabled={blocked} aria-busy={busy === 'primary'}>
          {busy === 'primary' ? <Spinner /> : action!.id === 'send_gmail' ? <Send size={16} aria-hidden /> : action!.copies ? <Copy size={16} aria-hidden /> : <ExternalLink size={16} aria-hidden />}
          {busy === 'primary' ? t('cp.act.working') : primaryLabel}
          {action!.external && <><span aria-hidden>↗</span><span className="sr-only"> {t('cp.newTab')}</span></>}
        </button>
        {action!.id !== 'copy' && action!.id !== 'copy_phone' && <button type="button" onClick={copyOnly} disabled={blocked} className={textBtnCls}>{busy === 'copy' ? <Spinner /> : <Copy size={15} aria-hidden />} <span className="max-sm:sr-only">{t('cp.act.copy')}</span></button>}
        <button type="button" onClick={alreadySent} disabled={!!busy || blocked} className={textBtnCls}>{busy === 'sent' ? <Spinner /> : <Check size={15} aria-hidden />} {t('cp.sent.already')}</button>
        <button type="button" onClick={regen} disabled={!!busy} title={t('cp.regen.hint')} aria-busy={busy === 'regen'} className={textBtnCls}>{busy === 'regen' ? <Spinner /> : <Sparkles size={15} aria-hidden />} {busy === 'regen' ? t('cp.regen.busy') : c.raw !== o.recommended_channel ? t('cp.regen.forChannel', { channel: chName(c.kind) }) : t('cp.regen.btn')}</button>
        <button type="button" onClick={skip} disabled={!!busy} className={`${textBtnCls} text-ink2`}>{busy === 'skip' ? <Spinner /> : null} {t('cp.act.skip')}</button>
      </div>
      <p className="text-[12px] text-ink2">{t('cp.neverSends')}</p>
      {channels.every(x => MANUAL_RAW.has(x.raw)) && <RefreshContacts o={o} api={api} onUpdated={onUpdated} className="-ml-2" />}

      {dlg === 'gmail' && (
        <Dialog title={t('cp.send.title')} labelId={`cp-send-${o.id}`} onClose={closeDlg} initial={cancelBtn} canClose={busy !== 'send'}>
          <p className="mt-1 text-[13px] text-ink2">{t('cp.send.intro')}</p>
          <dl className="mt-3 space-y-2 text-[14px]">
            <div><dt className="text-[12px] font-semibold text-ink2">{t('cp.send.from')}</dt><dd className="break-all font-semibold">{google?.email}</dd></div>
            <div><dt className="text-[12px] font-semibold text-ink2">{t('cp.send.to')}</dt><dd className="break-all font-semibold">{c.value}</dd></div>
            <div><dt className="text-[12px] font-semibold text-ink2">{t('cp.send.subject')}</dt><dd className="font-semibold">{o.subject}</dd></div>
            <div><dt className="text-[12px] font-semibold text-ink2">{t('cp.send.body')}</dt><dd className="mt-1 max-h-60 overflow-y-auto whitespace-pre-wrap rounded-xl border border-line bg-surface2 p-3">{o.body}</dd></div>
          </dl>
          {c.kind === 'email' && c.mailbox === 'bad' && <p role="note" className="mt-3 rounded-xl bg-warnbg p-3 text-[13px] text-warn">{t('cp.send.badWarn')}</p>}
          {(isGenericEmail(c) || needsOffSiteAck(c)) && (
            <label className="mt-3 flex items-start gap-2 rounded-xl bg-warnbg p-3 text-[13px] text-warn">
              <input type="checkbox" className="mt-0.5 h-4 w-4" checked={ackGeneric} onChange={e => setAckGeneric(e.target.checked)} />
              <span>{isGenericEmail(c) ? t('cp.send.genericWarn') : t('cp.send.offSiteWarn', { site: shortUrl(c.source_url) })}</span>
            </label>
          )}
          <div role="alert">{sendErr && <p className="mt-3 rounded-xl bg-errbg p-3 text-[14px] text-err">{sendErr}</p>}</div>
          <div className="mt-4 flex flex-wrap justify-end gap-2">
            <button ref={cancelBtn} type="button" className={btnSecondary} onClick={closeDlg} disabled={busy === 'send'}>{t('cp.cancel')}</button>
            <Btn v="primary" onClick={sendGmail} disabled={busy === 'send' || ((isGenericEmail(c) || needsOffSiteAck(c)) && !ackGeneric)} aria-busy={busy === 'send'}>{busy === 'send' ? <><Spinner /> {t('cp.send.sending')}</> : <><Send size={16} aria-hidden /> {t('cp.send.confirm')}</>}</Btn>
          </div>
        </Dialog>
      )}
      {dlg === 'wa' && (
        <Dialog title={t('cp.wa.title')} labelId={`cp-wa-${o.id}`} onClose={closeDlg} initial={cancelBtn} canClose={busy !== 'primary'}>
          <p className="mt-1 text-[14px]">{t('cp.wa.body', { phone: c.label })}</p>
          <div className="mt-3 max-h-[120px] overflow-y-auto whitespace-pre-wrap rounded-xl border border-line bg-surface2 p-3 text-[14px] text-ink2">{body}</div>
          <div role="alert" className="empty:hidden">{msg?.kind === 'err' && <p className="mt-3 rounded-xl bg-errbg p-3 text-[14px] text-err">{msg.text}</p>}</div>
          <div className="mt-4 flex flex-wrap justify-end gap-2">
            <button ref={cancelBtn} type="button" className={btnSecondary} onClick={closeDlg} disabled={busy === 'primary'}>{t('cp.cancel')}</button>
            <Btn v="primary" onClick={openWa} disabled={busy === 'primary'} aria-busy={busy === 'primary'}>{busy === 'primary' ? <Spinner /> : <MessageCircle size={16} aria-hidden />} {t('cp.wa.open')}<span aria-hidden>↗</span><span className="sr-only"> {t('cp.newTab')}</span></Btn>
          </div>
        </Dialog>
      )}
    </section>
  );
}
