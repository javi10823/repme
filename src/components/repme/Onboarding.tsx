'use client';
import { useEffect, useRef, useState } from 'react';
import { Camera, FileText } from 'lucide-react';
import { useI18n } from '@/i18n';
import { LOCALES, LOCALE_NAME } from '@/i18n/core';
import { errText } from '@/i18n/errors';
import type { MeView, ProfessionalIdentity, ProfileView } from '@/types/ui';
import type { ProfileEditable, RepmeApi } from '@/services/repme-api';
import { Avatar, Btn, Card, Spinner } from './ui';
import { QuotaCard } from './QuotaCard';

const TOTAL = 6;
const STEP_KEYS = ['onboarding.steps.lang', 'onboarding.steps.city', 'onboarding.steps.profile', 'onboarding.steps.goal', 'onboarding.steps.photo', 'onboarding.steps.done'] as const;
const csv = (s: string) => s.split(',').map(x => x.trim()).filter(Boolean);
const nul = (s: string) => (s.trim() ? s.trim() : null);
const inp = 'mt-1 min-h-11 w-full rounded-xl border border-input bg-surface px-3 text-[15px] font-normal text-ink';
const choice = (on: boolean) => `min-h-11 rounded-xl border px-4 font-semibold ${on ? 'border-primary bg-tint text-primary' : 'border-input bg-surface'}`;
const EMPTY_ID: ProfessionalIdentity = { headline: null, years_experience: null, specialties: [], skills: [], industries: [], experience: [], value_offer: null, linkedin_url: null, github_url: null, portfolio_url: null, other_links: [] };
const Field = ({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) =>
  <label className="block text-[13px] font-semibold">{label}{children}{hint && <span className="mt-0.5 block text-[12px] font-normal text-ink2">{hint}</span>}</label>;

export function Onboarding({ api, me, profile, onDone }: { api: RepmeApi; me: MeView; profile: ProfileView | null; onDone: (opts?: { startSearch?: boolean }) => void }) {
  const { t, locale, setLocale } = useI18n();
  const [step, setStep] = useState(0);
  const [base, setBase] = useState<ProfileView | null>(profile);
  const pi0: ProfessionalIdentity = { ...EMPTY_ID, ...(base?.professional_identity ?? {}) };
  const [idExtra, setIdExtra] = useState<ProfessionalIdentity>(pi0);
  const [f, setF] = useState({
    name: profile?.display_name ?? '', city: profile?.city ?? '', radius: profile?.search_radius_km ?? 0, headline: pi0.headline ?? '',
    specialties: pi0.specialties.join(', '), offer: pi0.value_offer ?? '', bio: profile?.bio ?? '', goal: profile?.goal ?? '',
  });
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF(p => ({ ...p, [k]: v }));
  const [busy, setBusy] = useState<'save' | 'cv' | 'photo' | 'finish' | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [cvQuotaFail, setCvQuotaFail] = useState(false);
  const [terms, setTerms] = useState(false);
  const cvRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const headRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => { headRef.current?.focus(); }, [step]);

  const cvQ = me.quota?.cv;
  const cvLeft = cvQ ? Math.max(0, Math.min(cvQ.day_limit - cvQ.day_used, cvQ.month_limit - cvQ.month_used)) : null;

  const build = (): ProfileEditable => ({
    display_name: f.name.trim(), bio: f.bio.trim(), city: f.city.trim(), goal: f.goal.trim(),
    website: base?.website ?? null, contact_url: base?.contact_url ?? null,
    professional_identity: { ...idExtra, headline: nul(f.headline), specialties: csv(f.specialties), value_offer: nul(f.offer) },
    avatar_id: base?.avatar_id ?? null, whatsapp_number: base?.whatsapp_number ?? null, whatsapp_confirmed: base?.whatsapp_confirmed ?? false,
    whatsapp_share_enabled: base?.whatsapp_share_enabled ?? false, mode: 'networking', batch_size: base?.batch_size ?? 2,
    daily_contact_limit: base?.daily_contact_limit ?? 5, frequency: 'manual', search_radius_km: f.radius,
  });
  /** Saves the whole profile. Skipped (true) while bio/city are still empty: the server needs them. */
  const persist = async (): Promise<boolean> => {
    if (!f.bio.trim() || !f.city.trim() || !f.name.trim()) return true;
    const r = await api.saveProfile(build());
    if (!r.ok) { setErr(errText(t, r.code, r.message)); return false; }
    setBase(r.data); return true;
  };
  /** Per-step validation message key, or null when the step may advance. */
  const invalid = (): string | null => {
    if (step === 0 && !f.name.trim()) return t('onboarding.name.required');
    if (step === 1 && !f.city.trim()) return t('onboarding.city.required');
    if (step === 2 && !f.bio.trim()) return t('onboarding.bio.required');
    if (step === 3 && f.goal.trim().length < 10) return t('onboarding.goal.required');
    return null;
  };
  const next = async () => {
    setErr(null); setInfo(null);
    const bad = invalid(); if (bad) return setErr(bad);
    setBusy('save'); const ok = await persist(); setBusy(null);
    if (ok) setStep(s => Math.min(TOTAL - 1, s + 1));
  };
  const back = () => { setErr(null); setInfo(null); setStep(s => Math.max(0, s - 1)); };

  const importCv = async (file: File | undefined) => {
    if (!file) return;
    setErr(null); setInfo(null); setCvQuotaFail(false);
    if (file.size > 5 * 1024 * 1024) return setErr(t('mission.cv.tooBig'));
    if (file.type !== 'application/pdf') return setErr(t('mission.cv.badType'));
    setBusy('cv');
    const r = await api.importCv(file); setBusy(null);
    if (!r.ok) {
      if (r.code === 'QUOTA_EXCEEDED' || r.code === 'QUOTA_EXCEEDED_MONTH') { setCvQuotaFail(true); return; }
      return setErr(errText(t, r.code, r.message));
    }
    const c = r.data, id = c.professional_identity;
    setIdExtra(p => ({ ...p, years_experience: id.years_experience ?? p.years_experience, skills: id.skills.length ? id.skills : p.skills, industries: id.industries.length ? id.industries : p.industries, experience: id.experience.length ? id.experience : p.experience, linkedin_url: id.linkedin_url ?? p.linkedin_url, github_url: id.github_url ?? p.github_url, portfolio_url: id.portfolio_url ?? p.portfolio_url, other_links: id.other_links?.length ? id.other_links : p.other_links }));
    setF(p => ({ ...p, name: c.display_name ?? p.name, bio: c.bio ?? p.bio, city: c.city ?? p.city, headline: id.headline ?? p.headline, offer: id.value_offer ?? p.offer, specialties: id.specialties.length ? id.specialties.join(', ') : p.specialties }));
    setInfo(t('onboarding.cv.done'));
  };
  const upload = async (file: File | undefined) => {
    if (!file) return;
    setErr(null); setInfo(null);
    if (file.size > 2 * 1024 * 1024) return setErr(t('mission.photo.tooBig'));
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) return setErr(t('mission.photo.badType'));
    setBusy('photo');
    const r = await api.uploadAvatar(file); setBusy(null);
    if (!r.ok) return setErr(errText(t, r.code, r.message));
    setBase(r.data); setInfo(t('mission.photo.updated'));
  };
  const finish = async (startSearch: boolean) => {
    setErr(null);
    if (!terms) return setErr(t('onboarding.terms.required'));
    setBusy('finish');
    const r = await api.completeOnboarding({ accept_terms: true, locale });
    setBusy(null);
    if (!r.ok) return setErr(errText(t, r.code, r.message));
    onDone(startSearch ? { startSearch: true } : undefined);
  };

  const topic = csv(f.specialties)[0] || f.headline.trim() || t('onboarding.goal.topicFallback');
  const cityShort = f.city.split(',')[0].trim() || t('onboarding.goal.cityFallback');
  const templates = (['onboarding.goal.t1', 'onboarding.goal.t2', 'onboarding.goal.t3'] as const).map(k => t(k, { topic, city: cityShort }));
  const where = f.radius > 0 ? t('onboarding.goal.where.radius', { city: cityShort, km: f.radius }) : t('onboarding.goal.where.city', { city: cityShort });
  const last = step === TOTAL - 1;
  const cvBlocked = cvLeft === 0;

  return (
    <div className="mx-auto max-w-2xl px-4 py-6 sm:py-10">
      <h1 className="text-[22px] font-bold sm:text-[28px]">{t('onboarding.title')}</h1>
      <nav aria-label={t('onboarding.nav')} className="mt-3">
        <p className="text-[13px] font-semibold text-ink2">{t('onboarding.progress', { n: step + 1, total: TOTAL })}</p>
        <ol className="mt-2 flex gap-1.5">
          {STEP_KEYS.map((k, i) => (
            <li key={k} aria-current={i === step ? 'step' : undefined} className="min-w-0 flex-1">
              <div className={`h-1.5 rounded-full ${i <= step ? 'bg-primary' : 'bg-neutral'}`} />
              <span className={`mt-1 hidden truncate text-[11px] sm:block ${i === step ? 'font-semibold text-ink' : 'text-ink2'}`}>{t(k)}</span>
              <span className="sr-only">{t(k)}{i < step ? ' ✓' : ''}</span>
            </li>
          ))}
        </ol>
      </nav>

      <div role="status" aria-live="polite">{info && <p className="mt-3 rounded-xl bg-tint p-3 text-[14px] text-primary">{info}</p>}</div>
      <div role="alert">{err && <p className="mt-3 rounded-xl bg-errbg p-3 text-[14px] text-err">{err}</p>}</div>

      <Card className="mt-4">
        {step === 0 && (<>
          <h2 ref={headRef} tabIndex={-1} className="text-[19px] font-bold outline-none">{t('onboarding.lang.title')}</h2>
          <p className="mt-1 text-[14px] text-ink2">{t('onboarding.lang.desc')}</p>
          <fieldset className="mt-4"><legend className="text-[13px] font-semibold">{t('onboarding.lang.label')}</legend>
            <div className="mt-2 flex gap-2">{LOCALES.map(l => <button key={l} type="button" lang={l} aria-pressed={locale === l} onClick={() => setLocale(l)} className={choice(locale === l)}>{LOCALE_NAME[l]}</button>)}</div>
          </fieldset>
          <div className="mt-4"><Field label={t('onboarding.name.label')}><input className={inp} autoComplete="name" value={f.name} onChange={e => set('name', e.target.value)} /></Field></div>
        </>)}

        {step === 1 && (<>
          <h2 ref={headRef} tabIndex={-1} className="text-[19px] font-bold outline-none">{t('onboarding.city.title')}</h2>
          <p className="mt-1 text-[14px] text-ink2">{t('onboarding.city.desc')}</p>
          <div className="mt-4"><Field label={t('onboarding.city.label')} hint={t('onboarding.city.hint')}><input className={inp} placeholder={t('onboarding.city.placeholder')} value={f.city} onChange={e => set('city', e.target.value)} /></Field></div>
          <fieldset className="mt-4">
            <legend className="text-[13px] font-semibold">{t('mission.radius.legend')}</legend>
            <div className="mt-2 flex flex-wrap gap-2">{([[0, t('mission.radius.city')], [25, '25 km'], [50, '50 km'], [100, '100 km'], [200, '200 km']] as const).map(([km, l]) => <button key={km} type="button" aria-pressed={f.radius === km} onClick={() => set('radius', km)} className={choice(f.radius === km)}>{l}</button>)}</div>
            <p className="mt-1 text-[12px] text-ink2">{t('mission.radius.hint')}</p>
          </fieldset>
        </>)}

        {step === 2 && (<>
          <h2 ref={headRef} tabIndex={-1} className="text-[19px] font-bold outline-none">{t('onboarding.profile.title')}</h2>
          <p className="mt-1 text-[14px] text-ink2">{t('onboarding.profile.desc')}</p>
          <div className="mt-4 rounded-2xl border border-line p-4">
            <h3 className="text-[15px] font-bold">{t('onboarding.cv.title')}</h3>
            <p className="mt-1 text-[13px] text-ink2">{t('onboarding.cv.desc')}</p>
            {cvLeft !== null && <p className="mt-1 text-[13px] font-semibold">{cvBlocked ? t('onboarding.cv.none') : t('onboarding.cv.left', { count: cvLeft })}</p>}
            {cvQuotaFail && <p role="alert" className="mt-2 rounded-xl bg-warnbg p-3 text-[13px] text-warn">{t('onboarding.cv.quotaFail')}</p>}
            <input ref={cvRef} type="file" accept="application/pdf" hidden onChange={e => { importCv(e.target.files?.[0]); e.target.value = ''; }} />
            <Btn className="mt-3" onClick={() => cvRef.current?.click()} disabled={busy !== null || cvBlocked}>{busy === 'cv' ? <><Spinner /> {t('mission.cv.reading')}</> : <><FileText size={15} /> {t('mission.cv.import')}</>}</Btn>
          </div>
          <h3 className="mt-5 text-[15px] font-bold">{t('onboarding.manual.title')}</h3>
          <div className="mt-2 space-y-3">
            <Field label={t('onboarding.headline.label')} hint={t('onboarding.headline.hint')}><input className={inp} value={f.headline} onChange={e => set('headline', e.target.value)} /></Field>
            <Field label={t('mission.knows.specialties')} hint={t('mission.knows.commaHint')}><input className={inp} value={f.specialties} onChange={e => set('specialties', e.target.value)} /></Field>
            <Field label={t('mission.knows.offer')}><textarea rows={2} className={`${inp} py-2`} value={f.offer} onChange={e => set('offer', e.target.value)} /></Field>
            <Field label={t('onboarding.bio.label')} hint={t('onboarding.bio.hint')}><textarea rows={4} maxLength={4000} required className={`${inp} py-2`} value={f.bio} onChange={e => set('bio', e.target.value)} /></Field>
          </div>
        </>)}

        {step === 3 && (<>
          <h2 ref={headRef} tabIndex={-1} className="text-[19px] font-bold outline-none">{t('onboarding.goal.title')}</h2>
          <p className="mt-1 text-[14px] text-ink2">{t('onboarding.goal.desc')}</p>
          <p className="mt-4 text-[13px] font-semibold" id="ob-templates">{t('onboarding.goal.templates')}</p>
          <div className="mt-2 flex flex-col gap-2" role="group" aria-labelledby="ob-templates">
            {templates.map(x => <button key={x} type="button" aria-pressed={f.goal === x} onClick={() => set('goal', x)} className={`${choice(f.goal === x)} py-2 text-left text-[14px] font-medium`}>{x}</button>)}
          </div>
          <div className="mt-4"><Field label={t('onboarding.goal.label')}><textarea rows={3} maxLength={1000} className={`${inp} py-2`} value={f.goal} onChange={e => set('goal', e.target.value)} /></Field></div>
          {f.goal.trim() && (
            <div className="mt-4 rounded-2xl bg-tint p-3">
              <p className="text-[13px] font-semibold">{t('onboarding.goal.preview.title')}</p>
              <p className="mt-1 text-[13px] text-ink2">{t('onboarding.goal.preview.body', { where, goal: f.goal.trim() })}</p>
            </div>
          )}
        </>)}

        {step === 4 && (<>
          <h2 ref={headRef} tabIndex={-1} className="text-[19px] font-bold outline-none">{t('onboarding.photo.title')}</h2>
          <p className="mt-1 text-[14px] text-ink2">{t('onboarding.photo.desc')}</p>
          <div className="mt-4 flex items-center gap-4">
            <Avatar name={f.name || t('mission.you')} url={base?.avatar_url} size={80} ring />
            <div>
              <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={e => { upload(e.target.files?.[0]); e.target.value = ''; }} />
              <Btn onClick={() => fileRef.current?.click()} disabled={busy !== null}>{busy === 'photo' ? <Spinner /> : <Camera size={15} />} {t('mission.photo.upload')}</Btn>
              <p className="mt-2 text-[12px] text-ink2">{t('mission.photo.hint')}</p>
            </div>
          </div>
        </>)}

        {last && (<>
          <h2 ref={headRef} tabIndex={-1} className="text-[19px] font-bold outline-none">{t('onboarding.done.title')}</h2>
          <div className="mt-3 rounded-2xl border border-line p-3 text-[14px]">
            <p className="text-[13px] font-semibold">{t('onboarding.done.summary')}</p>
            <dl className="mt-2 space-y-1">
              <div><dt className="inline font-semibold">{t('onboarding.done.name')}: </dt><dd className="inline">{f.name}</dd></div>
              <div><dt className="inline font-semibold">{t('onboarding.done.city')}: </dt><dd className="inline">{where}</dd></div>
              <div><dt className="inline font-semibold">{t('onboarding.done.goal')}: </dt><dd className="inline">{f.goal}</dd></div>
            </dl>
          </div>
          <h3 className="mt-4 text-[15px] font-bold">{t('onboarding.first.title')}</h3>
          <ul className="mt-1 list-disc space-y-1 pl-5 text-[14px] text-ink2">
            <li>{t('onboarding.first.p1')}</li><li>{t('onboarding.first.p2')}</li><li>{t('onboarding.first.p3')}</li>
          </ul>
          <div className="mt-4"><QuotaCard me={me} /></div>
          <label className="mt-4 flex min-h-11 items-start gap-3 text-[14px]">
            <input type="checkbox" checked={terms} onChange={e => setTerms(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-primary" />
            <span>{t('onboarding.terms.a')}<a href="/terms" target="_blank" rel="noopener noreferrer" className="font-semibold text-primary underline">{t('onboarding.terms.terms')}<span className="sr-only"> {t('onboarding.terms.newTab')}</span></a>{t('onboarding.terms.b')}<a href="/privacy" target="_blank" rel="noopener noreferrer" className="font-semibold text-primary underline">{t('onboarding.terms.privacy')}<span className="sr-only"> {t('onboarding.terms.newTab')}</span></a></span>
          </label>
          <div className="mt-4 flex flex-col gap-2 sm:flex-row">
            <Btn v="primary" onClick={() => finish(true)} disabled={busy !== null}>{busy === 'finish' ? <><Spinner /> {t('onboarding.saving')}</> : t('onboarding.go')}</Btn>
            <Btn onClick={() => finish(false)} disabled={busy !== null}>{t('onboarding.skip')}</Btn>
          </div>
        </>)}

        <div className="mt-6 flex items-center justify-between gap-2 border-t border-line pt-4">
          <Btn v="ghost" onClick={back} disabled={step === 0 || busy !== null} className={step === 0 ? 'invisible' : ''}>{t('onboarding.back')}</Btn>
          {!last && <Btn v="primary" onClick={next} disabled={busy !== null}>{busy === 'save' ? <><Spinner /> {t('onboarding.saving')}</> : step === 4 && !base?.avatar_path ? t('onboarding.photo.skip') : t('onboarding.next')}</Btn>}
        </div>
      </Card>
    </div>
  );
}
