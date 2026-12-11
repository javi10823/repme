'use client';
import { useRef, useState } from 'react';
import { Camera, FileText, Trash2 } from 'lucide-react';
import type { ProfessionalIdentity, ProfileView } from '@/types/ui';
import type { ProfileEditable, RepmeApi } from '@/services/repme-api';
import { Avatar, Btn, Card, Spinner } from './ui';

const csv = (s: string) => s.split(',').map(x => x.trim()).filter(Boolean);
const nul = (s: string) => (s.trim() ? s.trim() : null);
const link = (s: string) => { const t = s.trim(); if (!t) return null; return /^https?:\/\//i.test(t) ? t.replace(/^http:\/\//i, 'https://') : `https://${t.replace(/^\/+/, '')}`; };
const Field = ({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) =>
  <label className="block text-[13px] font-semibold">{label}{children}{hint && <span className="mt-0.5 block text-[12px] font-normal text-ink2">{hint}</span>}</label>;
const inp = 'mt-1 min-h-11 w-full rounded-xl border border-input px-3 text-[15px] font-normal disabled:bg-neutral';

const EMPTY_ID: ProfessionalIdentity = { headline: null, years_experience: null, specialties: [], skills: [], industries: [], experience: [], value_offer: null, linkedin_url: null, github_url: null, portfolio_url: null, other_links: [] };

export function Mission({ profile, api, live, onProfile }: { profile: ProfileView; api: RepmeApi; live: boolean; onProfile: (p: ProfileView) => void }) {
  const pi: ProfessionalIdentity = { ...EMPTY_ID, ...(profile.professional_identity ?? {}) };
  const [tab, setTab] = useState<'pro' | 'mission'>('pro');
  const [f, setF] = useState({
    display_name: profile.display_name, headline: pi.headline ?? '', city: profile.city, years: pi.years_experience?.toString() ?? '', bio: profile.bio,
    value_offer: pi.value_offer ?? '', specialties: pi.specialties.join(', '), skills: pi.skills.join(', '), industries: pi.industries.join(', '),
    linkedin: pi.linkedin_url ?? '', github: pi.github_url ?? '', portfolio: pi.portfolio_url ?? '', website: profile.website ?? '', contact_url: profile.contact_url ?? '',
    goal: profile.goal, batch: profile.batch_size === 1 ? 1 : 2, radius: profile.search_radius_km ?? 0,
  });
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF(p => ({ ...p, [k]: v }));
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const cvRef = useRef<HTMLInputElement>(null);
  const [exp, setExp] = useState<string[]>(pi.experience);

  const save = async () => {
    setBusy('save'); setMsg(null);
    const identity: ProfessionalIdentity = {
      headline: nul(f.headline), years_experience: f.years.trim() ? Math.max(0, Math.min(70, parseInt(f.years, 10) || 0)) : null,
      specialties: csv(f.specialties), skills: csv(f.skills), industries: csv(f.industries), experience: exp, value_offer: nul(f.value_offer),
      linkedin_url: link(f.linkedin), github_url: link(f.github), portfolio_url: link(f.portfolio), other_links: pi.other_links,
    };
    const input: ProfileEditable = {
      display_name: f.display_name.trim(), bio: f.bio.trim(), city: f.city.trim(), goal: f.goal.trim(), website: link(f.website), contact_url: link(f.contact_url),
      professional_identity: identity, avatar_id: profile.avatar_id, whatsapp_number: profile.whatsapp_number, whatsapp_confirmed: profile.whatsapp_confirmed,
      whatsapp_share_enabled: profile.whatsapp_share_enabled, mode: 'networking', batch_size: f.batch, daily_contact_limit: profile.daily_contact_limit, frequency: 'manual', search_radius_km: f.radius,
    };
    const r = await api.saveProfile(input);
    setBusy(null);
    if (!r.ok) setMsg({ ok: false, t: r.message }); else { onProfile(r.data); setMsg({ ok: true, t: 'Saved. Applies to your next search.' }); }
  };
  const upload = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) return setMsg({ ok: false, t: 'Photo must be 2 MB or less.' });
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) return setMsg({ ok: false, t: 'Use a JPG, PNG or WebP image.' });
    setBusy('photo'); setMsg(null);
    const r = await api.uploadAvatar(file); setBusy(null);
    if (!r.ok) setMsg({ ok: false, t: r.message }); else { onProfile(r.data); setMsg({ ok: true, t: 'Photo updated.' }); }
  };
  const importCv = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) return setMsg({ ok: false, t: 'The PDF must be 5 MB or less.' });
    if (file.type !== 'application/pdf') return setMsg({ ok: false, t: 'Use a PDF file.' });
    setBusy('cv'); setMsg(null);
    const r = await api.importCv(file); setBusy(null);
    if (!r.ok) return setMsg({ ok: false, t: r.message });
    const c = r.data, id = c.professional_identity;
    setF(p => ({
      ...p, display_name: c.display_name ?? p.display_name, bio: c.bio ?? p.bio, city: c.city ?? p.city, website: c.website ?? p.website,
      headline: id.headline ?? p.headline, years: id.years_experience != null ? String(id.years_experience) : p.years, value_offer: id.value_offer ?? p.value_offer,
      specialties: id.specialties.length ? id.specialties.join(', ') : p.specialties, skills: id.skills.length ? id.skills.join(', ') : p.skills,
      industries: id.industries.length ? id.industries.join(', ') : p.industries,
      linkedin: id.linkedin_url ?? p.linkedin, github: id.github_url ?? p.github, portfolio: id.portfolio_url ?? p.portfolio,
    }));
    if (id.experience.length) setExp(id.experience);
    setMsg({ ok: true, t: 'CV read. Review the suggested fields below, then press Save profile. Nothing is saved yet and the PDF is not stored.' });
  };
  const remove = async () => { setBusy('photo'); const r = await api.deleteAvatar(); setBusy(null); if (!r.ok) setMsg({ ok: false, t: r.message }); else { onProfile(r.data); setMsg({ ok: true, t: 'Photo removed.' }); } };

  const dis = !live;
  return (
    <div>
      <h1 className="text-[22px] font-bold sm:text-[28px]">Profile &amp; mission</h1>
      <div role="tablist" className="mt-3 flex gap-2">
        {([['pro', 'My professional profile'], ['mission', 'My mission']] as const).map(([k, l]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`min-h-10 rounded-full px-4 text-[14px] font-semibold ${tab === k ? 'bg-ink text-white' : 'border border-input bg-white'}`}>{l}</button>
        ))}
      </div>
      {dis && <p className="mt-3 rounded-xl bg-warnbg p-3 text-[13px] text-warn">Interactive preview — fictional data. Sign in to edit your real profile.</p>}
      {msg && <p role="status" className={`mt-3 rounded-xl p-3 text-[14px] ${msg.ok ? 'bg-tint text-primary' : 'bg-errbg text-err'}`}>{msg.t}</p>}

      {tab === 'pro' ? (
        <div className="mt-4 space-y-5">
          <Card>
            <h2 className="text-[17px] font-bold">Profile photo</h2>
            <div className="mt-3 flex items-center gap-4">
              <Avatar name={f.display_name || 'You'} url={profile.avatar_url} size={80} ring />
              <div className="flex flex-wrap gap-2">
                <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={e => { upload(e.target.files?.[0]); e.target.value = ''; }} />
                <Btn onClick={() => fileRef.current?.click()} disabled={dis || busy === 'photo'}>{busy === 'photo' ? <Spinner /> : <Camera size={15} />} Upload photo</Btn>
                {profile.avatar_path && <Btn v="ghost" onClick={remove} disabled={busy === 'photo'}><Trash2 size={15} /> Remove</Btn>}
              </div>
            </div>
            <p className="mt-2 text-[12px] text-ink2">JPG, PNG or WebP, up to 2 MB. Stored privately in Supabase Storage. Without a photo, your initials are shown.</p>
          </Card>
          <Card>
            <h2 className="text-[17px] font-bold">Import from your CV</h2>
            <p className="mt-1 text-[13px] text-ink2">Upload a PDF (up to 5 MB) and RepMe suggests your profile fields. You review and edit them before saving; the PDF is not stored.</p>
            <input ref={cvRef} type="file" accept="application/pdf" hidden onChange={e => { importCv(e.target.files?.[0]); e.target.value = ''; }} />
            <div className="mt-3"><Btn onClick={() => cvRef.current?.click()} disabled={dis || busy === 'cv'}>{busy === 'cv' ? <Spinner /> : <FileText size={15} />} {busy === 'cv' ? 'Reading your CV…' : 'Import CV (PDF)'}</Btn>{dis && <p className="mt-2 text-[12px] font-semibold text-warn">Disabled in the preview. Sign in (top right) to import your CV.</p>}</div>
          </Card>
          <Card>
            <h2 className="text-[17px] font-bold">Professional details</h2>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <Field label="Full name"><input className={inp} disabled={dis} value={f.display_name} onChange={e => set('display_name', e.target.value)} /></Field>
              <Field label="Title"><input className={inp} disabled={dis} value={f.headline} onChange={e => set('headline', e.target.value)} /></Field>
              <Field label="City"><input className={inp} disabled={dis} value={f.city} onChange={e => set('city', e.target.value)} /></Field>
              <Field label="Years of experience"><input className={inp} disabled={dis} inputMode="numeric" value={f.years} onChange={e => set('years', e.target.value.replace(/\D/g, ''))} /></Field>
            </div>
            <div className="mt-3"><Field label="Bio"><textarea rows={4} maxLength={4000} className={`${inp} py-2`} disabled={dis} value={f.bio} onChange={e => set('bio', e.target.value)} /></Field></div>
          </Card>
          <Card>
            <h2 className="text-[17px] font-bold">What RepMe knows about you</h2>
            <div className="mt-3 space-y-3">
              <Field label="What you can offer your connections"><textarea rows={2} className={`${inp} py-2`} disabled={dis} value={f.value_offer} onChange={e => set('value_offer', e.target.value)} /></Field>
              <Field label="Specialties" hint="Comma separated"><input className={inp} disabled={dis} value={f.specialties} onChange={e => set('specialties', e.target.value)} /></Field>
              <Field label="Technical skills" hint="Comma separated"><input className={inp} disabled={dis} value={f.skills} onChange={e => set('skills', e.target.value)} /></Field>
              <Field label="Industries" hint="Comma separated"><input className={inp} disabled={dis} value={f.industries} onChange={e => set('industries', e.target.value)} /></Field>
            </div>
          </Card>
          <Card>
            <h2 className="text-[17px] font-bold">Links</h2>
            <p className="text-[12px] text-ink2">https:// links only.</p>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <Field label="LinkedIn"><input className={inp} disabled={dis} value={f.linkedin} onChange={e => set('linkedin', e.target.value)} /></Field>
              <Field label="GitHub"><input className={inp} disabled={dis} value={f.github} onChange={e => set('github', e.target.value)} /></Field>
              <Field label="Personal website"><input className={inp} disabled={dis} value={f.website} onChange={e => set('website', e.target.value)} /></Field>
              <Field label="Portfolio"><input className={inp} disabled={dis} value={f.portfolio} onChange={e => set('portfolio', e.target.value)} /></Field>
              <Field label="Contact URL"><input className={inp} disabled={dis} value={f.contact_url} onChange={e => set('contact_url', e.target.value)} /></Field>
            </div>
          </Card>
        </div>
      ) : (
        <div className="mt-4 space-y-5">
          <Card>
            <h2 className="text-[17px] font-bold">Representation mode</h2>
            <div className="mt-3 grid gap-2 sm:grid-cols-3">
              <div className="rounded-2xl border-2 border-primary bg-tint p-3 text-[14px] font-semibold">Networking <span className="block text-[12px] font-normal text-ink2">Meet people worth meeting</span></div>
              {['Career', 'Business'].map(m => <div key={m} aria-disabled className="rounded-2xl border border-line bg-neutral p-3 text-[14px] font-semibold text-ink2">{m} <span className="block text-[12px] font-normal">Coming soon</span></div>)}
            </div>
          </Card>
          <Card>
            <Field label="Current goal"><textarea rows={3} maxLength={1000} className={`${inp} py-2`} disabled={dis} value={f.goal} onChange={e => set('goal', e.target.value)} /></Field>
            <fieldset className="mt-4">
              <legend className="text-[13px] font-semibold">How many opportunities to select</legend>
              <div className="mt-2 flex gap-2">{[1, 2].map(n => <button key={n} type="button" disabled={dis} aria-pressed={f.batch === n} onClick={() => set('batch', n)} className={`min-h-11 min-w-16 rounded-xl border px-4 font-semibold ${f.batch === n ? 'border-primary bg-tint text-primary' : 'border-input bg-white'}`}>{n}</button>)}</div>
              <p className="mt-1 text-[12px] text-ink2">Applies to the next search.</p>
            </fieldset>
            <fieldset className="mt-4">
              <legend className="text-[13px] font-semibold">Search radius</legend>
              <div className="mt-2 flex flex-wrap gap-2">{([[0, 'City only'], [25, '25 km'], [50, '50 km'], [100, '100 km'], [200, '200 km']] as const).map(([km, l]) => <button key={km} type="button" disabled={dis} aria-pressed={f.radius === km} onClick={() => set('radius', km)} className={`min-h-11 rounded-xl border px-4 font-semibold ${f.radius === km ? 'border-primary bg-tint text-primary' : 'border-input bg-white'}`}>{l}</button>)}</div>
              <p className="mt-1 text-[12px] text-ink2">Include people in nearby towns. Distances are computed by RepMe (town centre to city centre). Applies after you save.</p>
              {profile.geo && (profile.search_radius_km ?? 0) > 0 && <p className="mt-1 text-[12px] font-semibold text-primary">Searching around {profile.geo.label} · {profile.geo.nearby.length} towns within {profile.geo.radius_km} km. Places: GeoNames.</p>}
              {!profile.geo && (profile.search_radius_km ?? 0) > 0 && <p className="mt-1 text-[12px] font-semibold text-warn">Couldn’t locate this city, so searches will cover the city only.</p>}
            </fieldset>
          </Card>
        </div>
      )}
      {msg && !msg.ok && <p role="alert" className="mt-4 rounded-xl bg-errbg p-3 text-[14px] text-err">{msg.t}</p>}
      <div className="mt-5"><Btn v="primary" onClick={save} disabled={dis || busy === 'save'}>{busy === 'save' ? <Spinner /> : null} {tab === 'pro' ? 'Save profile' : 'Save mission'}</Btn></div>
    </div>
  );
}
