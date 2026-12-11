'use client';
import { useEffect, useRef, useState } from 'react';
import { Ban, Check, Copy, Link2, Mail, MessageCircle, Send, Trash2 } from 'lucide-react';
import { checkDraft } from '@/lib/style';
import { useI18n } from '@/i18n';
import { errText } from '@/i18n/errors';
import { confetti } from './util';
import type { TKey } from '@/i18n/dict';
import type { GoogleStatus, OpportunityView, PipelineStatus, Scenario } from '@/types/ui';
import type { RepmeApi } from '@/services/repme-api';
import { Btn, Card, Chip, Spinner } from './ui';
import { PLACEHOLDER, firstName, uuid, words } from './util';

export function Editor({ o, api, scenario, google, onUpdated, onClose, onRemoved }: {
  o: OpportunityView; api: RepmeApi; scenario: Scenario; google: GoogleStatus | null; onUpdated: (o: OpportunityView) => void; onClose: () => void; onRemoved?: (id: string) => void;
}) {
  const { t, locale } = useI18n();
  const [subject, setSubject] = useState(o.subject ?? '');
  const [body, setBody] = useState(o.body ?? '');
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [conflict, setConflict] = useState(false);
  const [manual, setManual] = useState<string | null>(null);
  const [dlg, setDlg] = useState(false);
  const [sendErr, setSendErr] = useState<string | null>(null);
  const [askSent, setAskSent] = useState(false);
  const [note, setNote] = useState(o.note ?? '');
  const [noteSaved, setNoteSaved] = useState(false);
  const [confirm, setConfirm] = useState<null | 'dnc' | 'remove'>(null);
  const confirmNo = useRef<HTMLButtonElement>(null);
  const dncBtn = useRef<HTMLButtonElement>(null);
  const removeBtn = useRef<HTMLButtonElement>(null);
  const head = useRef<HTMLHeadingElement>(null);
  const sendBtn = useRef<HTMLButtonElement>(null);
  const cancelBtn = useRef<HTMLButtonElement>(null);
  useEffect(() => { head.current?.focus(); head.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, []);
  useEffect(() => { setSubject(o.subject ?? ''); setBody(o.body ?? ''); setConflict(false); setMsg(null); setManual(null); setDlg(false); setSendErr(null); setAskSent(false); setConfirm(null); }, [o.id, o.draft_version]);
  useEffect(() => { setNote(o.note ?? ''); setNoteSaved(false); }, [o.id, o.note]);
  useEffect(() => { if (confirm) confirmNo.current?.focus(); }, [confirm]);
  useEffect(() => { if (o.status !== 'approved') setAskSent(false); }, [o.status]);

  const email = o.recommended_channel === 'email';
  const ch = o.contact_channels.find(c => c.kind === o.recommended_channel) ?? o.contact_channels[0];
  const dirty = body !== (o.body ?? '') || (email && subject !== (o.subject ?? ''));
  const approved = o.review_status === 'ready' && o.approved_version === o.draft_version && !dirty;
  const incomplete = !body.trim() || PLACEHOLDER.test(body) || (email && (!subject.trim() || PLACEHOLDER.test(subject)));
  const noChannel = o.contact_status !== 'available' || !ch || o.decision !== 'selected';
  const chKind = (o.recommended_channel ?? 'email') as 'email' | 'whatsapp' | 'profile';
  const issues = o.status === 'contacted' ? [] : checkDraft(subject, body, chKind, locale === 'es' ? 'es' : 'en');
  const [wMin, wMax] = email ? [70, 120] : [35, 80];
  const wc = words(body);
  const sent = o.status === 'contacted';
  const dnc = o.status === 'do_not_contact';
  const POST = ['contacted', 'replied', 'meeting_proposed', 'meeting_confirmed', 'closed'];
  const locked = POST.includes(o.status) || dnc;
  const NEXT: Record<string, { to: PipelineStatus; label: TKey; primary?: boolean }[]> = {
    contacted: [{ to: 'replied', label: 'editor.status.toReplied' }, { to: 'meeting_confirmed', label: 'editor.status.toMeeting' }, { to: 'closed', label: 'editor.status.toClosed' }],
    replied: [{ to: 'meeting_confirmed', label: 'editor.status.toMeeting' }, { to: 'closed', label: 'editor.status.toClosedDone' }],
    meeting_proposed: [{ to: 'meeting_confirmed', label: 'editor.status.toMeeting' }, { to: 'closed', label: 'editor.status.toClosedDone' }],
    meeting_confirmed: [{ to: 'closed', label: 'editor.status.toClosedDone' }],
  };
  const follow = (() => {
    if (!o.next_action_at || o.status === 'closed' || o.status === 'meeting_confirmed') return null;
    const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    const n = Math.round((day(new Date(o.next_action_at)) - day(new Date())) / 86400000);
    return n < 0 ? t('editor.status.followOverdue') : n === 0 ? t('editor.status.followToday') : n === 1 ? t('editor.status.followDay1') : t('editor.status.followDays', { n });
  })();
  const showNote = o.decision === 'selected' || o.status !== 'candidate';
  const noteDirty = note !== (o.note ?? '');
  const canSend = approved && email && !noChannel && !locked && !!google?.connected && google.allowed && !google.needs_reconnect;
  const fmtDate = (iso: string | null | undefined) => iso ? new Date(iso).toLocaleDateString(locale === 'es' ? 'es' : 'en-US', { dateStyle: 'medium' }) : '';
  const origin = o.evidence.find(e => e.id === o.strategy?.opening_evidence_id);

  const run = async (label: string, fn: () => Promise<void>) => { setBusy(label); setMsg(null); try { await fn(); } finally { setBusy(null); } };
  const fail = (code: string, message: string) => { if (code === 'VERSION_CONFLICT') setConflict(true); setMsg({ kind: 'err', text: message }); };

  const save = () => run('save', async () => {
    const r = await api.updateOpportunity({ id: o.id, action: 'edit', expected_version: o.draft_version, subject: email ? subject : null, body });
    if (!r.ok) return fail(r.code, errText(t, r.code, r.message));
    onUpdated(r.data); setMsg({ kind: 'ok', text: t('editor.msg.saved') });
  });
  const approve = () => run('approve', async () => {
    const r = await api.updateOpportunity({ id: o.id, action: 'approve', expected_version: o.draft_version });
    if (!r.ok) return fail(r.code, errText(t, r.code, r.message));
    confetti(document.activeElement as HTMLElement); onUpdated(r.data); setMsg({ kind: 'ok', text: t('editor.msg.approved', { n: r.data.approved_version ?? '' }) });
  });
  const copy = () => run('copy', async () => {
    const r = await api.updateOpportunity({ id: o.id, action: 'prepare_copy', expected_version: o.draft_version });
    if (!r.ok) return fail(r.code, errText(t, r.code, r.message));
    const text = r.data.recommended_channel === 'email' ? `${t('editor.copy.subjectPrefix')} ${r.data.subject ?? ''}\n\n${r.data.body ?? ''}` : (r.data.body ?? '');
    try { await navigator.clipboard.writeText(text); } catch { setManual(text); setMsg({ kind: 'err', text: t('editor.msg.clipboardFail') }); return; }
    const ev = await api.recordEvent({ id: o.id, request_id: uuid(), kind: 'exported', scenario, payload: { draft_version: r.data.draft_version } });
    confetti(document.activeElement as HTMLElement);
    setMsg({ kind: 'ok', text: ev.ok ? t('editor.msg.copied') : t('editor.msg.copiedNoLog') });
    if (o.status === 'approved') setAskSent(true);
  });
  const toStatus = (to: PipelineStatus, from: 'ask' | 'strip') => run(`st-${to}`, async () => {
    const r = await api.setStatus({ id: o.id, status: to, expected_version: o.draft_version });
    if (!r.ok) return fail(r.code, errText(t, r.code, r.message));
    onUpdated(r.data); setAskSent(false);
    if (from === 'ask') { confetti(document.activeElement as HTMLElement); setMsg({ kind: 'ok', text: t('editor.sent.marked') }); }
    else setMsg({ kind: 'ok', text: t('editor.status.updated', { status: t(`editor.status.${to}` as TKey) }) });
  });
  const saveNote = () => run('note', async () => {
    const r = await api.setNote({ id: o.id, note, expected_version: o.draft_version });
    if (!r.ok) return fail(r.code, errText(t, r.code, r.message));
    onUpdated(r.data); setNoteSaved(true);
  });
  const closeConfirm = () => { const w = confirm; setConfirm(null); requestAnimationFrame(() => (w === 'dnc' ? dncBtn : removeBtn).current?.focus()); };
  const doDnc = () => run('dnc', async () => {
    const r = await api.doNotContact({ id: o.id, expected_version: o.draft_version });
    if (!r.ok) { setConfirm(null); return fail(r.code, errText(t, r.code, r.message)); }
    onUpdated(r.data); onClose();
  });
  const doRemove = () => run('remove', async () => {
    const r = await api.deleteOpportunity(o.id);
    if (!r.ok) { setConfirm(null); return fail(r.code, errText(t, r.code, r.message)); }
    onRemoved?.(o.id); onClose();
  });
  const closeDlg = () => { setDlg(false); setSendErr(null); requestAnimationFrame(() => (sendBtn.current ?? head.current)?.focus()); };
  const openDlg = () => { setSendErr(null); setDlg(true); };
  useEffect(() => { if (dlg) cancelBtn.current?.focus(); }, [dlg]);
  useEffect(() => {
    if (!dlg) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && busy !== 'send') closeDlg(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [dlg, busy]); // eslint-disable-line react-hooks/exhaustive-deps
  const send = () => { if (busy) return; return run('send', async () => {
    const r = await api.sendOpportunity({ id: o.id, expected_version: o.draft_version });
    if (!r.ok) {
      const text = errText(t, r.code, r.message);
      if (r.code === 'VERSION_CONFLICT') { setDlg(false); return fail(r.code, text); }
      setSendErr(text); return;
    }
    confetti(document.activeElement as HTMLElement);
    setDlg(false); onUpdated(r.data);
    setMsg({ kind: 'ok', text: t('editor.sent.msg', { email: r.data.sent_to ?? ch?.value ?? '' }) });
    requestAnimationFrame(() => head.current?.focus());
  }); };
  const reload = () => run('reload', async () => { const d = await api.getDashboard('networking'); if (d.ok) { const f = d.data.opportunities.find(x => x.id === o.id); if (f) onUpdated(f); } });

  const status = dirty ? t('editor.status.unsaved') : incomplete ? t('editor.status.incomplete') : approved ? t('editor.status.approved', { n: o.approved_version ?? '' }) : t('editor.status.pending', { n: o.draft_version });
  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 ref={head} tabIndex={-1} className="text-[20px] font-bold outline-none">{t('editor.heading', { name: firstName(o.full_name) })}</h3>
        {locked ? <Chip tone={dnc ? 'red' : 'blue'}>{t(`editor.status.${o.status}` as TKey)}</Chip> : <Chip tone={approved ? 'green' : dirty || incomplete ? 'amber' : 'gray'}>{status}</Chip>}
      </div>
      {dnc && <p role="status" className="mt-3 rounded-xl bg-errbg p-3 text-[14px] font-semibold text-err">{t('editor.dnc.banner')}</p>}

      {ch && (
        <div className="mt-4 rounded-2xl border border-tintline bg-tint p-3 text-[14px]">
          <div className="flex flex-wrap items-center gap-2">
            {ch.kind === 'email' ? <Mail size={15} /> : ch.kind === 'profile' ? <Link2 size={15} /> : <MessageCircle size={15} />}
            <span>{t('editor.channel.to', { name: firstName(o.full_name) })}</span><span className="font-semibold break-all">{ch.value}</span>
            <Chip tone="blue">{t(ch.kind === 'profile' ? 'editor.channel.profileBadge' : 'editor.channel.foundOnWeb')}</Chip>
          </div>
          <p className="mt-1 text-[12px] text-ink2">{ch.attribution}{ch.source_url && <> · <a className="text-prov underline" href={ch.source_url} target="_blank" rel="noopener noreferrer">{t('editor.channel.source')}</a></>}{o.source_mode === 'fixture' && t('editor.channel.demoData')}</p>
          {ch.kind === 'profile' && <p className="mt-1 text-[13px] text-ink2">{t('editor.channel.profileHint')}</p>}
          {ch.kind !== 'profile' && o.strategy?.channel_reason && <p className="mt-1 text-[13px]"><span className="font-semibold text-primary">{t('editor.channel.recommended', { channel: email ? t('editor.channel.email') : t('editor.channel.whatsapp') })}</span>{o.strategy.channel_reason}</p>}
        </div>
      )}

      <div className="mt-3 rounded-2xl border border-line p-3 text-[13px]">
        <div className="font-semibold">{t('editor.origin.title')}</div>
        {origin ? <p className="mt-1">{origin.claim} <span className="text-ink2">· {origin.source?.title}{origin.date ? ` · ${origin.date}` : ''}</span></p> : <p className="mt-1 text-ink2">{t('editor.origin.none')}</p>}
        {o.strategy?.profile_basis && <p className="mt-1 text-prov"><span className="font-semibold">{t('editor.origin.strengths')}</span>{o.strategy.profile_basis}</p>}
        <p className="mt-1 text-ink2">{o.draft_trace_valid && !dirty ? t('editor.origin.traceValid') : t('editor.origin.traceEdited')}</p>
      </div>

      {noChannel ? (
        <p className="mt-4 rounded-xl bg-warnbg p-3 text-[14px] text-warn">{t('editor.noDraft')}</p>
      ) : (
        <div className="mt-4 space-y-3">
          {email && (
            <label className="block text-[13px] font-semibold">{t('editor.subject.label')} <span className="font-normal text-ink2">({subject.length}/120)</span>
              <input value={subject} maxLength={120} disabled={locked} onChange={e => setSubject(e.target.value)} className="mt-1 min-h-11 w-full rounded-xl border border-input px-3 text-[15px] font-normal disabled:bg-neutral" />
            </label>
          )}
          <label className="block text-[13px] font-semibold">{t('editor.body.label')} <span className="font-normal text-ink2">{t('editor.body.counter', { len: body.length, wc, min: wMin, max: wMax })}</span>
            <textarea value={body} maxLength={2000} rows={9} disabled={locked} onChange={e => setBody(e.target.value)} className="mt-1 w-full rounded-xl border border-input p-3 text-[15px] font-normal leading-relaxed disabled:bg-neutral" />
          </label>
          {issues.length > 0 && (
            <div className="rounded-xl bg-warnbg p-3 text-[13px] text-warn" role="status" aria-live="polite">
              <p className="font-semibold">{t('editor.style.title')}</p>
              <ul className="mt-1 list-disc pl-5">{issues.map(i => <li key={i}>{t(`editor.style.${i}` as never)}</li>)}</ul>
            </div>
          )}
          {body.trim() && (
            <details className="rounded-2xl border border-line bg-white p-3 text-[14px]">
              <summary className="cursor-pointer text-[13px] font-semibold text-primary">{t('editor.preview.title')}</summary>
              <div className="mt-2 border-t border-line pt-2">
                {email && <p className="text-[13px] text-ink2"><span className="font-semibold">{t('editor.send.to')}:</span> {ch?.value ?? ''}</p>}
                {email && <p className="text-[13px] text-ink2"><span className="font-semibold">{t('editor.subject.label')}:</span> {subject}</p>}
                <div className="mt-2 whitespace-pre-wrap break-words leading-relaxed">{body}</div>
              </div>
            </details>
          )}
        </div>
      )}

      {conflict && (
        <div role="alert" className="mt-3 rounded-xl bg-warnbg p-3 text-[14px] text-warn">{t('editor.conflict.text')} <button onClick={reload} className="ml-1 font-semibold underline">{t('editor.conflict.reload')}</button></div>
      )}
      {msg && <p role="status" className={`mt-3 rounded-xl p-3 text-[14px] ${msg.kind === 'ok' ? 'bg-tint text-primary' : 'bg-errbg text-err'}`}>{msg.text}</p>}
      {manual && <textarea readOnly value={manual} rows={6} onFocus={e => e.currentTarget.select()} className="mt-2 w-full rounded-xl border border-input p-3 text-[14px]" />}

      {showNote && (
        <details className="mt-4 rounded-2xl border border-line bg-white p-3 text-[14px]" open={!!o.note}>
          <summary className="min-h-6 cursor-pointer rounded text-[13px] font-semibold text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary">{t('editor.note.title')}</summary>
          <label className="mt-2 block text-[13px] font-semibold">{t('editor.note.label')} <span className="font-normal text-ink2">{t('editor.note.counter', { len: note.length })}</span>
            <textarea value={note} maxLength={1000} rows={3} onChange={e => { setNote(e.target.value); setNoteSaved(false); }} className="mt-1 w-full rounded-xl border border-input p-3 text-[15px] font-normal" />
          </label>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Btn onClick={saveNote} disabled={!noteDirty || !!busy}>{busy === 'note' ? <Spinner /> : null} {t('editor.note.save')}</Btn>
            <span className="text-[12px] text-ink2">{t('editor.note.private')}</span>
            <span role="status" className="text-[13px] font-semibold text-primary">{noteSaved && !noteDirty ? t('editor.note.saved') : ''}</span>
          </div>
        </details>
      )}

      {locked && !dnc && (
        <div className="mt-4 rounded-2xl border border-tintline bg-tint p-3">
          <div className="flex flex-wrap items-center gap-2">
            <Chip tone="blue">{t('editor.status.label', { status: t(`editor.status.${o.status}` as TKey) })}</Chip>
            {follow && <span className="text-[13px] font-semibold">{follow}</span>}
          </div>
          {NEXT[o.status] && (
            <div className="mt-3" role="group" aria-label={t('editor.status.nextTitle')}>
              <div className="text-[12px] font-semibold text-ink2">{t('editor.status.nextTitle')}</div>
              <div className="mt-1 flex flex-wrap gap-2">
                {NEXT[o.status].map(n => <Btn key={n.to} onClick={() => toStatus(n.to, 'strip')} disabled={!!busy}>{busy === `st-${n.to}` ? <Spinner /> : null} {t(n.label)}</Btn>)}
              </div>
            </div>
          )}
        </div>
      )}

      {askSent && approved && o.status === 'approved' && !dnc && (
        <div role="status" className="mt-3 rounded-2xl border border-tintline bg-tint p-3">
          <p className="text-[14px] font-semibold">{t('editor.sent.ask')}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Btn v="primary" onClick={() => toStatus('contacted', 'ask')} disabled={!!busy}>{busy === 'st-contacted' ? <Spinner /> : <Check size={16} />} {t('editor.sent.askYes')}</Btn>
            <Btn onClick={() => setAskSent(false)} disabled={!!busy}>{t('editor.sent.askNo')}</Btn>
          </div>
        </div>
      )}

      {!noChannel && (
        <div className="sticky bottom-16 z-10 -mx-4 mt-4 flex flex-wrap items-center gap-2 border-t border-line bg-white/95 px-4 py-3 backdrop-blur sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:p-0 lg:bottom-0">
          {dnc ? null : locked ? (sent ? <Chip tone="green" className="min-h-11 px-3 text-[13px]"><Check size={15} aria-hidden /> {t('editor.sent.badge', { email: o.sent_to ?? ch?.value ?? '', date: fmtDate(o.sent_at ?? o.contacted_at) })}</Chip> : null) : <>
          <Btn onClick={save} disabled={!dirty || !!busy || (email && !subject.trim()) || !body.trim()}>{busy === 'save' ? <Spinner /> : null} {t('editor.btn.save')}</Btn>
          {dirty && <span className="text-[12px] text-ink2">{t('editor.hint.saveFirst')}</span>}
          {!dirty && !approved && !incomplete && <Btn v="primary" onClick={approve} disabled={!!busy}>{busy === 'approve' ? <Spinner /> : <Check size={16} />} {t('editor.btn.approve')}</Btn>}
          {approved && <Btn v="primary" onClick={copy} disabled={!!busy}>{busy === 'copy' ? <Spinner /> : <Copy size={16} />} {t('editor.btn.copy')}</Btn>}
          {canSend && <button ref={sendBtn} type="button" onClick={openDlg} disabled={!!busy} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-mint px-4 text-[14px] font-semibold text-onmint transition duration-150 hover:bg-[#a6e6c2] active:scale-[0.98] disabled:opacity-50"><Send size={16} /> {t('editor.btn.send')}</button>}
          </>}
          <Btn v="ghost" onClick={onClose}>{t('editor.btn.close')}</Btn>
        </div>
      )}
      {locked && !dnc && <p className="mt-2 text-[12px] text-ink2">{t('editor.sent.locked')}</p>}
      <div className="mt-4 border-t border-line pt-3">
        {confirm ? (
          <div role="group" aria-labelledby="confirm-text" className="rounded-2xl border border-line bg-neutral p-3">
            <p id="confirm-text" className="text-[14px]">{t(confirm === 'dnc' ? 'editor.dnc.confirm' : 'editor.remove.confirm')}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <Btn onClick={confirm === 'dnc' ? doDnc : doRemove} disabled={!!busy} className="!bg-err !text-white hover:!opacity-90">{busy === 'dnc' || busy === 'remove' ? <Spinner /> : null} {t(confirm === 'dnc' ? 'editor.dnc.yes' : 'editor.remove.yes')}</Btn>
              <button ref={confirmNo} type="button" onClick={closeConfirm} disabled={!!busy} className="inline-flex min-h-11 items-center justify-center rounded-xl border border-input bg-white px-4 text-[14px] font-semibold hover:bg-neutral disabled:opacity-50">{t(confirm === 'dnc' ? 'editor.dnc.cancel' : 'editor.remove.cancel')}</button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap gap-x-4">
            {!dnc && <button ref={dncBtn} type="button" onClick={() => setConfirm('dnc')} disabled={!!busy} className="inline-flex min-h-11 items-center gap-1.5 rounded text-[13px] font-semibold text-ink2 underline-offset-2 hover:text-err hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-50"><Ban size={14} aria-hidden /> {t('editor.dnc.btn')}</button>}
            {!dnc && <button ref={removeBtn} type="button" onClick={() => setConfirm('remove')} disabled={!!busy} className="inline-flex min-h-11 items-center gap-1.5 rounded text-[13px] font-semibold text-ink2 underline-offset-2 hover:text-err hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-50"><Trash2 size={14} aria-hidden /> {t('editor.remove.btn')}</button>}
          </div>
        )}
      </div>
      <p className="mt-3 text-[12px] text-ink2">{t('editor.footer.neverSends')}</p>
      {dlg && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4" onMouseDown={e => { if (e.target === e.currentTarget && busy !== 'send') closeDlg(); }}>
          <div role="dialog" aria-modal="true" aria-labelledby="send-title" aria-describedby="send-intro" className="max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-white p-5 shadow-soft sm:rounded-3xl">
            <h3 id="send-title" className="text-[18px] font-bold">{t('editor.send.title')}</h3>
            <p id="send-intro" className="mt-1 text-[13px] text-ink2">{t('editor.send.intro')}</p>
            <dl className="mt-3 space-y-2 text-[14px]">
              <div><dt className="text-[12px] font-semibold text-ink2">{t('editor.send.from')}</dt><dd className="break-all font-semibold">{google?.email}</dd></div>
              <div><dt className="text-[12px] font-semibold text-ink2">{t('editor.send.to')}</dt><dd className="break-all font-semibold">{ch?.value}{ch?.source_url && <> · <a className="font-normal text-prov underline" href={ch.source_url} target="_blank" rel="noopener noreferrer">{t('editor.send.source')}</a></>}</dd></div>
              <div><dt className="text-[12px] font-semibold text-ink2">{t('editor.send.subject')}</dt><dd className="font-semibold">{o.subject}</dd></div>
              <div><dt className="text-[12px] font-semibold text-ink2">{t('editor.send.body')}</dt><dd className="mt-1 max-h-60 overflow-y-auto whitespace-pre-wrap rounded-xl border border-line bg-neutral p-3 text-[14px]">{o.body}</dd></div>
            </dl>
            <div role="alert">{sendErr && <p className="mt-3 rounded-xl bg-errbg p-3 text-[14px] text-err">{sendErr}</p>}</div>
            <div className="mt-4 flex flex-wrap justify-end gap-2">
              <button ref={cancelBtn} type="button" onClick={closeDlg} disabled={busy === 'send'} className="inline-flex min-h-11 items-center justify-center rounded-xl border border-input bg-white px-4 text-[14px] font-semibold hover:bg-neutral disabled:opacity-50">{t('editor.send.cancel')}</button>
              <Btn v="primary" onClick={send} disabled={busy === 'send'} aria-busy={busy === 'send'}>{busy === 'send' ? <><Spinner /> {t('editor.send.sending')}</> : <><Send size={16} /> {t('editor.send.confirm')}</>}</Btn>
            </div>
          </div>
        </div>
      )}
    </Card>
  );
}
