'use client';
import { useEffect, useRef, type KeyboardEvent } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, FileText, Globe, Link2, Mail, MessageCircle, Phone } from 'lucide-react';
import { useT } from '@/i18n';
import { decisionReason } from '@/i18n/reasons';
import type { TKey } from '@/i18n/dict';
import type { OpportunityView } from '@/types/ui';
import { ringOf } from '@/lib/affinity';
import { Avatar, Chip, ComplementChip, PlaceChip, RING_COLOR, RingChip } from './ui';
import { deriveChannels, type ChannelKind } from './channelActions';
import { decisionLabel } from './util';

export const CHANNEL_ICON: Record<ChannelKind, typeof Mail> = {
  email: Mail, whatsapp: MessageCircle, phone: Phone, website: Globe, contact_form: FileText, linkedin: Link2,
  github: Link2, x: Link2, instagram: Link2, calendar: CalendarDays, other: Link2,
};

/** Overdue follow-up: sent, and the follow-up date has passed. */
export const isFollowDue = (o: OpportunityView, now = Date.now()) => o.status === 'contacted' && !!o.next_action_at && Date.parse(o.next_action_at) <= now;
/** Still to contact: recommended, not skipped, not sent yet. */
export const isTodo = (o: OpportunityView) => o.decision === 'selected' && !o.skipped && (o.status === 'candidate' || o.status === 'approved');
export const hasChannel = (o: OpportunityView) => o.contact_status === 'available' && deriveChannels(o).length > 0;

type Row = { o: OpportunityView; chip: 'follow' | 'ready' | 'noChannel' | null };

function rowsOf(follow: OpportunityView[], todo: OpportunityView[]): { follow: Row[]; todo: Row[] } {
  return {
    follow: follow.map(o => ({ o, chip: 'follow' })),
    todo: todo.map(o => ({ o, chip: !hasChannel(o) ? 'noChannel' : o.status === 'approved' ? 'ready' : null })),
  };
}

/**
 * Work queue: "Seguimiento" (overdue, first) and "Por contactar". Rows are buttons inside a <nav> with aria-current.
 * J/K (and the arrow keys) move through the rows only while focus is inside the list: no global listener.
 */
export function Queue({ follow, todo, selectedId, onSelect, others, skipped, othersOpen, onOthers }: {
  follow: OpportunityView[]; todo: OpportunityView[]; selectedId: string | null;
  /** `keys` = moved with J/K: select without leaving the list (and without opening the full-screen person on mobile). */
  onSelect: (id: string, keys: boolean) => void;
  others: number; skipped: number; othersOpen: boolean; onOthers: () => void;
}) {
  const t = useT();
  const nav = useRef<HTMLElement>(null);
  const rows = rowsOf(follow, todo);

  const onKey = (e: KeyboardEvent<HTMLElement>) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const k = e.key;
    const dir = k === 'j' || k === 'J' || k === 'ArrowDown' ? 1 : k === 'k' || k === 'K' || k === 'ArrowUp' ? -1 : 0;
    if (!dir || !nav.current) return;
    const btns = [...nav.current.querySelectorAll<HTMLButtonElement>('button[data-qid]')];
    if (!btns.length) return;
    e.preventDefault();
    const cur = btns.indexOf(document.activeElement as HTMLButtonElement);
    const from = cur >= 0 ? cur : btns.findIndex(b => b.dataset.qid === selectedId);
    const next = btns[Math.min(btns.length - 1, Math.max(0, (from < 0 ? (dir > 0 ? -1 : btns.length) : from) + dir))];
    next.focus();
    if (next.dataset.qid) onSelect(next.dataset.qid, true);
  };

  const section = (id: string, label: string, list: Row[]) => list.length > 0 && (
    <div>
      <h2 id={id} className="px-1 text-[12px] font-bold uppercase tracking-wide text-ink2">{t('opps.queue.count', { label, n: list.length })}</h2>
      <ul aria-labelledby={id} className="mt-1 space-y-1">
        {list.map(({ o, chip }) => {
          const ch = deriveChannels(o)[0];
          const Icon = ch ? CHANNEL_ICON[ch.kind] : null;
          const current = selectedId === o.id;
          return (
            <li key={o.id}>
              <button
                type="button" data-qid={o.id} aria-current={current ? 'true' : undefined} onClick={() => onSelect(o.id, false)}
                style={ringOf(o.dimensions?.goal?.value) ? { borderLeftColor: RING_COLOR[ringOf(o.dimensions?.goal?.value)!], borderLeftWidth: 4 } : undefined}
                className={`flex min-h-16 w-full items-center gap-3 rounded-xl border px-3 py-2 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus ${current ? 'border-primary bg-tint' : 'border-transparent hover:bg-surface2'}`}
              >
                <Avatar name={o.full_name} url={o.photo_url} oid={o.id} size={40} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center justify-between gap-2">
                    <span className="truncate text-[14px] font-bold text-ink">{o.full_name}</span>
                    {chip && <Chip tone={chip === 'follow' ? 'amber' : chip === 'ready' ? 'green' : 'gray'} className="shrink-0">{t(`opps.chip.${chip}` as TKey)}</Chip>}
                  </span>
                  <span className="block truncate text-[12px] text-ink2">{[o.role, o.organization].filter(Boolean).join(' · ') || '—'}</span><RingChip o={o} /><PlaceChip o={o} /><ComplementChip o={o} />
                  {ch && Icon && <span className="mt-0.5 flex items-center gap-1 text-[12px] font-semibold text-ink3"><Icon size={12} aria-hidden /> {t(`cp.ch.${ch.kind}` as TKey)}</span>}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );

  return (
    <nav ref={nav} aria-label={t('opps.queue.label')} aria-describedby="queue-keys" onKeyDown={onKey} className="space-y-4">
      <p id="queue-keys" className="sr-only">{t('opps.queue.keys')}</p>
      {section('queue-follow', t('opps.queue.follow'), rows.follow)}
      {section('queue-todo', t('opps.queue.todo'), rows.todo)}
      {(others > 0 || skipped > 0) && (
        <button id="queue-others" type="button" onClick={onOthers} aria-current={othersOpen ? 'true' : undefined}
          className={`flex min-h-11 w-full items-center justify-between gap-2 rounded-xl border px-3 text-left text-[13px] font-semibold text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus ${othersOpen ? 'border-primary bg-tint' : 'border-line hover:bg-surface2'}`}>
          <span>{others > 0 ? t('opps.queue.rejected', { count: others }) : t('opps.queue.skippedLink', { count: skipped })}</span>
          <ChevronRight size={16} aria-hidden />
        </button>
      )}
    </nav>
  );
}

/** "Evaluated but not recommended" (+ people the user skipped), shown in the panel. Replaces the old Rejection card and the "Other decisions" filter. */
export function OthersList({ others, skipped, onOpen, onBack, focusKey }: {
  others: OpportunityView[]; skipped: OpportunityView[]; onOpen: (id: string) => void; onBack?: () => void; focusKey: number;
}) {
  const t = useT();
  const head = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (focusKey > 0) head.current?.focus(); }, [focusKey]);
  const row = (o: OpportunityView) => (
    <li key={o.id}>
      <button type="button" data-oid={o.id} onClick={() => onOpen(o.id)} className="flex min-h-16 w-full items-start gap-3 rounded-xl border border-line px-3 py-2.5 text-left hover:bg-surface2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus">
        <Avatar name={o.full_name} url={o.photo_url} oid={o.id} size={40} />
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="text-[14px] font-bold text-ink">{o.full_name}</span>
            <Chip tone={o.skipped ? 'gray' : o.decision === 'rejected' ? 'red' : o.decision === 'pending_contact' ? 'amber' : 'gray'}>{decisionLabel(t, o)}</Chip>
          </span>
          <span className="block truncate text-[12px] text-ink2">{[o.role, o.organization].filter(Boolean).join(' · ') || '—'}</span><PlaceChip o={o} /><ComplementChip o={o} />
          <span className="mt-1 line-clamp-2 block text-[13px] text-ink3">{decisionReason(t, o)}</span>
        </span>
      </button>
    </li>
  );
  return (
    <section aria-labelledby="others-title" className="text-ink">
      {onBack && (
        <div className="sticky top-0 z-20 -mx-4 mb-2 border-b border-line bg-bg px-2 py-1 lg:hidden">
          <button type="button" onClick={onBack} className="inline-flex min-h-11 items-center gap-1 rounded-lg px-2 text-[14px] font-semibold text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus">
            <ChevronLeft size={18} aria-hidden /> {t('opps.others.back')}
          </button>
        </div>
      )}
      <div className="rounded-3xl bg-surface p-4 shadow-soft sm:p-6">
        <h2 ref={head} id="others-title" tabIndex={-1} className="rounded text-[20px] font-bold outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus">{t('opps.others.title')}</h2>
        <p className="mt-1 text-[13px] text-ink2">{t('opps.others.intro')}</p>
        {others.length > 0 ? <ul className="mt-4 space-y-2">{others.map(row)}</ul> : <p className="mt-4 text-[14px] text-ink2">{t('opps.others.empty')}</p>}
        {skipped.length > 0 && (
          <>
            <h3 className="mt-6 text-[13px] font-bold uppercase tracking-wide text-ink2">{t('opps.others.skipped')}</h3>
            <ul className="mt-2 space-y-2">{skipped.map(row)}</ul>
          </>
        )}
        {onBack && <button type="button" onClick={onBack} className="mt-4 hidden min-h-11 items-center gap-1 text-[14px] font-semibold text-primary lg:inline-flex">{t('opps.others.back')}</button>}
      </div>
    </section>
  );
}
