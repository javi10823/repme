'use client';
import { useState } from 'react';
import { decisionReason, gateReason } from '@/i18n/reasons';
import { useT } from '@/i18n';
import type { TKey } from '@/i18n/dict';
import { Link2, Mail, MessageCircle } from 'lucide-react';
import type { OpportunityView } from '@/types/ui';
import { Avatar, Chip } from './ui';
import { channelLabel, decisionLabel, placeLabel, ringLabel } from './util';

const STATUS_TONE = { contacted: 'blue', replied: 'green', meeting_proposed: 'mint', meeting_confirmed: 'mint', closed: 'gray', do_not_contact: 'red' } as const;
/** Pipeline chip for statuses past "approved"; null for candidate/approved. */
export function StatusChip({ o }: { o: OpportunityView }) {
  const t = useT();
  if (!(o.status in STATUS_TONE)) return null;
  const k = o.status as keyof typeof STATUS_TONE;
  return <Chip tone={STATUS_TONE[k]}>{t(`opps.status.${k}` as TKey)}</Chip>;
}

type F = 'all' | 'rec' | 'pending' | 'other';
export function OppList({ items, selectedId, onSelect }: { items: OpportunityView[]; selectedId: string | null; onSelect: (id: string) => void }) {
  const t = useT();
  const [f, setF] = useState<F>('all');
  const rec = (o: OpportunityView) => o.decision === 'selected' && !o.skipped;
  const pend = items.filter(o => o.decision === 'pending_contact');
  const shown = items.filter(o => f === 'all' ? true : f === 'rec' ? rec(o) : f === 'pending' ? o.decision === 'pending_contact' : !rec(o) && o.decision !== 'pending_contact');
  const tabs: [F, string, number][] = [['all', t('opps.list.all'), items.length], ['rec', t('opps.list.rec'), items.filter(rec).length], ...(pend.length ? [['pending', t('opps.list.pending'), pend.length] as [F, string, number]] : []), ['other', t('opps.list.other'), items.filter(o => !rec(o) && o.decision !== 'pending_contact').length]];
  return (
    <aside aria-label={t('opps.list.title')}>
      <h3 className="mb-2 text-[13px] font-bold text-ink3">{t('opps.list.title')}</h3>
      <div className="mb-3 flex flex-wrap gap-2">
        {tabs.map(([k, l, n]) => (
          <button key={k} onClick={() => setF(k)} aria-pressed={f === k} className={`min-h-9 rounded-full border px-3 text-[13px] font-semibold ${f === k ? 'border-ink bg-ink text-white' : 'border-input bg-white'}`}>{l} <span className="opacity-70">{n}</span></button>
        ))}
      </div>
      <div className="space-y-3">
        {shown.map((o, idx) => (
          <button key={o.id} style={{ animationDelay: `${idx * 70}ms` }} onClick={() => onSelect(o.id)} aria-current={selectedId === o.id} className={`rm-in w-full rounded-2xl border bg-white p-3 text-left shadow-soft transition hover:-translate-y-0.5 ${selectedId === o.id ? 'border-primary ring-1 ring-primary' : 'border-line'}`}>
            <div className="flex items-start gap-3">
              <Avatar name={o.full_name} oid={o.id} size={40} />
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-2"><span className="truncate text-[14px] font-bold">{o.full_name}</span><span className="shrink-0 text-[12px] text-ink2">{t('opps.list.score', { n: o.final_score })}</span></div>
                <div className="truncate text-[12px] text-ink2">{[o.role, o.organization].filter(Boolean).join(' · ')}</div>
              </div>
            </div>
            <p className="mt-2 line-clamp-2 text-[13px] text-ink3">{o.strategy?.why_this_person && o.decision === 'selected' ? o.strategy.why_this_person : decisionReason(t, o)}</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <Chip tone={o.decision === 'selected' && !o.skipped ? 'green' : o.decision === 'rejected' ? 'red' : o.decision === 'pending_contact' ? 'amber' : 'gray'}>{decisionLabel(t, o)}</Chip>
              {ringLabel(t, o) && <Chip tone={ringLabel(t, o)!.ring === 1 ? 'mint' : ringLabel(t, o)!.ring === 2 ? 'amber' : 'gray'}>{ringLabel(t, o)!.text}</Chip>}
              {placeLabel(t, o) && <Chip tone="gray">{placeLabel(t, o)}</Chip>}
              <Chip tone="gray">{o.recommended_channel === 'whatsapp' ? <MessageCircle size={12} /> : o.recommended_channel === 'profile' ? <Link2 size={12} /> : <Mail size={12} />} {channelLabel(t, o)}</Chip>
              <StatusChip o={o} />
              {o.approved_version !== null && o.approved_version === o.draft_version && !(o.status in STATUS_TONE) && <Chip tone="green">{t('opps.list.approved', { n: o.approved_version })}</Chip>}
            </div>
          </button>
        ))}
        {!shown.length && <p className="text-[13px] text-ink2">{t('opps.list.empty')}</p>}
      </div>
      <p className="mt-3 text-[12px] text-ink2">{t('opps.list.note')}</p>
    </aside>
  );
}
