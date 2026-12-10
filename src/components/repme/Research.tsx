'use client';
import { useState } from 'react';
import { Check, ChevronDown, ChevronRight, ShieldCheck, X } from 'lucide-react';
import type { OpportunityView } from '@/types/ui';
import { Card } from './ui';
import { DIMS, GATE_LABEL, KIND_LABEL } from './util';

export function Research({ o, nSources, innerRef }: { o: OpportunityView; nSources: number; innerRef?: React.Ref<HTMLElement> }) {
  const [open, setOpen] = useState(false);
  const col = o.decision === 'rejected' ? 'text-err' : o.decision === 'reserve' ? 'text-warn' : 'text-primary';
  const failed = o.gates.filter(g => !g.passed);
  return (
    <section ref={innerRef} className="rm-in scroll-mt-4 rounded-3xl bg-white p-4 shadow-soft sm:p-7">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-[17px] font-bold">{o.decision === 'selected' ? `Why I recommend ${o.full_name}` : `My evaluation of ${o.full_name}`}</h3>
          <p className="text-[13px] text-ink2">Research findings · {o.evidence.length} cited · {nSources} sources in this search{o.source_mode === 'fixture' ? ' · fictional example' : ''}</p>
        </div>
        <div className={`shrink-0 text-right ${col}`}><span className="text-[28px] font-bold">{o.final_score}</span><span className="text-[13px] font-semibold">/100</span></div>
      </div>
      <div className="mt-4 space-y-3">
        {o.evidence.length === 0 && <p className="text-[14px] text-ink2">No cited evidence was saved for this person.</p>}
        {o.evidence.map(e => (
          <div key={e.id} className="rounded-2xl border border-line p-3 text-[14px]">
            <div className="font-semibold">{KIND_LABEL[e.kind] ?? e.kind}</div>
            <p className="mt-0.5">{e.claim}</p>
            <p className="mt-1 text-[12px] text-ink2">
              {e.source?.url ? <a className="text-prov underline" href={e.source.url} target="_blank" rel="noopener noreferrer">{e.source.title}</a> : (e.source?.title ?? 'Source unavailable')}
              {e.date ? ` · ${e.date}` : ''}
            </p>
            {e.relevance && <p className="mt-1 text-[13px] text-ink3">Relevance: {e.relevance}</p>}
          </div>
        ))}
      </div>
      <h4 className="mt-6 text-[15px] font-bold">Full profile evaluation</h4>
      <div className="mt-2 space-y-3">
        {DIMS.map(d => {
          const v = o.dimensions[d.key]?.value;
          return (
            <div key={d.key}>
              <div className="flex justify-between text-[13px]"><span className="font-semibold">{d.label} <span className="font-normal text-ink2">· Weight {d.weight}%</span></span><span>{v ?? '—'}/100</span></div>
              <div className="mt-1 h-1.5 rounded-full bg-neutral"><div className={`h-1.5 rounded-full ${(v ?? 0) >= 60 ? 'bg-primary' : 'bg-low'}`} style={{ width: `${v ?? 0}%` }} /></div>
            </div>
          );
        })}
      </div>
      <div className={`mt-4 flex items-start gap-2 rounded-xl p-3 text-[14px] ${failed.length ? 'bg-errbg text-err' : 'bg-tint text-primary'}`}>
        {failed.length ? <X size={16} className="mt-0.5 shrink-0" /> : <ShieldCheck size={16} className="mt-0.5 shrink-0" />}
        <span className="font-semibold">{failed.length ? `Doesn’t meet: ${failed.map(g => GATE_LABEL[g.key] ?? g.key).join(' · ')}` : 'Meets all required criteria'}</span>
      </div>
      <button onClick={() => setOpen(!open)} className="mt-3 inline-flex items-center gap-1 text-[14px] font-semibold text-primary">
        {open ? <ChevronDown size={15} /> : <ChevronRight size={15} />} View details: rationale and criteria
      </button>
      {open && (
        <div className="mt-3 space-y-4 text-[13px]">
          <ul className="space-y-1.5">
            {DIMS.map(d => <li key={d.key}><span className="font-semibold">{d.label}: </span>{o.dimensions[d.key]?.reason ?? 'No rationale saved.'}</li>)}
          </ul>
          <ul className="space-y-1.5">
            {o.gates.map(g => (
              <li key={g.key} className="flex items-start gap-2">
                {g.passed ? <Check size={15} className="mt-0.5 shrink-0 text-primary" /> : <X size={15} className="mt-0.5 shrink-0 text-err" />}
                <span><span className="font-semibold">{GATE_LABEL[g.key] ?? g.key}</span> · <span className="text-ink2">{g.reason}</span></span>
              </li>
            ))}
          </ul>
          <p className="rounded-xl bg-[#EEF3FA] p-3 text-prov"><span className="font-semibold">RepMe inference: </span>{o.decision_reason}</p>
        </div>
      )}
      <p className="mt-4 text-[12px] text-ink2">The score reflects fit with your mission, not the likelihood of a reply.</p>
    </section>
  );
}
