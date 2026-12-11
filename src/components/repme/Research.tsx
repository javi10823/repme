'use client';
import { useState } from 'react';
import { decisionReason, gateReason } from '@/i18n/reasons';
import { useT } from '@/i18n';
import { Check, ChevronDown, ChevronRight, ShieldCheck, X } from 'lucide-react';
import type { OpportunityView } from '@/types/ui';
import { Card } from './ui';
import { DIMS, dimLabel, gateLabel, kindLabel } from './util';

/** Full research and scoring for one person. `embedded` drops the card chrome (used inside the person panel's <details>). */
export function Research({ o, nSources, innerRef, embedded = false }: { o: OpportunityView; nSources: number; innerRef?: React.Ref<HTMLElement>; embedded?: boolean }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const col = o.decision === 'rejected' ? 'text-err' : o.decision === 'reserve' ? 'text-warn' : 'text-primary';
  const failed = o.gates.filter(g => !g.passed);
  return (
    <section ref={innerRef} className={embedded ? 'pt-3' : 'rm-in scroll-mt-4 rounded-3xl bg-surface p-4 shadow-soft sm:p-7'}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-[17px] font-bold">{o.decision === 'selected' ? t('opps.res.whyRec', { name: o.full_name }) : t('opps.res.myEval', { name: o.full_name })}</h3>
          <p className="text-[13px] text-ink2">{t(o.source_mode === 'fixture' ? 'opps.res.findingsFict' : 'opps.res.findings', { cited: o.evidence.length, sources: t('opps.run.sources', { count: nSources }) })}</p>
        </div>
        <div className={`shrink-0 text-right ${col}`}><span className="text-[28px] font-bold">{o.final_score}</span><span className="text-[13px] font-semibold">/100</span></div>
      </div>
      <div className="mt-4 space-y-3">
        {o.evidence.length === 0 && <p className="text-[14px] text-ink2">{t('opps.res.noEvidence')}</p>}
        {o.evidence.map(e => (
          <div key={e.id} className="rounded-2xl border border-line p-3 text-[14px]">
            <div className="font-semibold">{kindLabel(t, e.kind)}</div>
            <p className="mt-0.5">{e.claim}</p>
            <p className="mt-1 text-[12px] text-ink2">
              {e.source?.url ? <a className="text-prov underline" href={e.source.url} target="_blank" rel="noopener noreferrer">{e.source.title}</a> : (e.source?.title ?? t('opps.res.noSource'))}
              {e.date ? ` · ${e.date}` : ''}
            </p>
            {e.relevance && <p className="mt-1 text-[13px] text-ink3">{t('opps.res.relevance', { text: e.relevance })}</p>}
          </div>
        ))}
      </div>
      <h4 className="mt-6 text-[15px] font-bold">{t('opps.res.fullEval')}</h4>
      <div className="mt-2 space-y-3">
        {DIMS.map(d => {
          const v = o.dimensions[d.key]?.value;
          return (
            <div key={d.key}>
              <div className="flex justify-between text-[13px]"><span className="font-semibold">{dimLabel(t, d.key)} <span className="font-normal text-ink2">· {t('opps.res.weight', { n: d.weight })}</span></span><span>{v ?? '—'}/100</span></div>
              <div className="mt-1 h-1.5 rounded-full bg-neutral"><div className={`h-1.5 rounded-full ${(v ?? 0) >= 60 ? 'bg-primary' : 'bg-low'}`} style={{ width: `${v ?? 0}%` }} /></div>
            </div>
          );
        })}
      </div>
      <div className={`mt-4 flex items-start gap-2 rounded-xl p-3 text-[14px] ${failed.length ? 'bg-errbg text-err' : 'bg-tint text-primary'}`}>
        {failed.length ? <X size={16} className="mt-0.5 shrink-0" /> : <ShieldCheck size={16} className="mt-0.5 shrink-0" />}
        <span className="font-semibold">{failed.length ? t('opps.res.fails', { list: failed.map(g => gateLabel(t, g.key)).join(' · ') }) : t('opps.res.meets')}</span>
      </div>
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="mt-3 inline-flex min-h-11 items-center gap-1 text-[14px] font-semibold text-primary">
        {open ? <ChevronDown size={15} aria-hidden /> : <ChevronRight size={15} aria-hidden />} {t('opps.res.details')}
      </button>
      {open && (
        <div className="mt-3 space-y-4 text-[13px]">
          <ul className="space-y-1.5">
            {DIMS.map(d => <li key={d.key}><span className="font-semibold">{dimLabel(t, d.key)}: </span>{o.dimensions[d.key]?.reason ?? t('opps.res.noRationale')}</li>)}
          </ul>
          <ul className="space-y-1.5">
            {o.gates.map(g => (
              <li key={g.key} className="flex items-start gap-2">
                {g.passed ? <Check size={15} className="mt-0.5 shrink-0 text-primary" /> : <X size={15} className="mt-0.5 shrink-0 text-err" />}
                <span><span className="font-semibold">{gateLabel(t, g.key)}</span> · <span className="text-ink2">{gateReason(t, g)}</span></span>
              </li>
            ))}
          </ul>
          <p className="rounded-xl bg-provbg p-3 text-prov"><span className="font-semibold">{t('opps.res.inference')}</span>{decisionReason(t, o)}</p>
        </div>
      )}
      <p className="mt-4 text-[12px] text-ink2">{t('opps.res.scoreNote')}</p>
    </section>
  );
}
