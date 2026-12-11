'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Briefcase, LogOut, Settings as SettingsIcon, Target, UserRound } from 'lucide-react';
import type { Session } from '@supabase/supabase-js';
import { useT } from '@/i18n';
import { errText } from '@/i18n/errors';
import { sb } from '@/lib/supabase-browser';
import { liveApi } from '@/services/repme-api.live';
import { mockApi } from '@/services/repme-api.mock';
import { DEMO_PROFILE } from '@/fixtures/demo';
import type { DashboardView, GoogleStatus, OpportunityView, ProfileView } from '@/types/ui';
import { Opportunities } from './Opportunities';
import { Mission } from './Mission';
import { Settings } from './Settings';
import { Login } from './Login';
import { LangSwitch } from './LangSwitch';
import { Landing } from './Landing';
import { Avatar, Btn, youSrc } from './ui';
import { uuid } from './util';

type Screen = 'opps' | 'mission' | 'settings' | 'login';

export default function App() {
  const t = useT();
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [screen, setScreen] = useState<Screen>('opps');
  const [dash, setDash] = useState<DashboardView | null>(null);
  const [profile, setProfile] = useState<ProfileView | null>(null);
  const [google, setGoogle] = useState<GoogleStatus | null>(null);
  const [gNotice, setGNotice] = useState<'ok' | 'error' | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [runError, setRunError] = useState<string | null>(null);
  const live = !!session;
  const api = live ? liveApi : mockApi;
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    sb().auth.getSession().then(({ data }) => alive.current && setSession(data.session));
    // Supabase re-emits the session on tab focus / token refresh: keep the same object for the same user so nothing reloads.
    const { data: sub } = sb().auth.onAuthStateChange((_e, s) => setSession(prev => (prev && s && prev.user.id === s.user.id ? prev : s)));
    return () => { alive.current = false; sub.subscription.unsubscribe(); };
  }, []);

  const load = useCallback(async () => {
    setLoadErr(null);
    const [p, d, g] = await Promise.all([api.getProfile(), api.getDashboard('networking'), api.getGoogle()]);
    if (!alive.current) return;
    setGoogle(g.ok ? g.data : null);
    if (p.ok) setProfile(p.data); else { setProfile(live ? null : DEMO_PROFILE); setLoadErr(errText(t, p.code, p.message)); }
    if (d.ok) setDash(d.data); else { setDash(null); setLoadErr(errText(t, d.code, d.message)); }
    if (d.ok && d.data.run?.status === 'running') setRunning(true);
  }, [api, live]);

  // The server redirects back from Google with ?screen=settings&google=ok|error: read it once, then clean the URL.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const g = q.get('google');
    if (g !== 'ok' && g !== 'error') return;
    setGNotice(g); setScreen('settings');
    q.delete('google'); q.delete('screen');
    const qs = q.toString();
    window.history.replaceState(null, '', window.location.pathname + (qs ? `?${qs}` : '') + window.location.hash);
  }, []);

  const uid = session === undefined ? undefined : session?.user.id ?? null;
  useEffect(() => { if (uid !== undefined) { setDash(null); setProfile(null); setGoogle(null); setRunError(null); load(); if (uid) setScreen(s => (s === 'login' ? 'opps' : s)); } // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid]);

  // Poll the real run stage while a run is in flight (live only).
  useEffect(() => {
    if (!running || !live) return;
    const t = setInterval(async () => { const d = await liveApi.getDashboard('networking'); if (d.ok && alive.current) { setDash(d.data); if (d.data.run?.status !== 'running') setRunning(false); } }, 3000);
    return () => clearInterval(t);
  }, [running, live]);

  const find = async (provided?: string[]) => {
    setRunning(true); setRunError(null);
    const r = await liveApi.startRun({ request_id: uuid(), ...(provided?.length ? { provided_profiles: provided } : {}) });
    if (!r.ok && r.code !== 'RUN_ACTIVE') setRunError(errText(t, r.code, r.message));
    const d = await liveApi.getDashboard('networking');
    if (d.ok) setDash(d.data);
    // If the request dropped or another run is active, keep following the real run instead of showing an empty result.
    setRunning(d.ok && d.data.run?.status === 'running');
  };
  const changed = (o: OpportunityView) => setDash(d => d && { ...d, opportunities: d.opportunities.map(x => x.id === o.id ? o : x), metrics: { ...d.metrics, approved: d.opportunities.map(x => x.id === o.id ? o : x).filter(x => x.approved_version !== null).length } });
  const signOut = async () => { await sb().auth.signOut(); setScreen('opps'); };

  const nav = [['opps', t('shell.nav.opps'), Target], ['mission', t('shell.nav.mission'), UserRound], ['settings', t('shell.nav.settings'), SettingsIcon]] as const;
  const me = profile; // never show the fictional demo profile while a real profile is loading
  const content = session === undefined ? <p className="text-[14px] text-ink2">{t('shell.loading')}</p>
    : screen === 'login' ? <Login onDone={() => setScreen('opps')} onCancel={() => setScreen('opps')} />
    : loadErr && !profile ? <div role="alert" className="rounded-2xl bg-errbg p-4 text-[14px] text-err">{loadErr}<div className="mt-2"><Btn onClick={load}>{t('shell.retry')}</Btn></div></div>
    : !profile ? <p className="text-[14px] text-ink2">{t('shell.loading')}</p>
    : screen === 'mission' ? <Mission key={profile.user_id} profile={profile} api={api} live={live} onProfile={setProfile} />
    : screen === 'settings' ? <Settings google={google} api={api} live={live} notice={gNotice} onGoogle={setGoogle} />
    : <Opportunities dash={dash} profile={profile} api={api} scenario={live ? 'live' : 'demo'} live={live} google={google} running={running} runStage={dash?.run?.status === 'running' ? dash.run.stage : null} runError={runError}
        onFind={find} onSignIn={() => setScreen('login')} onChanged={changed} />;

  // Signed out: landing (its button opens the login). No fictional preview data any more.
  if (session === null) return screen === 'login'
    ? <div className="mx-auto min-h-dvh max-w-md p-4 pt-10"><Login onDone={() => setScreen('opps')} onCancel={() => setScreen('opps')} /></div>
    : <Landing onStart={() => setScreen('login')} />;

  return (
    <div className="min-h-dvh lg:flex">
      <aside className="hidden w-52 shrink-0 flex-col overflow-y-auto bg-side p-4 text-onside lg:sticky lg:top-0 lg:flex lg:h-dvh">
        <div className="flex items-center gap-2"><span className="flex h-8 w-8 items-center justify-center rounded-lg bg-mint font-bold text-onmint">R</span><div><div className="font-bold text-white">RepMe</div><div className="text-[11px] leading-tight opacity-80">{t('shell.tagline')}</div></div></div>
        <nav className="mt-6 space-y-1">
          {nav.map(([k, l, I]) => <button key={k} onClick={() => setScreen(k)} aria-current={screen === k} className={`flex min-h-11 w-full items-center gap-2 rounded-xl px-3 text-[14px] font-semibold ${screen === k ? 'bg-white/15 text-white' : 'hover:bg-white/10'}`}><I size={16} /> {l}</button>)}
          <div className="flex min-h-11 items-center gap-2 rounded-xl px-3 text-[14px] opacity-50"><Briefcase size={16} /> {t('shell.career')} <span className="text-[10px]">{t('shell.soon')}</span></div>
        </nav>
        <LangSwitch className="mt-auto self-start" />
        <div className="mt-3 rounded-xl bg-white/10 p-3">
          <div className="flex min-h-9 items-center gap-2">{me && <><Avatar name={me.display_name} url={youSrc(me)} size={36} /><div className="min-w-0"><div className="truncate text-[13px] font-semibold text-white">{me.display_name}</div><div className="text-[11px] opacity-80">{t('shell.mode.networking', { city: me.city.split(',')[0] })}</div></div></>}</div>
          {live ? <button onClick={signOut} className="mt-2 flex min-h-9 items-center gap-1 text-[12px] font-semibold text-mint"><LogOut size={13} /> {t('shell.signOut')}</button>
            : <button onClick={() => setScreen('login')} className="mt-2 min-h-9 text-[12px] font-semibold text-mint">{t('shell.signIn')}</button>}
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        {!live && session !== undefined && <div className="bg-warnbg px-4 py-2 text-center text-[12px] font-semibold text-warn">{t('shell.preview')}</div>}
        <div className="sticky top-0 z-30 flex items-center justify-between bg-side px-4 pb-3 pt-[max(12px,env(safe-area-inset-top))] text-white lg:hidden">
          <div className="flex items-center gap-2 font-bold"><span className="flex h-7 w-7 items-center justify-center rounded-lg bg-mint text-onmint">R</span> RepMe</div>
          <LangSwitch className="ml-auto mr-3" />
          {live ? <button onClick={signOut} className="min-h-9 text-[13px] font-semibold text-mint">{t('shell.signOut')}</button> : <button onClick={() => setScreen('login')} className="min-h-9 text-[13px] font-semibold text-mint">{t('shell.signIn')}</button>}
        </div>
        <main className="mx-auto w-full max-w-[1180px] p-4 pb-36 sm:px-6 sm:pt-6 sm:pb-36 lg:pb-10">{content}</main>
        <nav className="fixed inset-x-0 bottom-0 z-20 flex border-t border-line bg-white/90 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden" aria-label={t('shell.mainNav')}>
          {nav.map(([k, l, I]) => <button key={k} onClick={() => setScreen(k)} aria-current={screen === k} className={`flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-[12px] font-semibold ${screen === k ? 'text-primary' : 'text-ink2'}`}><I size={20} /> {l}</button>)}
        </nav>
      </div>
    </div>
  );
}
