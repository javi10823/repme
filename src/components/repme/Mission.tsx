'use client';
import { useRef, useState } from 'react';
import { Camera, FileText, Trash2 } from 'lucide-react';
import { useI18n, useT } from '@/i18n';
import { DISCIPLINES, parsePrefs, suggestDisciplines } from '@/lib/complement';
import { errText } from '@/i18n/errors';
import { defaultSignature, signatureFor } from '@/lib/style';
import type { ProfessionalIdentity, ProfileView } from '@/types/ui';
import type { ProfileEditable, RepmeApi } from '@/services/repme-api';
import { Avatar, Btn, Card, Spinner } from './ui';

const csv = (s: string) => s.split(',').map(x => x.trim()).filter(Boolean);
const nul = (s: string) => (s.trim() ? s.trim() : null);
const link = (s: string) => { const t = s.trim(); if (!t) return null; return /^https?:\/\//i.test(t) ? t.replace(/^http:\/\//i, 'https://') : `https://${t.replace(/^\/+/, '')}`; };
const Field = ({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) =>
  <label className="block text-[13px] font-semibold">{label}{children}{hint && <span className="mt-0.5 block text-[12px] font-normal text-ink2">{hint}</span>}</label>;
const inp = 'mt-1 min-h-11 w-full rounded-xl border border-input bg-surface px-3 text-[15px] font-normal text-ink disabled:bg-neutral';

const EMPTY_ID: ProfessionalIdentity = { headline: null, years_experience: null, specialties: [], skills: [], industries: [], experience: [], value_offer: null, linkedin_url: null, github_url: null, portfolio_url: null, other_links: [], signature: null };

export function Mission({ profile, api, live, onProfile }: { profile: ProfileView; api: RepmeApi; live: boolean; onProfile: (p: ProfileView) => void }) {
  const t = useT(); const loc = useI18n().locale === 'en' ? 'en' : 'es';
  const pi: ProfessionalIdentity = { ...EMPTY_ID, ...(profile.professional_identity ?? {}) };
  const [tab, setTab] = useState<'pro' | 'mission'>('pro');
  const [f, setF] = useState({
    display_name: profile.display_name, headline: pi.headline ?? '', city: profile.city, years: pi.years_experience?.toString() ?? '', bio: profile.bio,
    value_offer: pi.value_offer ?? '', specialties: pi.specialties.join(', '), skills: pi.skills.join(', '), industries: pi.industries.join(', '),
    linkedin: pi.linkedin_url ?? '', github: pi.github_url ?? '', portfolio: pi.portfolio_url ?? '', website: profile.website ?? '', contact_url: profile.contact_url ?? '', scheduling: profile.scheduling_url ?? '', inPerson: profile.in_person_scheduling_url ?? '', devLat: profile.device_lat ?? null as number | null, devLon: profile.device_lon ?? null as number | null,
    signature: pi.signature ?? '', goal: profile.goal, batch: Math.min(5, Math.max(1, profile.batch_size || 2)), radius: profile.search_radius_km ?? 0, searchCity: profile.search_city ?? '',
    aff: parsePrefs(profile.affinity_prefs), daily: Math.min(10, Math.max(1, profile.daily_contact_limit || 10)),
  });
  const [sugg, setSugg] = useState<{ name: string; label: string }[]>([]);
  const [locErr, setLocErr] = useState<string | null>(null);
  const useLocation = () => {
    setLocErr(null);
    if (!navigator.geolocation) { setLocErr(t('mission.loc.unsupported')); return; }
    navigator.geolocation.getCurrentPosition(
      pos => { set('devLat', Math.round(pos.coords.latitude * 100) / 100); set('devLon', Math.round(pos.coords.longitude * 100) / 100); },
      err => setLocErr(t(err.code === 1 ? 'mission.loc.denied' : err.code === 3 ? 'mission.loc.timeout' : 'mission.loc.unavailable')), { timeout: 15_000, maximumAge: 600_000 });
  };
  const suggTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const suggest = (q: string) => {
    if (suggTimer.current) clearTimeout(suggTimer.current);
    if (q.trim().length < 2) { setSugg([]); return; }
    suggTimer.current = setTimeout(async () => { const r = await api.suggestCities(q.trim()); if (r.ok) setSugg(r.data.suggestions); }, 300);
  };
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF(p => ({ ...p, [k]: v }));
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const cvRef = useRef<HTMLInputElement>(null);
  const [exp, setExp] = useState<string[]>(pi.experience);

  const save = async () => {
    setBusy('save'); setMsg(null);
    const identity: ProfessionalIdentity = {
      signature: nul(f.signature.split('\n').map(l => l.trim()).filter(Boolean).slice(0, 6).join('\n')), headline: nul(f.headline), years_experience: f.years.trim() ? Math.max(0, Math.min(70, parseInt(f.years, 10) || 0)) : null,
      specialties: csv(f.specialties), skills: csv(f.skills), industries: csv(f.industries), experience: exp, value_offer: nul(f.value_offer),
      linkedin_url: link(f.linkedin), github_url: link(f.github), portfolio_url: link(f.portfolio), other_links: pi.other_links,
    };
    const input: ProfileEditable = {
      display_name: f.display_name.trim(), bio: f.bio.trim(), city: f.city.trim(), goal: f.goal.trim(), website: link(f.website), contact_url: link(f.contact_url), scheduling_url: link(f.scheduling), in_person_scheduling_url: link(f.inPerson), device_lat: f.devLat, device_lon: f.devLon,
      professional_identity: identity, avatar_id: profile.avatar_id, whatsapp_number: profile.whatsapp_number, whatsapp_confirmed: profile.whatsapp_confirmed,
      whatsapp_share_enabled: profile.whatsapp_share_enabled, mode: 'networking', batch_size: f.batch, daily_contact_limit: f.daily, frequency: 'manual', search_radius_km: f.radius, search_city: f.searchCity.trim() || null, affinity_prefs: parsePrefs(f.aff),
    };
    const r = await api.saveProfile(input);
    setBusy(null);
    if (!r.ok) setMsg({ ok: false, t: errText(t, r.code, r.message) }); else { onProfile(r.data); setMsg({ ok: true, t: t('mission.saved') }); }
  };
  const upload = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) return setMsg({ ok: false, t: t('mission.photo.tooBig') });
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) return setMsg({ ok: false, t: t('mission.photo.badType') });
    setBusy('photo'); setMsg(null);
    const r = await api.uploadAvatar(file); setBusy(null);
    if (!r.ok) setMsg({ ok: false, t: errText(t, r.code, r.message) }); else { onProfile(r.data); setMsg({ ok: true, t: t('mission.photo.updated') }); }
  };
  const importCv = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) return setMsg({ ok: false, t: t('mission.cv.tooBig') });
    if (file.type !== 'application/pdf') return setMsg({ ok: false, t: t('mission.cv.badType') });
    setBusy('cv'); setMsg(null);
    const r = await api.importCv(file); setBusy(null);
    if (!r.ok) return setMsg({ ok: false, t: errText(t, r.code, r.message) });
    const c = r.data, id = c.professional_identity;
    setF(p => ({
      ...p, display_name: c.display_name ?? p.display_name, bio: c.bio ?? p.bio, city: c.city ?? p.city, website: c.website ?? p.website,
      headline: id.headline ?? p.headline, years: id.years_experience != null ? String(id.years_experience) : p.years, value_offer: id.value_offer ?? p.value_offer,
      specialties: id.specialties.length ? id.specialties.join(', ') : p.specialties, skills: id.skills.length ? id.skills.join(', ') : p.skills,
      industries: id.industries.length ? id.industries.join(', ') : p.industries,
      linkedin: id.linkedin_url ?? p.linkedin, github: id.github_url ?? p.github, portfolio: id.portfolio_url ?? p.portfolio,
    }));
    if (id.experience.length) setExp(id.experience);
    setMsg({ ok: true, t: t('mission.cv.read') });
  };
  const remove = async () => { setBusy('photo'); const r = await api.deleteAvatar(); setBusy(null); if (!r.ok) setMsg({ ok: false, t: errText(t, r.code, r.message) }); else { onProfile(r.data); setMsg({ ok: true, t: t('mission.photo.removed') }); } };

  const dis = !live;
  return (
    <div>
      <h1 className="text-[22px] font-bold sm:text-[28px]">{t('mission.title')}</h1>
      <div role="tablist" className="mt-3 flex gap-2">
        {([['pro', t('mission.tab.pro')], ['mission', t('mission.tab.mission')]] as const).map(([k, l]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`min-h-10 rounded-full px-4 text-[14px] font-semibold ${tab === k ? 'bg-ink text-bg' : 'border border-input bg-surface'}`}>{l}</button>
        ))}
      </div>
      {dis && <p className="mt-3 rounded-xl bg-warnbg p-3 text-[13px] text-warn">{t('mission.preview.banner')}</p>}
      {msg && <p role="status" className={`mt-3 rounded-xl p-3 text-[14px] ${msg.ok ? 'bg-tint text-primary' : 'bg-errbg text-err'}`}>{msg.t}</p>}

      {tab === 'pro' ? (
        <div className="mt-4 space-y-5">
          <Card>
            <h2 className="text-[17px] font-bold">{t('mission.photo.title')}</h2>
            <div className="mt-3 flex items-center gap-4">
              <Avatar name={f.display_name || t('mission.you')} url={profile.avatar_url} size={80} ring />
              <div className="flex flex-wrap gap-2">
                <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={e => { upload(e.target.files?.[0]); e.target.value = ''; }} />
                <Btn onClick={() => fileRef.current?.click()} disabled={dis || busy === 'photo'}>{busy === 'photo' ? <Spinner /> : <Camera size={15} />} {t('mission.photo.upload')}</Btn>
                {profile.avatar_path && <Btn v="ghost" onClick={remove} disabled={busy === 'photo'}><Trash2 size={15} /> {t('mission.photo.remove')}</Btn>}
              </div>
            </div>
            <p className="mt-2 text-[12px] text-ink2">{t('mission.photo.hint')}</p>
          </Card>
          <Card>
            <h2 className="text-[17px] font-bold">{t('mission.cv.title')}</h2>
            <p className="mt-1 text-[13px] text-ink2">{t('mission.cv.desc')}</p>
            <input ref={cvRef} type="file" accept="application/pdf" hidden onChange={e => { importCv(e.target.files?.[0]); e.target.value = ''; }} />
            <div className="mt-3"><Btn onClick={() => cvRef.current?.click()} disabled={dis || busy === 'cv'}>{busy === 'cv' ? <Spinner /> : <FileText size={15} />} {busy === 'cv' ? t('mission.cv.reading') : t('mission.cv.import')}</Btn>{dis && <p className="mt-2 text-[12px] font-semibold text-warn">{t('mission.cv.disabled')}</p>}</div>
          </Card>
          <Card>
            <h2 className="text-[17px] font-bold">{t('mission.details.title')}</h2>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <Field label={t('mission.details.name')}><input className={inp} disabled={dis} value={f.display_name} onChange={e => set('display_name', e.target.value)} /></Field>
              <Field label={t('mission.details.headline')}><input className={inp} disabled={dis} value={f.headline} onChange={e => set('headline', e.target.value)} /></Field>
              <Field label={t('mission.details.city')}><input className={inp} disabled={dis} value={f.city} onChange={e => set('city', e.target.value)} /></Field>
              <Field label={t('mission.details.years')}><input className={inp} disabled={dis} inputMode="numeric" value={f.years} onChange={e => set('years', e.target.value.replace(/\D/g, ''))} /></Field>
            </div>
            <div className="mt-3"><Field label={t('mission.details.bio')}><textarea rows={4} maxLength={4000} className={`${inp} py-2`} disabled={dis} value={f.bio} onChange={e => set('bio', e.target.value)} /></Field></div>
          </Card>
          <Card>
            <h2 className="text-[17px] font-bold">{t('mission.knows.title')}</h2>
            <div className="mt-3 space-y-3">
              <Field label={t('mission.knows.offer')}><textarea rows={2} className={`${inp} py-2`} disabled={dis} value={f.value_offer} onChange={e => set('value_offer', e.target.value)} /></Field>
              <Field label={t('mission.knows.specialties')} hint={t('mission.knows.commaHint')}><input className={inp} disabled={dis} value={f.specialties} onChange={e => set('specialties', e.target.value)} /></Field>
              <Field label={t('mission.knows.skills')} hint={t('mission.knows.commaHint')}><input className={inp} disabled={dis} value={f.skills} onChange={e => set('skills', e.target.value)} /></Field>
              <Field label={t('mission.knows.industries')} hint={t('mission.knows.commaHint')}><input className={inp} disabled={dis} value={f.industries} onChange={e => set('industries', e.target.value)} /></Field>
            </div>
          </Card>
          <Card>
            <h2 className="text-[17px] font-bold">{t('mission.links.title')}</h2>
            <p className="text-[12px] text-ink2">{t('mission.links.httpsOnly')}</p>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <Field label="LinkedIn"><input className={inp} disabled={dis} value={f.linkedin} onChange={e => set('linkedin', e.target.value)} /></Field>
              <Field label="GitHub"><input className={inp} disabled={dis} value={f.github} onChange={e => set('github', e.target.value)} /></Field>
              <Field label={t('mission.links.website')}><input className={inp} disabled={dis} value={f.website} onChange={e => set('website', e.target.value)} /></Field>
              <Field label={t('mission.links.portfolio')}><input className={inp} disabled={dis} value={f.portfolio} onChange={e => set('portfolio', e.target.value)} /></Field>
              <Field label={t('mission.links.contact')}><input className={inp} disabled={dis} value={f.contact_url} onChange={e => set('contact_url', e.target.value)} /></Field>
              <Field label={t('mission.links.inPerson')} hint={t('mission.links.inPersonHint')}><input className={inp} disabled={dis} inputMode="url" placeholder="https://calendly.com/tu-usuario/cafe" value={f.inPerson} onChange={e => set('inPerson', e.target.value)} /></Field>
              <Field label={t('mission.links.scheduling')} hint={t('mission.links.schedulingHint')}><input className={inp} disabled={dis} inputMode="url" placeholder="https://calendly.com/tu-usuario/30min" value={f.scheduling} onChange={e => set('scheduling', e.target.value)} /></Field>
            </div>
          </Card>
          <Card>
            <h2 className="text-[17px] font-bold">{t('mission.sig.title')}</h2>
            <p className="text-[12px] text-ink2">{t('mission.sig.hint')}</p>
            <textarea className={inp + ' mt-3 min-h-24'} rows={4} maxLength={300} disabled={dis} value={f.signature} placeholder={defaultSignature({ display_name: f.display_name, website: f.website, professional_identity: { headline: f.headline } })} onChange={e => set('signature', e.target.value)} />
            <p className="mt-3 text-[12px] font-semibold text-ink2">{t('mission.sig.preview')}</p>
            <pre className="mt-1 whitespace-pre-wrap rounded-xl border border-line bg-paper px-3 py-2 font-sans text-[14px]">{'Saludos,\n' + (signatureFor({ display_name: f.display_name, website: f.website, professional_identity: { headline: f.headline, signature: f.signature } }))}</pre>
            {f.signature && <button type="button" className="mt-2 min-h-11 text-[13px] font-semibold text-forest underline" onClick={() => set('signature', '')}>{t('mission.sig.reset')}</button>}
          </Card>
        </div>
      ) : (
        <div className="mt-4 space-y-5">
          <Card>
            <h2 className="text-[17px] font-bold">{t('mission.mode.title')}</h2>
            <div className="mt-3 grid gap-2 sm:grid-cols-3">
              <div className="rounded-2xl border-2 border-primary bg-tint p-3 text-[14px] font-semibold">{t('mission.mode.networking')} <span className="block text-[12px] font-normal text-ink2">{t('mission.mode.networkingHint')}</span></div>
              {([['career', t('mission.mode.career')], ['business', t('mission.mode.business')]] as const).map(([k, m]) => <div key={k} aria-disabled className="rounded-2xl border border-line bg-neutral p-3 text-[14px] font-semibold text-ink2">{m} <span className="block text-[12px] font-normal">{t('mission.mode.soon')}</span></div>)}
            </div>
          </Card>
          <Card>
            <Field label={t('mission.goal')}><textarea rows={3} maxLength={1000} className={`${inp} py-2`} disabled={dis} value={f.goal} onChange={e => set('goal', e.target.value)} /></Field>
            <fieldset className="mt-4">
              <legend className="text-[13px] font-semibold">{t('mission.batch.legend')}</legend>
              <div className="mt-2 flex gap-2">{[1, 2, 3, 4, 5].map(n => <button key={n} type="button" disabled={dis} aria-pressed={f.batch === n} onClick={() => set('batch', n)} className={`min-h-11 min-w-16 rounded-xl border px-4 font-semibold ${f.batch === n ? 'border-primary bg-tint text-primary' : 'border-input bg-surface'}`}>{n}</button>)}</div>
              <p className="mt-1 text-[12px] text-ink2">{t('mission.batch.hint')}</p>
            </fieldset>
            <fieldset className="mt-4">
              <legend className="text-[13px] font-semibold">{t('mission.daily.legend')}</legend>
              <div className="mt-2 flex flex-wrap items-center gap-3">
                <input type="range" min={1} max={10} step={1} disabled={dis} value={f.daily} onChange={e => set('daily', Number(e.target.value))} aria-label={t('mission.daily.legend')} className="w-48 accent-[var(--primary,#2E8B65)]" />
                <span className="min-w-6 text-[16px] font-bold">{f.daily}</span>
              </div>
              <p className="mt-1 text-[12px] text-ink2">{t('mission.daily.hint')}</p>
            </fieldset>
            <fieldset className="mt-4">
              <legend className="text-[13px] font-semibold">{t('mission.aff.legend')}</legend>
              <div className="mt-2 flex flex-wrap gap-2">{(['same', 'both', 'complementary'] as const).map(m => <button key={m} type="button" disabled={dis} aria-pressed={f.aff.mode === m} onClick={() => set('aff', { ...f.aff, mode: m, topics: m !== 'same' && !f.aff.topics.length ? suggestDisciplines(`${f.goal} ${f.specialties} ${f.headline}`, 2).map(d => d.id) : f.aff.topics })} className={`min-h-11 rounded-xl border px-4 font-semibold ${f.aff.mode === m ? 'border-primary bg-tint text-primary' : 'border-input bg-surface'}`}>{t(`mission.aff.${m}`)}</button>)}</div>
              <p className="mt-1 text-[12px] text-ink2">{t('mission.aff.hint')}</p>
              {f.aff.mode !== 'same' && (
                <div className="mt-3">
                  <p className="text-[12px] font-semibold">{t('mission.aff.topics')}</p>
                  <div className="mt-2 flex flex-wrap gap-2">{DISCIPLINES.map(d => { const on = f.aff.topics.includes(d.id); return <button key={d.id} type="button" disabled={dis || (!on && f.aff.topics.length >= 3)} aria-pressed={on} onClick={() => set('aff', { ...f.aff, topics: on ? f.aff.topics.filter(x => x !== d.id) : [...f.aff.topics, d.id] })} className={`min-h-9 rounded-full border px-3 text-[13px] ${on ? 'border-primary bg-tint font-semibold text-primary' : 'border-input bg-surface'}`}>{d.label[loc]}</button>; })}</div>
                  <input className={`${inp} mt-2`} maxLength={60} disabled={dis} placeholder={t('mission.aff.extra')} value={f.aff.extra ?? ''} onChange={e => set('aff', { ...f.aff, extra: e.target.value })} />
                  {!f.aff.topics.length && !(f.aff.extra ?? '').trim() && <p className="mt-1 text-[12px] font-semibold text-warn">{t('mission.aff.none')}</p>}
                </div>
              )}
            </fieldset>
            <fieldset className="mt-4">
              <legend className="text-[13px] font-semibold">{t('mission.radius.legend')}</legend>
              <label className="mt-2 block text-[12px] font-semibold">{t('mission.searchCity.label')}
                <input className={`${inp} mt-1`} maxLength={160} disabled={dis} list="search-city-list" placeholder={f.city || t('mission.searchCity.ph')} value={f.searchCity} onChange={e => { set('searchCity', e.target.value); void suggest(e.target.value); }} autoComplete="off" />
                <datalist id="search-city-list">{sugg.map(s => <option key={s.label} value={s.label} />)}</datalist>
              </label>
              <p className="mt-1 text-[12px] text-ink2">{f.searchCity.trim() ? t('mission.searchCity.other', { city: f.city || '—' }) : t('mission.searchCity.home')}{f.searchCity.trim() && <button type="button" disabled={dis} onClick={() => set('searchCity', '')} className="ml-2 font-semibold text-primary underline-offset-2 hover:underline">{t('mission.searchCity.reset')}</button>}</p>
              <div className="mt-2 flex flex-wrap items-center gap-2 text-[12px]">
                {f.devLat != null && f.devLon != null
                  ? <><span className="font-semibold text-primary">{t('mission.loc.on')}</span><button type="button" disabled={dis} onClick={() => { set('devLat', null); set('devLon', null); }} className="font-semibold text-primary underline-offset-2 hover:underline">{t('mission.loc.off')}</button></>
                  : <button type="button" disabled={dis} onClick={useLocation} className="rounded-xl border border-line px-3 py-2 font-semibold">{t('mission.loc.use')}</button>}
                {locErr && <span role="alert" className="text-warn">{locErr}</span>}
              </div>
              <p className="mt-1 text-[12px] text-ink2">{t('mission.loc.hint')}</p>
              <div className="mt-3 flex flex-wrap gap-2">{([[0, t('mission.radius.city')], [10, '10 km'], [25, '25 km'], [50, '50 km'], [100, '100 km'], [200, '200 km']] as const).map(([km, l]) => <button key={km} type="button" disabled={dis} aria-pressed={f.radius === km} onClick={() => set('radius', km)} className={`min-h-11 rounded-xl border px-4 font-semibold ${f.radius === km ? 'border-primary bg-tint text-primary' : 'border-input bg-surface'}`}>{l}</button>)}</div>
              <p className="mt-1 text-[12px] text-ink2">{t('mission.radius.hint')}</p>
              {profile.geo && ((profile.search_radius_km ?? 0) > 0 || !!profile.search_city) && <p className="mt-1 text-[12px] font-semibold text-primary">{t('mission.radius.searching', { label: profile.geo.label, n: profile.geo.nearby.length, km: profile.geo.radius_km })}</p>}
              {!profile.geo && (profile.search_radius_km ?? 0) > 0 && <p className="mt-1 text-[12px] font-semibold text-warn">{t('mission.radius.noGeo')}</p>}
            </fieldset>
          </Card>
        </div>
      )}
      {msg && !msg.ok && <p role="alert" className="mt-4 rounded-xl bg-errbg p-3 text-[14px] text-err">{msg.t}</p>}
      <div className="mt-5"><Btn v="primary" onClick={save} disabled={dis || busy === 'save'}>{busy === 'save' ? <Spinner /> : null} {tab === 'pro' ? t('mission.save.pro') : t('mission.save.mission')}</Btn></div>
    </div>
  );
}
