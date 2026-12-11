'use client';
import { useEffect, useRef, useState } from 'react';
import { Check, Copy, Mail, MessageCircle } from 'lucide-react';
import { useT } from '@/i18n';
import { errText } from '@/i18n/errors';
import { confetti } from './util';
import type { OpportunityView, Scenario } from '@/types/ui';
import type { RepmeApi } from '@/services/repme-api';
import { Btn, Card, Chip, Spinner } from './ui';
import { PLACEHOLDER, firstName, uuid, words } from './util';

export function Editor({ o, api, scenario, onUpdated, onClose }: {
  o: OpportunityView; api: RepmeApi; scenario: Scenario; onUpdated: (o: OpportunityView) => void; onClose: () => void;
}) {
  const t = useT();
  const [subject, setSubject] = useState(o.subject ?? '');
  const [body, setBody] = useState(o.body ?? '');
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [conflict, setConflict] = useState(false);
  const [manual, setManual] = useState<string | null>(null);
  const head = useRef<HTMLHeadingElement>(null);
  useEffect(() => { head.current?.focus(); head.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, []);
  useEffect(() => { setSubject(o.subject ?? ''); setBody(o.body ?? ''); setConflict(false); setMsg(null); setManual(null); }, [o.id, o.draft_version]);

  const email = o.recommended_channel === 'email';
  const ch = o.contact_channels.find(c => c.kind === o.recommended_channel) ?? o.contact_channels[0];
  const dirty = body !== (o.body ?? '') || (email && subject !== (o.subject ?? ''));
  const approved = o.review_status === 'ready' && o.approved_version === o.draft_version && !dirty;
  const incomplete = !body.trim() || PLACEHOLDER.test(body) || (email && (!subject.trim() || PLACEHOLDER.test(subject)));
  const noChannel = o.contact_status !== 'available' || !ch || o.decision !== 'selected';
  const [wMin, wMax] = email ? [70, 120] : [35, 80];
  const wc = words(body);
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
  });
  const reload = () => run('reload', async () => { const d = await api.getDashboard('networking'); if (d.ok) { const f = d.data.opportunities.find(x => x.id === o.id); if (f) onUpdated(f); } });

  const status = dirty ? t('editor.status.unsaved') : incomplete ? t('editor.status.incomplete') : approved ? t('editor.status.approved', { n: o.approved_version ?? '' }) : t('editor.status.pending', { n: o.draft_version });
  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 ref={head} tabIndex={-1} className="text-[20px] font-bold outline-none">{t('editor.heading', { name: firstName(o.full_name) })}</h3>
        <Chip tone={approved ? 'green' : dirty || incomplete ? 'amber' : 'gray'}>{status}</Chip>
      </div>

      {ch && (
        <div className="mt-4 rounded-2xl border border-tintline bg-tint p-3 text-[14px]">
          <div className="flex flex-wrap items-center gap-2">
            {ch.kind === 'email' ? <Mail size={15} /> : <MessageCircle size={15} />}
            <span>{t('editor.channel.to', { name: firstName(o.full_name) })}</span><span className="font-semibold break-all">{ch.value}</span>
            <Chip tone="blue">{t('editor.channel.foundOnWeb')}</Chip>
          </div>
          <p className="mt-1 text-[12px] text-ink2">{ch.attribution}{ch.source_url && <> · <a className="text-prov underline" href={ch.source_url} target="_blank" rel="noopener noreferrer">{t('editor.channel.source')}</a></>}{o.source_mode === 'fixture' && t('editor.channel.demoData')}</p>
          {o.strategy?.channel_reason && <p className="mt-1 text-[13px]"><span className="font-semibold text-primary">{t('editor.channel.recommended', { channel: email ? t('editor.channel.email') : t('editor.channel.whatsapp') })}</span>{o.strategy.channel_reason}</p>}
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
              <input value={subject} maxLength={120} onChange={e => setSubject(e.target.value)} className="mt-1 min-h-11 w-full rounded-xl border border-input px-3 text-[15px] font-normal" />
            </label>
          )}
          <label className="block text-[13px] font-semibold">{t('editor.body.label')} <span className="font-normal text-ink2">{t('editor.body.counter', { len: body.length, wc, min: wMin, max: wMax })}</span>
            <textarea value={body} maxLength={2000} rows={9} onChange={e => setBody(e.target.value)} className="mt-1 w-full rounded-xl border border-input p-3 text-[15px] font-normal leading-relaxed" />
          </label>
        </div>
      )}

      {conflict && (
        <div role="alert" className="mt-3 rounded-xl bg-warnbg p-3 text-[14px] text-warn">{t('editor.conflict.text')} <button onClick={reload} className="ml-1 font-semibold underline">{t('editor.conflict.reload')}</button></div>
      )}
      {msg && <p role="status" className={`mt-3 rounded-xl p-3 text-[14px] ${msg.kind === 'ok' ? 'bg-tint text-primary' : 'bg-errbg text-err'}`}>{msg.text}</p>}
      {manual && <textarea readOnly value={manual} rows={6} onFocus={e => e.currentTarget.select()} className="mt-2 w-full rounded-xl border border-input p-3 text-[14px]" />}

      {!noChannel && (
        <div className="sticky bottom-16 z-10 -mx-4 mt-4 flex flex-wrap items-center gap-2 border-t border-line bg-white/95 px-4 py-3 backdrop-blur sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:p-0 lg:bottom-0">
          <Btn onClick={save} disabled={!dirty || !!busy || (email && !subject.trim()) || !body.trim()}>{busy === 'save' ? <Spinner /> : null} {t('editor.btn.save')}</Btn>
          {dirty && <span className="text-[12px] text-ink2">{t('editor.hint.saveFirst')}</span>}
          {!dirty && !approved && !incomplete && <Btn v="primary" onClick={approve} disabled={!!busy}>{busy === 'approve' ? <Spinner /> : <Check size={16} />} {t('editor.btn.approve')}</Btn>}
          {approved && <Btn v="primary" onClick={copy} disabled={!!busy}>{busy === 'copy' ? <Spinner /> : <Copy size={16} />} {t('editor.btn.copy')}</Btn>}
          <Btn v="ghost" onClick={onClose}>{t('editor.btn.close')}</Btn>
        </div>
      )}
      <p className="mt-3 text-[12px] text-ink2">{t('editor.footer.neverSends')}</p>
    </Card>
  );
}
