'use client';
import { useEffect, useRef, useState } from 'react';
import { Check, Copy, Mail, MessageCircle } from 'lucide-react';
import { confetti } from './util';
import type { OpportunityView, Scenario } from '@/types/ui';
import type { RepmeApi } from '@/services/repme-api';
import { Btn, Card, Chip, Spinner } from './ui';
import { PLACEHOLDER, firstName, uuid, words } from './util';

export function Editor({ o, api, scenario, onUpdated, onClose }: {
  o: OpportunityView; api: RepmeApi; scenario: Scenario; onUpdated: (o: OpportunityView) => void; onClose: () => void;
}) {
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
    if (!r.ok) return fail(r.code, r.message);
    onUpdated(r.data); setMsg({ kind: 'ok', text: 'Saved. Review and approve when ready.' });
  });
  const approve = () => run('approve', async () => {
    const r = await api.updateOpportunity({ id: o.id, action: 'approve', expected_version: o.draft_version });
    if (!r.ok) return fail(r.code, r.message);
    confetti(document.activeElement as HTMLElement); onUpdated(r.data); setMsg({ kind: 'ok', text: `Approved v${r.data.approved_version}. Copying doesn't send anything.` });
  });
  const copy = () => run('copy', async () => {
    const r = await api.updateOpportunity({ id: o.id, action: 'prepare_copy', expected_version: o.draft_version });
    if (!r.ok) return fail(r.code, r.message);
    const text = r.data.recommended_channel === 'email' ? `Subject: ${r.data.subject ?? ''}\n\n${r.data.body ?? ''}` : (r.data.body ?? '');
    try { await navigator.clipboard.writeText(text); } catch { setManual(text); setMsg({ kind: 'err', text: 'Could not access the clipboard. Select and copy the text below.' }); return; }
    const ev = await api.recordEvent({ id: o.id, request_id: uuid(), kind: 'exported', scenario, payload: { draft_version: r.data.draft_version } });
    confetti(document.activeElement as HTMLElement);
    setMsg({ kind: 'ok', text: ev.ok ? 'Copied. RepMe never sends messages.' : 'Copied. We couldn’t log the export activity.' });
  });
  const reload = () => run('reload', async () => { const d = await api.getDashboard('networking'); if (d.ok) { const f = d.data.opportunities.find(x => x.id === o.id); if (f) onUpdated(f); } });

  const status = dirty ? 'Unsaved changes' : incomplete ? 'Incomplete draft: can’t be approved' : approved ? `Approved v${o.approved_version}` : `Pending review · v${o.draft_version}`;
  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 ref={head} tabIndex={-1} className="text-[20px] font-bold outline-none">Draft for {firstName(o.full_name)}</h3>
        <Chip tone={approved ? 'green' : dirty || incomplete ? 'amber' : 'gray'}>{status}</Chip>
      </div>

      {ch && (
        <div className="mt-4 rounded-2xl border border-tintline bg-tint p-3 text-[14px]">
          <div className="flex flex-wrap items-center gap-2">
            {ch.kind === 'email' ? <Mail size={15} /> : <MessageCircle size={15} />}
            <span>To {firstName(o.full_name)}: </span><span className="font-semibold break-all">{ch.value}</span>
            <Chip tone="blue">Found on the web</Chip>
          </div>
          <p className="mt-1 text-[12px] text-ink2">{ch.attribution}{ch.source_url && <> · <a className="text-prov underline" href={ch.source_url} target="_blank" rel="noopener noreferrer">Source</a></>}{o.source_mode === 'fixture' && ' · Fictitious demo data'}</p>
          {o.strategy?.channel_reason && <p className="mt-1 text-[13px]"><span className="font-semibold text-primary">Channel recommended by RepMe · {email ? 'Email' : 'WhatsApp'}: </span>{o.strategy.channel_reason}</p>}
        </div>
      )}

      <div className="mt-3 rounded-2xl border border-line p-3 text-[13px]">
        <div className="font-semibold">Where this outreach comes from</div>
        {origin ? <p className="mt-1">{origin.claim} <span className="text-ink2">· {origin.source?.title}{origin.date ? ` · ${origin.date}` : ''}</span></p> : <p className="mt-1 text-ink2">No sourced opening fact is linked to this draft.</p>}
        {o.strategy?.profile_basis && <p className="mt-1 text-prov"><span className="font-semibold">Your strengths used: </span>{o.strategy.profile_basis}</p>}
        <p className="mt-1 text-ink2">{o.draft_trace_valid && !dirty ? 'The text matches the original draft, so it opens with a verified fact.' : 'You edited the text, so we can no longer claim it is backed by the source.'}</p>
      </div>

      {noChannel ? (
        <p className="mt-4 rounded-xl bg-warnbg p-3 text-[14px] text-warn">This opportunity has no draft: it needs a recommended status and a direct professional channel.</p>
      ) : (
        <div className="mt-4 space-y-3">
          {email && (
            <label className="block text-[13px] font-semibold">Subject <span className="font-normal text-ink2">({subject.length}/120)</span>
              <input value={subject} maxLength={120} onChange={e => setSubject(e.target.value)} className="mt-1 min-h-11 w-full rounded-xl border border-input px-3 text-[15px] font-normal" />
            </label>
          )}
          <label className="block text-[13px] font-semibold">Message <span className="font-normal text-ink2">({body.length}/2000 · {wc} words, aim for {wMin}–{wMax})</span>
            <textarea value={body} maxLength={2000} rows={9} onChange={e => setBody(e.target.value)} className="mt-1 w-full rounded-xl border border-input p-3 text-[15px] font-normal leading-relaxed" />
          </label>
        </div>
      )}

      {conflict && (
        <div role="alert" className="mt-3 rounded-xl bg-warnbg p-3 text-[14px] text-warn">This draft changed in another tab. Your text is still here. <button onClick={reload} className="ml-1 font-semibold underline">Load current version</button></div>
      )}
      {msg && <p role="status" className={`mt-3 rounded-xl p-3 text-[14px] ${msg.kind === 'ok' ? 'bg-tint text-primary' : 'bg-errbg text-err'}`}>{msg.text}</p>}
      {manual && <textarea readOnly value={manual} rows={6} onFocus={e => e.currentTarget.select()} className="mt-2 w-full rounded-xl border border-input p-3 text-[14px]" />}

      {!noChannel && (
        <div className="sticky bottom-16 z-10 -mx-4 mt-4 flex flex-wrap items-center gap-2 border-t border-line bg-white/95 px-4 py-3 backdrop-blur sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:p-0 lg:bottom-0">
          <Btn onClick={save} disabled={!dirty || !!busy || (email && !subject.trim()) || !body.trim()}>{busy === 'save' ? <Spinner /> : null} Save changes</Btn>
          {dirty && <span className="text-[12px] text-ink2">Save before approving</span>}
          {!dirty && !approved && !incomplete && <Btn v="primary" onClick={approve} disabled={!!busy}>{busy === 'approve' ? <Spinner /> : <Check size={16} />} Approve</Btn>}
          {approved && <Btn v="primary" onClick={copy} disabled={!!busy}>{busy === 'copy' ? <Spinner /> : <Copy size={16} />} Copy</Btn>}
          <Btn v="ghost" onClick={onClose}>Close</Btn>
        </div>
      )}
      <p className="mt-3 text-[12px] text-ink2">Copying doesn&apos;t send anything or log contact. RepMe never sends messages.</p>
    </Card>
  );
}
