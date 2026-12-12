'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronDown, Copy, ExternalLink, Link2, Mail, MessageCircle, Search } from 'lucide-react';
import { useT } from '@/i18n';
import type { T } from '@/i18n';
import { errText } from '@/i18n/errors';
import type { RepmeApi } from '@/services/repme-api';
import type { OpportunityView, PipelineStatus } from '@/types/ui';
import { Avatar, Btn, Card, Chip, ComplementChip, PlaceChip, Spinner } from './ui';
import { channelLabel } from './util';

type Bucket = 'approved' | 'contacted' | 'replied' | 'meeting' | 'closed' | 'dnc';
type Filter = 'all' | Bucket;
const FILTERS: Filter[] = ['all', 'approved', 'contacted', 'replied', 'meeting', 'closed', 'dnc'];
const NOTE_MAX = 1000;
const TONE: Record<Bucket, 'gray' | 'blue' | 'green' | 'red'> = { approved: 'gray', contacted: 'blue', replied: 'green', meeting: 'green', closed: 'gray', dnc: 'red' };

const bucketOf = (o: OpportunityView): Bucket | null => {
  switch (o.status) {
    case 'approved': return 'approved';
    case 'contacted': return 'contacted';
    case 'replied': case 'meeting_proposed': return 'replied';
    case 'meeting_confirmed': return 'meeting';
    case 'closed': return 'closed';
    case 'do_not_contact': return 'dnc';
    default: return null;
  }
};
const dayStart = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
/** Whole calendar days from today to the date (negative = past). */
const dayDiff = (iso: string) => Math.round((dayStart(new Date(iso)) - dayStart(new Date())) / 864e5);
const isDue = (o: OpportunityView) => o.status === 'contacted' && !!o.next_action_at && Date.parse(o.next_action_at) <= Date.now();
const msgText = (o: OpportunityView) => [o.subject, o.body].filter(Boolean).join('\n\n');

function dateLine(t: T, o: OpportunityView): string | null {
  if (o.status === 'contacted' && o.contacted_at) {
    const n = -dayDiff(o.contacted_at);
    return n <= 0 ? t('contacts.sent.today') : t('contacts.sent.ago', { count: n });
  }
  if (o.status === 'replied' && o.replied_at) {
    const n = -dayDiff(o.replied_at);
    return n <= 0 ? t('contacts.replied.today') : t('contacts.replied.ago', { count: n });
  }
  return null;
}
function followLine(t: T, o: OpportunityView): { text: string; late: boolean } | null {
  if (o.status !== 'contacted' || !o.next_action_at) return null;
  const n = dayDiff(o.next_action_at);
  if (n === 0) return { text: t('contacts.follow.today'), late: isDue(o) };
  return n > 0 ? { text: t('contacts.follow.in', { count: n }), late: false } : { text: t('contacts.follow.overdue', { count: -n }), late: true };
}

const ChannelIcon = ({ o }: { o: OpportunityView }) => o.recommended_channel === 'whatsapp' ? <MessageCircle size={12} /> : o.recommended_channel && o.recommended_channel !== 'email' ? <Link2 size={12} /> : <Mail size={12} />;

function ContactRow({ o, api, open, onToggle, onUpdate, onRemove }: { o: OpportunityView; api: RepmeApi; open: boolean; onToggle: () => void; onUpdate: (o: OpportunityView) => void; onRemove: (id: string) => void }) {
  const t = useT();
  const b = bucketOf(o);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [note, setNote] = useState(o.note ?? '');
  const [savedNote, setSavedNote] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<'dnc' | 'del' | null>(null);
  const [copied, setCopied] = useState(false);
  const [manual, setManual] = useState(false);
  const ta = useRef<HTMLTextAreaElement>(null);
  const text = msgText(o);
  const follow = followLine(t, o), sent = dateLine(t, o);
  useEffect(() => { setNote(o.note ?? ''); }, [o.note]);
  useEffect(() => { if (manual) ta.current?.select(); }, [manual]);

  const run = async <D,>(key: string, call: () => Promise<{ ok: true; data: D } | { ok: false; code?: string; message: string }>, done: (d: D) => void) => {
    setBusy(key); setErr(null);
    const r = await call();
    setBusy(null);
    if (r.ok) done(r.data); else setErr(errText(t, r.code, r.message));
  };
  const status = (s: PipelineStatus) => run(s, () => api.setStatus({ id: o.id, status: s, expected_version: o.draft_version }), d => { setConfirm(null); onUpdate(d); });
  const copy = async () => {
    setErr(null);
    try { await navigator.clipboard.writeText(text); setCopied(true); setManual(false); setTimeout(() => setCopied(false), 2000); }
    catch { setManual(true); }
  };

  const actions: [PipelineStatus, string, 'primary' | 'secondary'][] =
    o.status === 'approved' ? [['contacted', t('contacts.a.sent'), 'primary']]
    : o.status === 'contacted' ? [['replied', t('contacts.a.replied'), 'primary'], ['meeting_confirmed', t('contacts.a.meeting'), 'secondary'], ['closed', t('contacts.a.closeNoReply'), 'secondary']]
    : o.status === 'replied' || o.status === 'meeting_proposed' ? [['meeting_confirmed', t('contacts.a.meeting'), 'primary'], ['closed', t('contacts.a.close'), 'secondary']]
    : o.status === 'meeting_confirmed' ? [['closed', t('contacts.a.close'), 'secondary']]
    : [];
  const bodyId = `contact-${o.id}`;

  return (
    <li id={`row-${o.id}`} className="rounded-2xl border border-line bg-surface p-3 shadow-soft sm:p-4">
      <div className="flex items-start gap-3">
        <Avatar name={o.full_name} url={o.photo_url} oid={o.id} size={40} />
        <div className="min-w-0 flex-1">
          <div className="truncate text-[14px] font-bold">{o.full_name}</div>
          <div className="truncate text-[12px] text-ink2">{[o.role, o.organization].filter(Boolean).join(' · ')}</div><PlaceChip o={o} /><ComplementChip o={o} />
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <Chip tone={b ? TONE[b] : 'gray'}>{t(`contacts.s.${b ?? 'other'}` as never)}</Chip>
            <Chip tone="gray"><ChannelIcon o={o} /> {channelLabel(t, o)}</Chip>
            {sent && <span className="text-[12px] text-ink2">{sent}</span>}
            {follow && <span className={`text-[12px] ${follow.late ? 'font-semibold text-warn' : 'text-ink2'}`}>{follow.text}</span>}
          </div>
        </div>
        <button type="button" onClick={onToggle} aria-expanded={open} aria-controls={bodyId} aria-label={t(open ? 'contacts.collapse' : 'contacts.expand', { name: o.full_name })}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-input bg-surface hover:bg-neutral focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
          <ChevronDown size={18} className={`transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden />
        </button>
      </div>

      {(o.status === 'meeting_confirmed' || (o.status === 'closed' && o.meeting_confirmed_at)) && (
        <div className="mt-3 rounded-xl bg-tint p-3">
          <p className="text-[13px] font-semibold">{o.outcome ? t(`contacts.out.${o.outcome}` as never) : t('contacts.out.ask')}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {(['collab', 'keep_in_touch', 'no_match'] as const).map(k => <button key={k} type="button" disabled={!!busy} aria-pressed={o.outcome === k} onClick={() => run(k, () => api.setOutcome({ id: o.id, outcome: k, expected_version: o.draft_version }), d => onUpdate(d))}
              className={`min-h-11 rounded-xl border px-3 text-[13px] font-semibold ${o.outcome === k ? 'border-primary bg-surface text-primary' : 'border-input bg-surface'}`}>{t(`contacts.out.${k}` as never)}</button>)}
          </div>
        </div>
      )}

      {open && (
        <div id={bodyId} className="mt-4 space-y-4 border-t border-line pt-4">
          <section aria-label={t('contacts.msg.title')}>
            {text ? (
              <div className="rounded-xl bg-neutral p-3 text-[13px]">
                {o.subject && <p className="break-words font-semibold"><span className="text-ink2">{t('contacts.msg.subject')}: </span>{o.subject}</p>}
                {o.body && <p className="mt-2 whitespace-pre-wrap break-words">{o.body}</p>}
              </div>
            ) : <p className="text-[13px] text-ink2">{t('contacts.msg.none')}</p>}
            {manual && <div className="mt-2"><p className="text-[12px] text-ink2">{t('contacts.msg.copyManual')}</p><textarea ref={ta} readOnly value={text} rows={5} aria-label={t('contacts.msg.title')} className="mt-1 w-full rounded-xl border border-input p-2 text-[13px]" /></div>}
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {text && <Btn onClick={copy}><Copy size={16} /> {copied ? t('contacts.msg.copied') : t('contacts.msg.copy')}</Btn>}
              {o.profile_url && <a href={o.profile_url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-1 rounded-xl px-2 text-[13px] font-semibold text-primary underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"><ExternalLink size={14} /> {t('contacts.msg.source')}</a>}
              <span className="sr-only" role="status">{copied ? t('contacts.msg.copied') : ''}</span>
            </div>
          </section>

          {actions.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {actions.map(([s, label, v]) => <Btn key={s} v={v} disabled={!!busy} onClick={() => status(s)}>{busy === s && <Spinner />}{label}</Btn>)}
              {o.status === 'contacted' && o.recommended_channel === 'email' && <Btn disabled={!!busy} onClick={() => run('bounced', () => api.markBounced({ id: o.id, expected_version: o.draft_version }), d => onUpdate(d))}>{busy === 'bounced' && <Spinner />}{t('contacts.a.bounced')}</Btn>}
            </div>
          )}

          <div>
            <label htmlFor={`note-${o.id}`} className="text-[13px] font-semibold">{t('contacts.note.label')}</label>
            <textarea id={`note-${o.id}`} value={note} maxLength={NOTE_MAX} rows={3} onChange={e => { setNote(e.target.value); setSavedNote(null); }}
              className="mt-1 w-full rounded-xl border border-input bg-surface p-2 text-[14px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary" />
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <span className="text-[12px] text-ink2">{t('contacts.note.hint')}</span>
              <span className="ml-auto text-[12px] text-ink2">{t('contacts.note.count', { n: note.length })}</span>
              <Btn disabled={!!busy || note === (o.note ?? '')} onClick={() => run('note', () => api.setNote({ id: o.id, note, expected_version: o.draft_version }), d => { onUpdate(d); setSavedNote(t('contacts.note.saved')); })}>{busy === 'note' && <Spinner />}{t('contacts.note.save')}</Btn>
            </div>
            {savedNote && <p role="status" className="mt-1 text-[12px] text-primary">{savedNote}</p>}
          </div>

          <div className="space-y-2 border-t border-line pt-3">
            {confirm ? (
              <div className="rounded-xl bg-warnbg p-3">
                <p className="text-[13px] text-warn">{t(confirm === 'dnc' ? 'contacts.dnc.confirm' : 'contacts.del.confirm')}</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {confirm === 'dnc'
                    ? <Btn v="primary" disabled={!!busy} onClick={() => run('dnc', () => api.doNotContact({ id: o.id, expected_version: o.draft_version }), d => { setConfirm(null); onUpdate(d); })}>{busy === 'dnc' && <Spinner />}{t('contacts.dnc.yes')}</Btn>
                    : <Btn v="primary" disabled={!!busy} onClick={() => run('del', () => api.deleteOpportunity(o.id), () => onRemove(o.id))}>{busy === 'del' && <Spinner />}{t('contacts.del.yes')}</Btn>}
                  <Btn disabled={!!busy} onClick={() => setConfirm(null)}>{t('contacts.cancel')}</Btn>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap gap-2">
                {o.status !== 'do_not_contact' && <Btn v="ghost" onClick={() => { setErr(null); setConfirm('dnc'); }}>{t('contacts.dnc.btn')}</Btn>}
                {o.status !== 'do_not_contact' && <Btn v="ghost" onClick={() => { setErr(null); setConfirm('del'); }}>{t('contacts.del.btn')}</Btn>}
              </div>
            )}
          </div>

          <div role="alert">{err && <p className="rounded-xl bg-errbg p-3 text-[13px] text-err">{err}</p>}</div>
        </div>
      )}
    </li>
  );
}

export function Contacts({ api, live, onDueChange }: { api: RepmeApi; live: boolean; onDueChange?: (n: number) => void; onOpen?: (o: OpportunityView) => void }) {
  const t = useT();
  const [items, setItems] = useState<OpportunityView[] | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [f, setF] = useState<Filter>('all');
  const [openIds, setOpenIds] = useState<string[]>([]);
  const alive = useRef(true);

  const load = useCallback(async () => {
    setLoadErr(null); setItems(null);
    const r = await api.getContacts();
    if (!alive.current) return;
    if (r.ok) setItems(r.data.contacts); else { setItems([]); setLoadErr(errText(t, r.code, r.message)); }
  }, [api, t]);
  useEffect(() => { alive.current = true; if (live) load(); else setItems([]); return () => { alive.current = false; }; }, [live, load]);

  useEffect(() => { if (items) onDueChange?.(items.filter(isDue).length); }, [items, onDueChange]);

  const update = (o: OpportunityView) => setItems(l => l && l.map(x => x.id === o.id ? o : x));
  const remove = (id: string) => setItems(l => l && l.filter(x => x.id !== id));
  const toggle = (id: string) => setOpenIds(s => s.includes(id) ? s.filter(x => x !== id) : [...s, id]);
  const viewMessage = (id: string) => { setOpenIds(s => s.includes(id) ? s : [...s, id]); setF('all'); setQ(''); setTimeout(() => document.getElementById(`row-${id}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 50); };

  const all = items ?? [];
  const count = (k: Filter) => k === 'all' ? all.length : all.filter(o => bucketOf(o) === k).length;
  const needle = q.trim().toLowerCase();
  const shown = all.filter(o => (f === 'all' || bucketOf(o) === f) && (!needle || `${o.full_name} ${o.organization ?? ''}`.toLowerCase().includes(needle)));
  const due = all.filter(isDue);

  return (
    <div className="space-y-4">
      <Card>
        <h1 className="text-[22px] font-bold">{t('contacts.title')}</h1>
        <p className="mt-1 text-[14px] text-ink2">{t('contacts.intro')}</p>
        {live && items === null && <p className="mt-4 flex items-center gap-2 text-[14px] text-ink2" role="status"><Spinner /> {t('contacts.loading')}</p>}
        {loadErr && <div role="alert" className="mt-4 rounded-2xl bg-errbg p-4 text-[14px] text-err">{loadErr}<div className="mt-2"><Btn onClick={load}>{t('contacts.retry')}</Btn></div></div>}
        {items && !loadErr && all.length === 0 && <p className="mt-4 text-[14px] text-ink2">{t(live ? 'contacts.empty' : 'contacts.emptyDemo')}</p>}
        {all.length > 0 && (
          <>
            <div className="relative mt-4">
              <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink2" aria-hidden />
              <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder={t('contacts.search')} aria-label={t('contacts.search')}
                className="min-h-11 w-full rounded-xl border border-input bg-surface pl-9 pr-3 text-[14px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary" />
            </div>
            <div className="-mx-3 mt-3 flex gap-2 overflow-x-auto px-3 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:mx-0 sm:flex-wrap sm:px-0" role="group" aria-label={t('contacts.filters')}>
              {FILTERS.map(k => (
                <button key={k} type="button" onClick={() => setF(k)} aria-pressed={f === k}
                  className={`min-h-11 shrink-0 rounded-full border px-3 text-[13px] font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${f === k ? 'border-ink bg-ink text-bg' : 'border-input bg-surface'}`}>
                  {t(`contacts.f.${k}` as never)} <span className="opacity-70">{count(k)}</span>
                </button>
              ))}
            </div>
          </>
        )}
      </Card>

      {due.length > 0 && (
        <section aria-label={t('contacts.due.title')} className="rounded-2xl border border-warn/40 bg-warnbg p-4">
          <h2 className="text-[15px] font-bold text-warn">{t('contacts.due.title')}</h2>
          <ul className="mt-2 space-y-2">
            {due.map(o => (
              <li key={o.id} className="flex flex-col gap-2 rounded-xl bg-surface p-3 sm:flex-row sm:items-center">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[14px] font-bold">{o.full_name}</div>
                  <div className="text-[13px] text-ink3">{t('contacts.due.text', { count: Math.max(1, o.contacted_at ? -dayDiff(o.contacted_at) : 1) })}</div>
                </div>
                <Btn onClick={() => viewMessage(o.id)}>{t('contacts.due.view')}</Btn>
              </li>
            ))}
          </ul>
        </section>
      )}

      {all.length > 0 && (
        <ul className="space-y-3">
          {shown.map(o => <ContactRow key={o.id} o={o} api={api} open={openIds.includes(o.id)} onToggle={() => toggle(o.id)} onUpdate={update} onRemove={remove} />)}
          {!shown.length && <li className="text-[13px] text-ink2">{t('contacts.noMatch')}</li>}
        </ul>
      )}
    </div>
  );
}
