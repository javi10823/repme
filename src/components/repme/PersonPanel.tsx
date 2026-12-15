'use client';
import { searchCityOf } from '@/lib/geo-steps';
import { useEffect, useRef, useState } from 'react';
import { Ban, ChevronLeft, ChevronRight, FileDown, MoreHorizontal, NotebookPen, SkipForward, ThumbsDown, Trash2, Undo2 } from 'lucide-react';
import { useI18n } from '@/i18n';
import { errText } from '@/i18n/errors';
import { decisionReason } from '@/i18n/reasons';
import type { TKey } from '@/i18n/dict';
import type { GoogleStatus, OpportunityView, PipelineStatus, ProfileView, Scenario } from '@/types/ui';
import type { RepmeApi } from '@/services/repme-api';
import { Avatar, Btn, Chip, ComplementChip, PlaceChip, Spinner } from './ui';
import { firstName, placeLabel, ringLabel } from './util';
import { ContactPanel } from './ContactPanel';
import { RefreshContacts } from './RefreshContacts';
import { isManualOnly } from '@/lib/contact-points';
import { Research } from './Research';
import { isFollowDue } from './Queue';
import { ProfileSheet } from './ProfileSheet';

const NEXT: Partial<Record<OpportunityView['status'], { to: PipelineStatus; label: TKey }[]>> = {
  contacted: [{ to: 'replied', label: 'editor.status.toReplied' }, { to: 'meeting_confirmed', label: 'editor.status.toMeeting' }, { to: 'closed', label: 'editor.status.toClosed' }],
  replied: [{ to: 'meeting_confirmed', label: 'editor.status.toMeeting' }, { to: 'closed', label: 'editor.status.toClosedDone' }],
  meeting_proposed: [{ to: 'meeting_confirmed', label: 'editor.status.toMeeting' }, { to: 'closed', label: 'editor.status.toClosedDone' }],
  meeting_confirmed: [{ to: 'closed', label: 'editor.status.toClosedDone' }],
};
const POST: OpportunityView['status'][] = ['contacted', 'replied', 'meeting_proposed', 'meeting_confirmed', 'closed'];
const FEEDBACK_REASONS = ['not_my_field', 'wrong_city', 'not_relevant', 'bad_data', 'other'] as const;
type FeedbackReason = (typeof FEEDBACK_REASONS)[number];
const menuItemCls = 'flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-left text-[14px] font-semibold text-ink hover:bg-surface2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus disabled:opacity-50';
const iconBtnCls = 'inline-flex h-11 w-11 items-center justify-center rounded-xl border border-input bg-surface text-ink hover:bg-surface2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus disabled:opacity-40';
const fieldCls = 'mt-1 w-full rounded-xl border border-input bg-surface p-3 text-[15px] font-normal text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus';

type Busy = null | 'fb' | 'skip' | 'note' | 'dnc' | 'remove' | `st-${PipelineStatus}`;

/**
 * One person: header (position, ⋯ menu with skip / note / do-not-contact / remove), "Why this person"
 * (with the full Research inside <details>), then the per-channel ContactPanel.
 * Note, do-not-contact, remove and pipeline status logic come from the former Editor.
 */
export function PersonPanel({ o, you, api, scenario, google, nSources, pos, onPrev, onNext, onAdvance, onUpdated, onRemoved, onNotice, onBack, focusKey }: {
  o: OpportunityView; you: ProfileView; api: RepmeApi; scenario: Scenario; google: GoogleStatus | null; nSources: number;
  pos: { i: number; n: number } | null; onPrev?: () => void; onNext?: () => void;
  /** Go to the next person in the queue (after sent / skipped / resolved). */
  onAdvance: () => void;
  onUpdated: (o: OpportunityView) => void; onRemoved: (id: string) => void; onNotice: (text: string) => void;
  /** Mobile only: back to the list. */
  onBack?: () => void; focusKey: number;
}) {
  const { t, locale } = useI18n();
  const name = firstName(o.full_name);
  const [promoting, setPromoting] = useState(false);
  const [promoteErr, setPromoteErr] = useState<string | null>(null);
  const promote = async () => {
    setPromoting(true); setPromoteErr(null);
    const r = await api.updateOpportunity({ id: o.id, action: 'promote', expected_version: o.draft_version });
    setPromoting(false);
    if (!r.ok) { setPromoteErr(errText(t, r.code, r.message)); return; }
    onUpdated(r.data);
  };
  const head = useRef<HTMLHeadingElement>(null);
  const menuBtn = useRef<HTMLButtonElement>(null);
  const menuBox = useRef<HTMLDivElement>(null);
  const noteField = useRef<HTMLTextAreaElement>(null);
  const confirmNo = useRef<HTMLButtonElement>(null);
  const [menu, setMenu] = useState(false);
  const [busy, setBusy] = useState<Busy>(null);
  const [err, setErr] = useState<string | null>(null);
  const [noteOpen, setNoteOpen] = useState(!!o.note);
  const [note, setNote] = useState(o.note ?? '');
  const [noteSaved, setNoteSaved] = useState(false);
  const [confirm, setConfirm] = useState<null | 'dnc' | 'remove'>(null);
  const [fbOpen, setFbOpen] = useState(false);
  const [fbReason, setFbReason] = useState<FeedbackReason | null>(null);
  const fbFirst = useRef<HTMLInputElement>(null);
  /** The printable sheet is mounted only while printing (ProfileSheet prints and then calls onDone). */
  const [sheet, setSheet] = useState(false);

  // Focus the title when the user moves to this person (not on the first automatic pick, so page load never steals focus).
  useEffect(() => { if (focusKey > 0) head.current?.focus(); }, [focusKey]);
  useEffect(() => { setNote(o.note ?? ''); setNoteSaved(false); }, [o.note]);
  useEffect(() => { if (confirm) confirmNo.current?.focus(); }, [confirm]);
  useEffect(() => { if (fbOpen) fbFirst.current?.focus(); }, [fbOpen]);
  useEffect(() => { setFbOpen(false); setFbReason(null); }, [o.id]);
  // Menu: Escape closes and returns focus; a click outside closes.
  useEffect(() => {
    if (!menu) return;
    const onDown = (e: MouseEvent) => { if (!menuBox.current?.contains(e.target as Node)) setMenu(false); };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [menu]);
  useEffect(() => { if (menu) menuBox.current?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus(); }, [menu]);

  const dnc = o.status === 'do_not_contact';
  const locked = POST.includes(o.status) || dnc;
  const selected = o.decision === 'selected';
  const showNote = noteOpen || !!o.note;
  const noteDirty = note !== (o.note ?? '');
  const ring = ringLabel(t, o);
  const place = placeLabel(t, o, searchCityOf(you));
  const s = o.strategy;
  const sentence = selected ? (s?.opening_angle || s?.why_this_person || decisionReason(t, o)) : decisionReason(t, o);
  const fmtDate = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleDateString(locale === 'es' ? 'es' : 'en-US', { dateStyle: 'medium' }) : '');
  const follow = (() => {
    if (!o.next_action_at || o.status === 'closed' || o.status === 'meeting_confirmed') return null;
    const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    const n = Math.round((day(new Date(o.next_action_at)) - day(new Date())) / 86400000);
    return n < 0 ? t('editor.status.followOverdue') : n === 0 ? t('editor.status.followToday') : n === 1 ? t('editor.status.followDay1') : t('editor.status.followDays', { n });
  })();

  const run = async (b: Exclude<Busy, null>, fn: () => Promise<void>) => { if (busy) return; setBusy(b); setErr(null); try { await fn(); } finally { setBusy(null); } };
  const closeMenu = (refocus = true) => { setMenu(false); if (refocus) requestAnimationFrame(() => menuBtn.current?.focus()); };

  const skip = (action: 'skip' | 'undo_skip') => run('skip', async () => {
    const r = await api.updateOpportunity({ id: o.id, action, expected_version: o.draft_version });
    if (!r.ok) { setErr(errText(t, r.code, r.message)); return; }
    onUpdated(r.data);
    if (action === 'skip') onAdvance();
  });
  const saveNote = () => run('note', async () => {
    const r = await api.setNote({ id: o.id, note, expected_version: o.draft_version });
    if (!r.ok) { setErr(errText(t, r.code, r.message)); return; }
    onUpdated(r.data); setNoteSaved(true);
  });
  const toStatus = (to: PipelineStatus) => run(`st-${to}`, async () => {
    const r = await api.setStatus({ id: o.id, status: to, expected_version: o.draft_version });
    if (!r.ok) { setErr(errText(t, r.code, r.message)); return; }
    onUpdated(r.data);
    onNotice(t('editor.status.updated', { status: t(`editor.status.${to}` as TKey) }));
    onAdvance();
  });
  const doDnc = () => run('dnc', async () => {
    const r = await api.doNotContact({ id: o.id, expected_version: o.draft_version });
    if (!r.ok) { setConfirm(null); setErr(errText(t, r.code, r.message)); return; }
    setConfirm(null); onUpdated(r.data); onNotice(t('editor.dnc.done')); onAdvance();
  });
  const doRemove = () => run('remove', async () => {
    const r = await api.deleteOpportunity(o.id);
    if (!r.ok) { setConfirm(null); setErr(errText(t, r.code, r.message)); return; }
    onNotice(t('opps.removed', { name: o.full_name })); onRemoved(o.id);
  });
  const sendFeedback = () => run('fb', async () => {
    if (!fbReason) return;
    const r = await api.updateOpportunity({ id: o.id, action: 'feedback', reason: fbReason, expected_version: o.draft_version });
    if (!r.ok) { setErr(errText(t, r.code, r.message)); return; }
    setFbOpen(false); setFbReason(null); onUpdated(r.data); onNotice(t('opps.feedback.thanks')); onAdvance();
  });
  const closeFeedback = () => { setFbOpen(false); setFbReason(null); requestAnimationFrame(() => menuBtn.current?.focus()); };
  const closeConfirm = () => { setConfirm(null); requestAnimationFrame(() => menuBtn.current?.focus()); };
  const openNote = () => { closeMenu(false); setNoteOpen(true); requestAnimationFrame(() => noteField.current?.focus()); };

  return (
    <article aria-labelledby={`pp-title-${o.id}`} className="text-ink">
      {sheet && <ProfileSheet o={o} nSources={nSources} onDone={() => setSheet(false)} />}
      {sheet && <p role="status" className="sr-only">{t('sheet.preparing')}</p>}
      {onBack && (
        <div className="sticky top-0 z-20 -mx-4 mb-2 border-b border-line bg-bg px-2 py-1 lg:hidden">
          <button type="button" onClick={onBack} className="inline-flex min-h-11 items-center gap-1 rounded-lg px-2 text-[14px] font-semibold text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus">
            <ChevronLeft size={18} aria-hidden /> {t('opps.back')}
          </button>
        </div>
      )}

      <div className="rounded-3xl bg-surface p-4 shadow-soft sm:p-6">
        {/* Cabecera */}
        <header className="flex flex-wrap items-start gap-3">
          <Avatar name={o.full_name} url={o.photo_url} oid={o.id} size={56} />
          <div className="min-w-0 flex-1">
            <h2 ref={head} id={`pp-title-${o.id}`} tabIndex={-1} className="rounded text-[20px] font-bold leading-tight outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus">{o.full_name}</h2>
            <p className="mt-0.5 text-[14px] text-ink2">{[o.role, o.organization].filter(Boolean).join(' · ')}</p><PlaceChip o={o} /><ComplementChip o={o} />
            <div className="mt-2 flex flex-wrap gap-1.5">
              {ring && <Chip tone={ring.ring === 1 ? 'mint' : ring.ring === 2 ? 'amber' : 'gray'}>{ring.text}</Chip>}
              {place && <Chip tone="gray">{place}</Chip>}
              {o.source_mode === 'fixture' && <Chip tone="amber">{t('opps.fictional')}</Chip>}
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            {pos && (
              <>
                <button type="button" onClick={onPrev} disabled={!onPrev} aria-label={t('opps.prev')} className={iconBtnCls}><ChevronLeft size={18} aria-hidden /></button>
                <span className="min-w-12 text-center text-[13px] font-semibold tabular-nums text-ink2">{t('opps.pos', { i: pos.i, n: pos.n })}</span>
                <button type="button" onClick={onNext} disabled={!onNext} aria-label={t('opps.next')} className={iconBtnCls}><ChevronRight size={18} aria-hidden /></button>
              </>
            )}
            <button type="button" onClick={() => setSheet(true)} disabled={sheet} aria-busy={sheet} aria-label={t('sheet.downloadAria', { name: o.full_name })} title={t('sheet.download')} className={`${iconBtnCls} sm:w-auto sm:gap-1.5 sm:px-3 sm:text-[13px] sm:font-semibold`}>
              <FileDown size={18} aria-hidden /><span className="hidden sm:inline">{t('sheet.downloadShort')}</span>
            </button>
            <div ref={menuBox} className="relative" onKeyDown={e => {
              if (!menu) return;
              if (e.key === 'Escape') { e.stopPropagation(); closeMenu(); return; }
              if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Home' && e.key !== 'End') return;
              const items = [...(menuBox.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not([disabled])') ?? [])];
              if (!items.length) return;
              e.preventDefault();
              const i = items.indexOf(document.activeElement as HTMLButtonElement);
              const n = e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1 : (i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
              items[n].focus();
            }}>
              <button ref={menuBtn} type="button" onClick={() => setMenu(m => !m)} aria-haspopup="true" aria-expanded={menu} aria-controls={`pp-menu-${o.id}`} aria-label={t('opps.menu', { name: o.full_name })} className={iconBtnCls}>
                <MoreHorizontal size={18} aria-hidden />
              </button>
              {menu && (
                <div id={`pp-menu-${o.id}`} role="menu" aria-label={t('opps.menu', { name: o.full_name })} className="absolute right-0 top-full z-30 mt-1 w-60 rounded-xl border border-line bg-surface p-1 shadow-soft">
                  {selected && !locked && (o.skipped
                    ? <button type="button" role="menuitem" className={menuItemCls} disabled={!!busy} onClick={() => { closeMenu(); skip('undo_skip'); }}><Undo2 size={16} aria-hidden /> {t('opps.menu.unskip')}</button>
                    : <button type="button" role="menuitem" className={menuItemCls} disabled={!!busy} onClick={() => { closeMenu(false); skip('skip'); }}><SkipForward size={16} aria-hidden /> {t('opps.menu.skip')}</button>)}
                  <button type="button" role="menuitem" className={menuItemCls} disabled={sheet} onClick={() => { closeMenu(); setSheet(true); }}><FileDown size={16} aria-hidden /> {t('sheet.download')}</button>
                  <button type="button" role="menuitem" className={menuItemCls} onClick={openNote}><NotebookPen size={16} aria-hidden /> {t('opps.menu.note')}</button>
                  {selected && <button type="button" role="menuitem" className={menuItemCls} disabled={!!busy || !!o.feedback_reason} onClick={() => { closeMenu(false); setFbOpen(true); }}><ThumbsDown size={16} aria-hidden /> {o.feedback_reason ? t('opps.feedback.done') : t('opps.feedback.menu')}</button>}
                  {!dnc && <button type="button" role="menuitem" className={menuItemCls} disabled={!!busy} onClick={() => { closeMenu(false); setConfirm('dnc'); }}><Ban size={16} aria-hidden /> {t('opps.menu.dnc')}</button>}
                  <button type="button" role="menuitem" className={`${menuItemCls} text-err`} disabled={!!busy} onClick={() => { closeMenu(false); setConfirm('remove'); }}><Trash2 size={16} aria-hidden /> {t('opps.menu.remove')}</button>
                </div>
              )}
            </div>
          </div>
        </header>

        {confirm && (
          <div role="group" aria-labelledby={`pp-confirm-${o.id}`} className="mt-4 rounded-2xl border border-line bg-surface2 p-3">
            <p id={`pp-confirm-${o.id}`} className="text-[14px]">{t(confirm === 'dnc' ? 'editor.dnc.confirm' : 'editor.remove.confirm')}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <Btn onClick={confirm === 'dnc' ? doDnc : doRemove} disabled={!!busy} className="!border-0 !bg-err !text-surface hover:!opacity-90">{busy === 'dnc' || busy === 'remove' ? <Spinner /> : null} {t(confirm === 'dnc' ? 'editor.dnc.yes' : 'editor.remove.yes')}</Btn>
              <button ref={confirmNo} type="button" onClick={closeConfirm} disabled={!!busy} className="inline-flex min-h-11 items-center justify-center rounded-xl border border-input bg-surface px-4 text-[14px] font-semibold text-ink hover:bg-neutral focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus disabled:opacity-50">{t(confirm === 'dnc' ? 'editor.dnc.cancel' : 'editor.remove.cancel')}</button>
            </div>
          </div>
        )}
        {fbOpen && (
          <div role="group" aria-labelledby={`pp-fb-${o.id}`} onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); closeFeedback(); } }} className="mt-4 rounded-2xl border border-line bg-surface2 p-3">
            <p id={`pp-fb-${o.id}`} className="text-[14px] font-semibold">{t('opps.feedback.title')}</p>
            <div role="radiogroup" aria-labelledby={`pp-fb-${o.id}`} className="mt-2 grid gap-1">
              {FEEDBACK_REASONS.map((k, i) => (
                <label key={k} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg px-2 text-[14px] text-ink hover:bg-surface">
                  <input ref={i === 0 ? fbFirst : undefined} type="radio" name={`pp-fb-r-${o.id}`} value={k} checked={fbReason === k} onChange={() => setFbReason(k)} className="h-4 w-4 accent-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus" />
                  {t(`opps.feedback.${k}` as TKey)}
                </label>
              ))}
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              <Btn v="primary" onClick={sendFeedback} disabled={!fbReason || !!busy}>{busy === 'fb' ? <Spinner /> : null} {t('opps.feedback.send')}</Btn>
              <button type="button" onClick={closeFeedback} disabled={!!busy} className="inline-flex min-h-11 items-center justify-center rounded-xl border border-input bg-surface px-4 text-[14px] font-semibold text-ink hover:bg-neutral focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus disabled:opacity-50">{t('opps.feedback.cancel')}</button>
            </div>
          </div>
        )}
        {err && <p role="alert" className="mt-3 rounded-xl bg-errbg p-3 text-[14px] text-err">{err}</p>}

        {/* Por qué esta persona */}
        <section aria-labelledby={`pp-why-${o.id}`} className="mt-5">
          <h3 id={`pp-why-${o.id}`} className="text-[13px] font-semibold text-ink2">{t('opps.why')}</h3>
          <p className="mt-1 text-[16px] font-semibold leading-snug">{sentence}</p>
          {!selected && o.decision !== 'pending_contact' && <p className="mt-1 text-[13px] text-ink2">{t('opps.why.notRec')}</p>}
          {selected && s?.value_we_offer && s?.value_for_user && (
            <p className="mt-2 text-[13px] text-ink2">
              <span className="font-semibold text-ink3">{t('opps.why.youBring')}</span>{s.value_we_offer}
              <span aria-hidden> · </span>
              <span className="font-semibold text-ink3">{t('opps.why.theyBring', { name })}</span>{s.value_for_user}
            </p>
          )}
          <details className="group mt-3 rounded-2xl border border-line px-3">
            <summary className="flex min-h-11 cursor-pointer items-center gap-1 rounded text-[14px] font-semibold text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus">
              <ChevronRight size={16} aria-hidden className="transition-transform group-open:rotate-90" /> {t('opps.why.more')}
            </summary>
            <div className="pb-3"><Research o={o} nSources={nSources} embedded /></div>
          </details>
        </section>

        {/* Seguimiento / estado del contacto */}
        {locked && !dnc && (
          <section aria-labelledby={`pp-status-${o.id}`} className="mt-5 rounded-2xl border border-tintline bg-tint p-3">
            <div className="flex flex-wrap items-center gap-2">
              <h3 id={`pp-status-${o.id}`} className="text-[14px] font-bold">{isFollowDue(o) ? t('opps.follow.title') : t('editor.status.label', { status: t(`editor.status.${o.status}` as TKey) })}</h3>
              {follow && !isFollowDue(o) && <span className="text-[13px] font-semibold text-ink2">{follow}</span>}
            </div>
            {isFollowDue(o) && <p className="mt-1 text-[13px] text-ink2">{t('opps.follow.body', { date: fmtDate(o.sent_at ?? o.contacted_at) })}</p>}
            {NEXT[o.status] && (
              <div className="mt-2" role="group" aria-label={t('editor.status.nextTitle')}>
                <div className="flex flex-wrap gap-2">
                  {NEXT[o.status]!.map(n => <Btn key={n.to} onClick={() => toStatus(n.to)} disabled={!!busy}>{busy === `st-${n.to}` ? <Spinner /> : null} {t(n.label)}</Btn>)}
                </div>
              </div>
            )}
          </section>
        )}

        {/* Nota privada */}
        {showNote && (
          <section aria-labelledby={`pp-note-${o.id}`} className="mt-5 rounded-2xl border border-line p-3">
            <h3 id={`pp-note-${o.id}`} className="text-[13px] font-semibold text-ink2">{t('editor.note.title')}</h3>
            <label className="mt-1 block text-[13px] font-semibold">{t('editor.note.label')} <span className="font-normal text-ink2">{t('editor.note.counter', { len: note.length })}</span>
              <textarea ref={noteField} value={note} maxLength={1000} rows={3} onChange={e => { setNote(e.target.value); setNoteSaved(false); }} className={fieldCls} />
            </label>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <Btn onClick={saveNote} disabled={!noteDirty || !!busy}>{busy === 'note' ? <Spinner /> : null} {t('editor.note.save')}</Btn>
              <span className="text-[12px] text-ink2">{t('editor.note.private')}</span>
              <span role="status" className="text-[13px] font-semibold text-primary">{noteSaved && !noteDirty ? t('editor.note.saved') : ''}</span>
            </div>
          </section>
        )}
      </div>

      {/* Reserva / sin recomendar con canal publicado: el usuario decide contactarla */}
      {!selected && !locked && (o.decision === 'reserve' || o.decision === 'pending_contact') && (o.contact_channels ?? []).length > 0 && (
        <div className="mt-4 rounded-3xl border border-primary/40 bg-tint p-4 shadow-soft sm:p-6">
          <h3 className="text-[16px] font-bold text-ink">{t('opps.promote.title', { name })}</h3>
          <p className="mt-1 text-[14px] text-ink2">{t('opps.promote.hint')}</p>
          <div className="mt-3">
            <Btn onClick={promote} disabled={promoting} aria-busy={promoting}>{promoting ? <Spinner /> : null} {promoting ? t('opps.promote.busy') : t('opps.promote.cta', { name })}</Btn>
          </div>
          {promoteErr && <p role="alert" className="mt-3 rounded-xl bg-errbg p-3 text-[14px] text-err">{promoteErr}</p>}
        </div>
      )}
      {/* Reserva sin canal o solo con sitio/perfil: volver a leer sus páginas públicas */}
      {!selected && !locked && o.decision === 'reserve' && (!(o.contact_channels ?? []).length || isManualOnly((o.contact_channels ?? []) as never)) && (
        <RefreshContacts o={o} api={api} onUpdated={onUpdated} className="mt-3" />
      )}

      {/* Recomendada pero sin mensaje (el modelo no lo devolvió): ofrecer redactarlo, nunca mostrar un campo vacío */}
      {selected && !locked && !(o.body ?? '').trim() && (
        <div className="mt-4 rounded-3xl border border-primary/40 bg-tint p-4 shadow-soft sm:p-6">
          <h3 className="text-[16px] font-bold text-ink">{t('opps.nodraft.title', { name })}</h3>
          <p className="mt-1 text-[14px] text-ink2">{t('opps.nodraft.hint')}</p>
          <div className="mt-3">
            <Btn onClick={promote} disabled={promoting} aria-busy={promoting}>{promoting ? <Spinner /> : null} {promoting ? t('opps.promote.busy') : t('opps.nodraft.cta')}</Btn>
          </div>
          {promoteErr && <p role="alert" className="mt-3 rounded-xl bg-errbg p-3 text-[14px] text-err">{promoteErr}</p>}
        </div>
      )}
      {/* Contactar por · mensaje · acción */}
      {(selected || o.decision === 'pending_contact' || locked) && !(selected && o.skipped && !locked) && !(selected && !locked && !(o.body ?? '').trim()) && (
        <div className="mt-4 rounded-3xl bg-surface p-4 pb-0 shadow-soft sm:p-6">
          <ContactPanel key={o.id} o={o} api={api} scenario={scenario} google={google} homeCity={you.city} onUpdated={onUpdated} onNext={onAdvance} />
          <div className="h-4 sm:h-0" />
        </div>
      )}
      {selected && o.skipped && !locked && (
        <div role="status" className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-line bg-surface2 p-3 text-[14px]">
          <span>{t('opps.skippedPerson', { name: o.full_name })}</span>
          <Btn onClick={() => skip('undo_skip')} disabled={!!busy}>{busy === 'skip' ? <Spinner /> : <Undo2 size={15} aria-hidden />} {t('opps.menu.unskip')}</Btn>
        </div>
      )}
    </article>
  );
}
