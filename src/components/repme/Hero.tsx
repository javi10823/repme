'use client';
import { decisionReason, gateReason } from '@/i18n/reasons';
import { useT } from '@/i18n';
import { ArrowRight, Link2, Mail, MessageCircle, FileSearch, ShieldAlert } from 'lucide-react';
import type { OpportunityView, ProfileView } from '@/types/ui';
import { Avatar, Btn, Card, Chip, youSrc } from './ui';
import { StatusChip } from './OppList';
import { channelLabel, placeLabel, ringLabel, firstName } from './util';

export function Diagram({ o, you }: { o: OpportunityView; you: ProfileView }) {
  const t = useT();
  const s = o.strategy;
  const node = (name: string, label: string, text: string, url?: string | null, oid?: string, fl = 'rm-float') => (
    <div className="flex min-w-0 flex-col items-center gap-1 text-center">
      <span className={`${fl} rm-pulse rounded-full`}><Avatar name={name} url={url} oid={oid} size={64} ring /></span>
      <div className="text-[14px] font-bold">{name}</div>
      <div className="text-[12px] font-semibold text-primary">{label}</div>
      <p className="text-[13px] leading-snug text-ink2">{text}</p>
    </div>
  );
  return (
    <div className="rounded-[20px] border border-tintline bg-tint p-4 sm:p-5">
      <div className="mb-3 text-[12px] font-semibold text-ink2">{t('opps.hero.proposal')}</div>
      <div className="grid grid-cols-[1fr_28px_1fr] items-start gap-2 sm:grid-cols-[1fr_72px_1fr]">
        {node(you.display_name, t('opps.hero.youBring'), s?.value_we_offer ?? '—', youSrc(you))}
        <div className="relative mt-8 flex items-center justify-center" aria-hidden>
          <div className="absolute inset-x-0 border-t-2 border-dashed border-dash" />
          <span className="relative flex h-6 w-6 items-center justify-center rounded-full bg-side text-[11px] font-bold text-white">R</span>
        </div>
        {node(o.full_name, t('opps.hero.theyBring', { name: firstName(o.full_name) }), s?.value_for_user ?? '—', null, o.id, 'rm-float-b')}
      </div>
      {s && (
        <>
          <div className="mt-4 rounded-2xl bg-side p-4 text-white">
            <div className="text-[12px] font-semibold text-mint">{t('opps.hero.discovered')}</div>
            <div className="mt-1 text-[16px] font-semibold leading-snug sm:text-[18px]">{s.opening_angle}</div>
            <div className="mt-2 text-[13px] leading-relaxed text-onside">{s.why_this_person}</div>
          </div>
          <div className="mt-4 space-y-2 text-[14px]">
            <p><span className="font-semibold text-primary">{t('opps.hero.nextStep')}</span>{s.desired_outcome}</p>
            <p className="text-warn"><span className="font-semibold">{t('opps.hero.unknown')}</span>{s.uncertainty}</p>
          </div>
          <p className="mt-3 text-[11px] text-ink2">{t('opps.hero.avatars')}</p>
        </>
      )}
    </div>
  );
}

export function Hero({ o, you, first, sources, onReview, onSkip, onResearch, canAct }: {
  o: OpportunityView; you: ProfileView; first: boolean; sources: number; canAct: boolean;
  onReview: () => void; onSkip: () => void; onResearch: () => void;
}) {
  const t = useT();
  const dnc = o.status === 'do_not_contact';
  const hook = o.evidence.find(e => e.kind === 'professional_hook') ?? o.evidence[0];
  const ch = o.contact_channels.find(c => c.kind === o.recommended_channel) ?? o.contact_channels[0];
  return (
    <Card>
      <div className="text-[13px] font-semibold text-primary">{t('opps.hero.recommends')}</div>
      <h2 className="mt-1 text-[22px] font-bold leading-tight sm:text-[32px]">{first ? t('opps.hero.first') : t('opps.hero.also')} {o.full_name}</h2>
      <div className="mt-1 text-[14px] text-ink2">{[o.role, o.organization].filter(Boolean).join(' · ')}</div>
      <div className="mt-2 flex flex-wrap gap-2">
        {ringLabel(t, o) && <Chip tone={ringLabel(t, o)!.ring === 1 ? 'mint' : 'amber'}>{ringLabel(t, o)!.text}</Chip>}
        {placeLabel(t, o, you.city) && <Chip tone="gray">{placeLabel(t, o, you.city)}</Chip>}
        <Chip tone="mint">{ch?.kind === 'whatsapp' ? <MessageCircle size={13} /> : ch?.kind === 'profile' ? <Link2 size={13} /> : <Mail size={13} />} {ch ? t(ch.kind === 'profile' ? 'opps.hero.contactProfile' : 'opps.hero.contact', { channel: channelLabel(t, o) }) : t('opps.hero.noChannel')}</Chip>
        <StatusChip o={o} />
        {o.source_mode === 'fixture' && <Chip tone="amber">{t('opps.hero.fictional')}</Chip>}
      </div>
      {hook && (
        <div className="mt-4 rounded-2xl border border-line p-3 text-[14px]">
          <div className="text-[12px] font-semibold uppercase tracking-wide text-ink2">{t('opps.hero.keyFinding')}</div>
          <p className="mt-1"><span className="font-semibold">{t('opps.hero.found')}</span>{hook.claim}</p>
          <p className="mt-1 text-[12px] text-ink2">{hook.source?.url ? <a className="text-prov underline" href={hook.source.url} target="_blank" rel="noopener noreferrer">{hook.source.title}</a> : hook.source?.title}</p>
        </div>
      )}
      <div className="mt-4"><Diagram o={o} you={you} /></div>
      <div className="mt-4 flex flex-wrap gap-2">
        {dnc ? <p className="rounded-xl bg-errbg p-3 text-[14px] text-err">{t('opps.hero.dnc')}</p> : <>
        <Btn v="primary" onClick={onReview} disabled={!canAct}>{t('opps.hero.review')} <ArrowRight size={16} /></Btn>
        <Btn onClick={onSkip} disabled={!canAct}>{t('opps.hero.skip')}</Btn></>}
      </div>
      <button onClick={onResearch} className="mt-3 inline-flex items-center gap-1 text-[14px] font-semibold text-primary underline-offset-2 hover:underline">
        <FileSearch size={15} /> {t('opps.hero.viewResearch', { count: sources })}
      </button>
    </Card>
  );
}

export function Rejection({ o, onOpen }: { o: OpportunityView; onOpen: () => void }) {
  const t = useT();
  return (
    <Card className="!p-4">
      <div className="flex items-start gap-3">
        <Avatar name={o.full_name} oid={o.id} size={44} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1 text-[13px] font-semibold text-ink2"><ShieldAlert size={14} /> {t('opps.rej.title')}</div>
          <div className="mt-0.5 flex flex-wrap items-center gap-2"><span className="font-bold">{o.full_name}</span><span className="text-[13px] text-ink2">{[o.role, o.organization].filter(Boolean).join(' · ')}</span><Chip tone="red">{t('opps.rej.score', { n: o.final_score })}</Chip></div>
          <p className="mt-1 text-[14px] text-ink3">{decisionReason(t, o)}</p>
          <button onClick={onOpen} className="mt-1 text-[14px] font-semibold text-primary hover:underline">{t('opps.rej.view')}</button>
        </div>
      </div>
    </Card>
  );
}
