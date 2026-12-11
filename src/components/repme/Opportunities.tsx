'use client';
import { useMemo, useRef, useState } from 'react';
import { useI18n } from '@/i18n';
import { errText } from '@/i18n/errors';
import { ChevronLeft, ChevronRight, RefreshCw, Search, Undo2 } from 'lucide-react';
import type { DashboardView, GoogleStatus, OpportunityView, ProfileView, Scenario } from '@/types/ui';
import type { RepmeApi } from '@/services/repme-api';
import { AvatarCtx, Btn, Card, Chip, Spinner, assignAvatars } from './ui';
import { Hero, Rejection } from './Hero';
import { Research } from './Research';
import { Editor } from './Editor';
import { OppList } from './OppList';

const STAGES = [['research', 'opps.stage.research'], ['evaluation', 'opps.stage.evaluation'], ['strategy', 'opps.stage.strategy']] as const;

export function Opportunities({ dash, profile, api, scenario, live, google, running, runStage, runError, onFind, onSignIn, onChanged }: {
  dash: DashboardView | null; profile: ProfileView; api: RepmeApi; scenario: Scenario; live: boolean; google: GoogleStatus | null;
  running: boolean; runStage: string | null; runError: string | null;
  onFind: (provided?: string[]) => void; onSignIn: () => void; onChanged: (o: OpportunityView) => void;
}) {
  const { t, locale } = useI18n();
  const [selId, setSelId] = useState<string | null>(null);
  const [reviewId, setReviewId] = useState<string | null>(null);
  const [skipped, setSkipped] = useState<OpportunityView | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [mobileList, setMobileList] = useState(false);
  const [urls, setUrls] = useState('');
  const parsed = urls.split(/\s+/).map(u => u.trim()).filter(Boolean);
  const urlsOk = parsed.length > 0 && parsed.length <= 3 && parsed.every(u => /^https:\/\/[^\s/]+\.[^\s]+$/i.test(u));
  const researchRef = useRef<HTMLElement>(null);
  const items = dash?.opportunities ?? [];
  const avatarMap = useMemo(() => assignAvatars(items.map(o => o.id), [profile.avatar_id]), [items, profile.avatar_id]);
  const recs = useMemo(() => items.filter(o => o.decision === 'selected' && !o.skipped), [items]);
  const sel = items.find(o => o.id === selId) ?? null;
  const hero = sel && sel.decision === 'selected' && !sel.skipped ? sel : recs[0] ?? null;
  const focus = sel ?? hero;
  const topRej = items.filter(o => o.decision === 'rejected' && o.final_score >= 65).sort((a, b) => b.final_score - a.final_score)[0];
  const editing = items.find(o => o.id === reviewId) ?? null;
  const run = dash?.run ?? null;
  const pending = items.filter(o => o.decision === 'pending_contact').length;

  const skip = async (o: OpportunityView, action: 'skip' | 'undo_skip') => {
    const r = await api.updateOpportunity({ id: o.id, action, expected_version: o.draft_version });
    if (!r.ok) { setErr(errText(t, r.code, r.message)); return; }
    onChanged(r.data); setSkipped(action === 'skip' ? r.data : null); setReviewId(null); setSelId(null);
  };
  const scrollToResearch = () => setTimeout(() => researchRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 30);

  return (
    <AvatarCtx.Provider value={avatarMap}>
    <div>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <Chip tone="mint">{t('opps.networking')}</Chip>
          <h1 className="mt-1 text-[22px] font-bold sm:text-[28px]">{t('opps.title')}</h1>
          <p className="max-w-2xl text-[13px] text-ink2">{profile.city} · {profile.goal}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {live ? (
            <Btn v="primary" onClick={() => onFind()} disabled={running}>{running ? <><Spinner /> {t('opps.searching')}</> : run ? <><RefreshCw size={15} /> {t('opps.searchAgain')}</> : <><Search size={15} /> {t('opps.find')}</>}</Btn>
          ) : (
            <Btn v="primary" onClick={onSignIn}>{t('opps.signInSearch')}</Btn>
          )}
        </div>
      </header>

      {err && <p role="alert" className="mt-3 rounded-xl bg-errbg p-3 text-[14px] text-err">{err}</p>}
      {runError && <p role="alert" className="mt-3 rounded-xl bg-errbg p-3 text-[14px] text-err">{runError} {t('opps.keptResults')}</p>}
      {skipped && <div role="status" className="mt-3 flex items-center justify-between gap-2 rounded-xl bg-side p-3 text-[14px] text-white">{t('opps.skipped')} <button onClick={() => skip(skipped, 'undo_skip')} className="inline-flex items-center gap-1 font-semibold text-mint"><Undo2 size={14} /> {t('opps.undo')}</button></div>}

      {running && (
        <Card className="mt-4">
          <h2 className="text-[17px] font-bold">{t('opps.working')}</h2>
          <p className="mt-1 text-[13px] text-ink2">{profile.goal}</p>
          <ol className="mt-3 space-y-1.5 text-[14px]">
            {STAGES.map(([k, lk]) => { const idx = STAGES.findIndex(s => s[0] === runStage); const me = STAGES.findIndex(s => s[0] === k); return <li key={k} className={me < idx ? 'text-primary' : me === idx ? 'font-semibold' : 'text-ink2'}>{me < idx ? '✓' : me === idx ? '●' : '○'} {t(lk)}</li>; })}
          </ol>
          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-neutral"><div className="rm-indeterminate h-full w-1/4 rounded-full bg-primary" /></div>
          <p className="mt-3 text-[13px] italic text-ink2">{t('opps.quote')}</p>
        </Card>
      )}

      {!dash && !running && <p className="mt-6 text-[14px] text-ink2">{t('opps.loading')}</p>}
      {dash && !run && !running && (
        <Card className="mt-4 text-center"><h2 className="text-[20px] font-bold">{t('opps.empty.title')}</h2><p className="mt-1 text-[14px] text-ink2">{t('opps.empty.body')}</p></Card>
      )}

      {dash && run && !running && (
        <>
          <div className="mt-4">
            <p className="text-[15px] font-semibold">{t('opps.summary.ev', { count: dash.metrics.evaluated })} · {t('opps.summary.sel', { count: dash.metrics.selected })}{pending ? t('opps.summary.pend', { count: pending }) : ''}{t('opps.summary.approved', { count: dash.metrics.approved })}</p>
            <p className="text-[12px] text-ink2">{t('opps.run.last')} · {new Date(run.started_at).toLocaleString(locale === 'es' ? 'es' : 'en-US', { dateStyle: 'medium', timeStyle: 'short' })} · {run.status === 'completed' ? t('opps.run.completed') : run.status === 'partial' ? t('opps.run.partial') : run.status === 'failed' ? t('opps.run.failed', { code: run.error_code ?? t('opps.run.error') }) : t('opps.run.running')} · {t('opps.run.sources', { count: run.sources.length })}{scenario === 'demo' ? ` · ${t('opps.run.fictitious')}` : ''}</p>
            {run.status !== 'completed' && run.status !== 'running' && <p className="mt-2 rounded-xl bg-warnbg p-3 text-[13px] text-warn">{t('opps.run.incomplete', { code: run.error_code ? ` (${run.error_code})` : '' })}</p>}
          </div>
          <div className="mt-4 lg:hidden">
            {mobileList
              ? <Btn onClick={() => setMobileList(false)} className="w-full justify-start"><ChevronLeft size={16} /> {t('opps.back')}</Btn>
              : <Btn onClick={() => setMobileList(true)} className="w-full justify-between">{t('opps.viewAll', { count: items.length })} <ChevronRight size={16} /></Btn>}
          </div>
          <div className="mt-4 grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
            <div className={`space-y-5 lg:block ${mobileList ? 'hidden' : ''}`}>
              {hero ? (
                <Hero o={hero} you={profile} first={hero.id === recs[0]?.id} sources={run.sources.length} canAct={!running}
                  onReview={() => setReviewId(hero.id)} onSkip={() => skip(hero, 'skip')} onResearch={() => { setSelId(hero.id); scrollToResearch(); }} />
              ) : (
                <Card><h2 className="text-[20px] font-bold">{t('opps.none.title')}</h2><p className="mt-1 text-[14px] text-ink2">{t('opps.none.body')}</p>
                  <div className="mt-4 border-t border-line pt-4">
                    <label className="block text-[13px] font-semibold">{t('opps.urls.label')} <span className="font-normal text-ink2">{t('opps.urls.hint')}</span>
                      <textarea rows={3} value={urls} onChange={e => setUrls(e.target.value)} placeholder={t('opps.urls.placeholder')} className="mt-1 w-full rounded-xl border border-input p-3 text-[14px] font-normal" />
                    </label>
                    {urls.trim() && !urlsOk && <p className="mt-1 text-[12px] text-err">{t('opps.urls.invalid')}</p>}
                    {live ? <Btn className="mt-2" onClick={() => onFind(parsed)} disabled={!urlsOk || running}><Search size={15} /> {t('opps.urls.research')}</Btn> : <p className="mt-2 text-[12px] text-ink2">{t('opps.urls.signIn')}</p>}
                    <p className="mt-1 text-[12px] text-ink2">{t('opps.urls.note')}</p>
                  </div></Card>
              )}
              {topRej && (!hero || topRej.id !== hero.id) && <Rejection o={topRej} onOpen={() => { setSelId(topRej.id); scrollToResearch(); }} />}
              {editing && <Editor key={`ed-${editing.id}`} o={editing} api={api} scenario={scenario} google={google} onUpdated={onChanged} onClose={() => setReviewId(null)} />}
              {focus && <Research key={`rs-${focus.id}`} o={focus} nSources={run.sources.length} innerRef={researchRef} />}
            </div>
            <div className={`lg:sticky lg:top-4 lg:block ${mobileList ? 'block' : 'hidden'}`}><OppList items={items} selectedId={focus?.id ?? null} onSelect={id => { setSelId(id); setMobileList(false); scrollToResearch(); window.scrollTo({ top: 0 }); }} /></div>
          </div>
        </>
      )}
    </div>
    </AvatarCtx.Provider>
  );
}
