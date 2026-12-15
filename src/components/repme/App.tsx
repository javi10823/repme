'use client';
import { ModeBadge } from './ModeBadge';
import { Logo } from './Logo';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { House, LogOut, MailCheck, Settings as SettingsIcon, ShieldCheck, Target, UserRound, UserSearch, Users } from 'lucide-react';
import type { Session } from '@supabase/supabase-js';
import { useI18n, useT } from '@/i18n';
import { errText } from '@/i18n/errors';
import { authUrlError } from '@/lib/invite-claim';
import { sb } from '@/lib/supabase-browser';
import { liveApi } from '@/services/repme-api.live';
import { mockApi, DEV as DEMO_DEV } from '@/services/repme-api.mock';
import { DEMO_PROFILE } from '@/fixtures/demo';
import type { DashboardView, GoogleStatus, MeView, OpportunityView, ProfileView } from '@/types/ui';
import { ThemeSwitch } from './ThemeSwitch';
import { Opportunities } from './Opportunities';
import { Mission } from './Mission';
import { Settings } from './Settings';
import { Contacts } from './Contacts';
import { Followups } from './Followups';
import { Admin } from './Admin';
import { ModelClients } from './ModelClients';
import { Login } from './Login';
import { Signup } from './Signup';
import { ForgotPassword } from './ForgotPassword';
import { ResetPassword } from './ResetPassword';
import { InviteGate } from './InviteGate';
import { Onboarding } from './Onboarding';
import { LangSwitch } from './LangSwitch';
import { Landing } from './Landing';
import { ContentSkeleton, ShellSkeleton } from './Skeleton';
import { Avatar, AvatarCtx, Btn, assignAvatars, avatarSrc, youSrc } from './ui';
import { Home as HomeScreen } from './Home';
import { isFollowDue, isTodo } from './Queue';
import { uuid } from './util';

type Screen = 'home' | 'opps' | 'contacts' | 'followups' | 'mission' | 'personas' | 'settings' | 'admin' | 'login' | 'signup' | 'forgot';

export default function App() {
  const t = useT(); const uiLocale = useI18n().locale;
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [screen, setScreen] = useState<Screen>('home');
  const [dash, setDash] = useState<DashboardView | null>(null);
  const [profile, setProfile] = useState<ProfileView | null>(null);
  const [google, setGoogle] = useState<GoogleStatus | null>(null);
  const [gNotice, setGNotice] = useState<'ok' | 'error' | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [me, setMe] = useState<MeView | null>(null);
  const [meErr, setMeErr] = useState<string | null>(null);
  const [dueCount, setDueCount] = useState(0);
  const [fuCount, setFuCount] = useState(0);
  const avatarMap = useMemo(() => assignAvatars((dash?.opportunities ?? []).map(o => ({ id: o.id, name: o.full_name })), profile?.avatar_id ? [avatarSrc(profile.avatar_id)] : []), [dash?.opportunities, profile?.avatar_id]);
  const oppCount = (dash?.opportunities ?? []).filter(o => isTodo(o) || isFollowDue(o)).length;
  const [recovery, setRecovery] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [runError, setRunError] = useState<string | null>(null);
  const live = !!session;
  const api = live ? liveApi : mockApi;
  const alive = useRef(true);
  const meRef = useRef<MeView | null>(null);

  useEffect(() => {
    alive.current = true;
    if (/type=(recovery|invite)/.test(window.location.hash)) setRecovery(true); // invitation e-mail link: the person chooses a password the same way as after a reset
    sb().auth.getSession().then(({ data }) => alive.current && setSession(data.session));
    // Supabase re-emits the session on tab focus / token refresh: keep the same object for the same user so nothing reloads.
    const { data: sub } = sb().auth.onAuthStateChange((e, s) => { if (e === 'PASSWORD_RECOVERY') setRecovery(true); if (e === 'SIGNED_OUT') setRecovery(false); setSession(prev => (prev && s && prev.user.id === s.user.id ? prev : s)); });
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

  /** Plan, onboarding state and quota. A failed refresh never blocks a user who already has `me`; only the first load shows a retryable error. */
  useEffect(() => { if (screen === 'home' && live) void refreshMe(); }, [screen]); // eslint-disable-line react-hooks/exhaustive-deps -- refresh the sends counter when returning to Home
  const refreshMe = useCallback(async () => {
    const r = await liveApi.getMe();
    if (!alive.current) return;
    if (r.ok) { meRef.current = r.data; setMe(r.data); setMeErr(null); }
    else if (!meRef.current) setMeErr(errText(t, r.code, r.message));
  }, [t]);

  // Supabase puts a failed redirect (e.g. Google account without an invitation: sign-up is closed) in the URL: say it in plain words, then clean the URL.
  useEffect(() => {
    const e = authUrlError(window.location.search, window.location.hash);
    if (!e) return;
    setAuthNotice(e === 'no_invite' ? t('auth.claim.noInvite') : e === 'provider' ? t('auth.claim.providerError') : t('auth.claim.linkError'));
    setScreen(e === 'no_invite' ? 'signup' : 'login');
    window.history.replaceState(null, '', window.location.pathname);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- read once on load

  // The server redirects back from Google with ?screen=settings&google=ok|error: read it once, then clean the URL.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const g = q.get('google');
    if (g !== 'ok' && g !== 'error') return;
    if (q.get('screen') === 'followups') setScreen('followups'); else { setGNotice(g); setScreen('settings'); }
    q.delete('google'); q.delete('screen');
    const qs = q.toString();
    window.history.replaceState(null, '', window.location.pathname + (qs ? `?${qs}` : '') + window.location.hash);
  }, []);

  const uid = session === undefined ? undefined : session?.user.id ?? null;
  useEffect(() => { if (uid !== undefined) { setDash(null); setProfile(null); setGoogle(null); setRunError(null); meRef.current = null; setMe(null); setMeErr(null); load(); if (uid) refreshMe(); setDueCount(0); if (uid) liveApi.getContacts().then(r => { if (r.ok && alive.current) setDueCount(r.data.due_count); }); setFuCount(0); if (uid) liveApi.getFollowupCounts().then(r => { if (r.ok && alive.current) setFuCount(r.data.needs_reply); }); if (uid) setScreen(s => (s === 'login' || s === 'signup' || s === 'forgot' ? 'opps' : s)); } // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid]);

  // Poll the real run stage while a run is in flight (live only).
  useEffect(() => {
    if (!running || !live) return;
    const t0 = Date.now();
    const iv = setInterval(async () => {
      if (Date.now() - t0 > 8 * 60_000) { setRunning(false); setRunError(t('opps.run.timeout')); refreshMe(); return; }
      const d = await liveApi.getDashboard('networking'); if (d.ok && alive.current) { setDash(d.data); if (d.data.run?.status !== 'running') { setRunning(false); refreshMe(); } } }, 3000);
    return () => clearInterval(iv);
  }, [running, live, refreshMe, t]);

  // The Admin entry only exists for the owner: leave the screen if the signed-in user is not one.
  useEffect(() => { if ((screen === 'admin' || screen === 'personas') && me && !me.is_owner) setScreen('home'); }, [screen, me]);

  const find = async (provided?: string[]) => {
    setRunning(true); setRunError(null);
    const r = await liveApi.startRun({ request_id: uuid(), lang: uiLocale === 'en' ? 'en' : 'es', ...(provided?.length ? { provided_profiles: provided } : {}) });
    if (!r.ok && r.code !== 'RUN_ACTIVE') setRunError(errText(t, r.code, r.message));
    const d = await liveApi.getDashboard('networking');
    if (d.ok) setDash(d.data);
    // If the request dropped or another run is active, keep following the real run instead of showing an empty result.
    setRunning(d.ok && d.data.run?.status === 'running');
    refreshMe();
  };
  const changed = (o: OpportunityView) => setDash(d => d && { ...d, opportunities: d.opportunities.map(x => x.id === o.id ? o : x), metrics: { ...d.metrics, approved: d.opportunities.map(x => x.id === o.id ? o : x).filter(x => x.approved_version !== null).length } });
  const signOut = async () => { await sb().auth.signOut(); setScreen('home'); };

  const nav = [['home', t('home.nav'), House], ['opps', t('shell.nav.opps'), Target], ['contacts', t('contacts.nav'), Users], ...(live && me?.is_owner ? [['followups', t('fu.nav'), MailCheck]] as const : []), ['mission', t('shell.nav.mission'), UserRound], ...(live && me?.is_owner ? [['personas', t('persona.nav'), UserSearch]] as const : []), ['settings', t('shell.nav.settings'), SettingsIcon],
    // Owner only: the API refuses everyone else (FORBIDDEN); hiding the entry is just UI.
    ...(live && me?.is_owner ? [['admin', t('admin.nav'), ShieldCheck]] as const : [])] as const;
  const prof = profile; // never show the fictional demo profile while a real profile is loading
  const content = session === undefined ? <ContentSkeleton />
    : screen === 'login' ? <Login notice={authNotice} onDone={() => setScreen('home')} onCancel={() => setScreen('home')} />
    : loadErr && !profile ? <div role="alert" className="rounded-2xl bg-errbg p-4 text-[14px] text-err">{loadErr}<div className="mt-2"><Btn onClick={load}>{t('shell.retry')}</Btn></div></div>
    : !profile ? <ContentSkeleton />
    : screen === 'home' ? <HomeScreen dash={dash} profile={profile} me={me} google={google} onMeChange={refreshMe} api={api} live={live} running={running} onFind={find} onOpenOpps={() => setScreen('opps')} onOpenContacts={() => setScreen('contacts')} onOpenMission={() => setScreen('mission')} repliesCount={fuCount} onOpenFollowups={() => setScreen('followups')} />
    : screen === 'followups' && live && me?.is_owner ? <Followups api={api} onCountChange={setFuCount} />
    : screen === 'contacts' ? <Contacts api={api} live={live} onDueChange={setDueCount} />
    : screen === 'mission' ? <Mission key={profile.user_id} profile={profile} api={api} live={live} onProfile={setProfile} />
    : screen === 'admin' && live && me?.is_owner ? <Admin api={api} />
    : screen === 'personas' && live && me?.is_owner ? <ModelClients />
    : screen === 'settings' ? <Settings google={google} api={api} live={live} notice={gNotice} onGoogle={setGoogle} me={me} />
    : <Opportunities dash={dash} profile={profile} api={api} scenario={live ? 'live' : 'demo'} live={live} google={google} running={running} runStage={dash?.run?.status === 'running' ? dash.run.stage : null} runError={runError}
        onFind={find} onSignIn={() => setScreen('login')} onChanged={changed} me={me} onMeChange={refreshMe} onOpenContacts={() => setScreen('contacts')} onOpenMission={() => setScreen('mission')} onOpenHome={() => setScreen('home')} />;

  if (session === undefined) return <ShellSkeleton />;

  // Password recovery link: choose a new password first, then continue into the app.
  if (recovery && session) return <div className="mx-auto min-h-dvh max-w-md p-4 pt-10"><ResetPassword onDone={() => { setRecovery(false); window.history.replaceState(null, '', window.location.pathname + window.location.search); }} /></div>;

  // Signed out: landing (its buttons open sign-in / sign-up). No fictional preview data any more.
  if (session === null) {
    // Local development only (next dev): /?demo=followups shows "Seguimientos" with invented data, to check the cards without Gmail.
    if (DEMO_DEV && new URLSearchParams(window.location.search).get('demo') === 'followups') return <div className="mx-auto min-h-dvh max-w-3xl p-4"><Followups api={mockApi} /></div>;
    const wrap = (c: React.ReactNode) => <div className="mx-auto min-h-dvh max-w-md p-4 pt-4">{c}</div>;
    if (screen === 'login') return wrap(<Login notice={authNotice} onDone={() => setScreen('home')} onCancel={() => setScreen('home')} onSignup={() => setScreen('signup')} onForgot={() => setScreen('forgot')} />);
    if (screen === 'signup') return wrap(<Signup notice={authNotice} onDone={() => setScreen('home')} onCancel={() => setScreen('home')} onLogin={() => setScreen('login')} />);
    if (screen === 'forgot') return wrap(<ForgotPassword onBack={() => setScreen('login')} />);
    return <Landing onStart={() => setScreen('login')} onSignup={() => setScreen('signup')} />;
  }

  // Signed in: the private beta gates everything else.
  if (session) {
    if (!me && !meErr) return <ShellSkeleton />;
    if (!me) return <div className="mx-auto min-h-dvh max-w-md p-4 pt-10" aria-live="polite"><div role="alert" className="rounded-2xl bg-errbg p-4 text-[14px] text-err">{meErr}<div className="mt-2"><Btn onClick={() => { setMeErr(null); refreshMe(); }}>{t('shell.retry')}</Btn></div></div></div>;
    if (me.plan === 'waitlist') return <InviteGate api={liveApi} email={me.email} onRedeemed={() => { refreshMe(); load(); }} />;
    if (!me.onboarded) return <Onboarding api={liveApi} me={me} profile={profile} onDone={async opts => { await Promise.all([refreshMe(), load()]); setScreen(opts?.startSearch ? 'opps' : 'home'); if (opts?.startSearch) find(); }} />;
  }

  return (
    <AvatarCtx.Provider value={avatarMap}>
    <div className="min-h-dvh lg:flex">
      <aside className="hidden w-52 shrink-0 flex-col overflow-y-auto bg-side p-4 text-onside lg:sticky lg:top-0 lg:flex lg:h-dvh">
        <div className="flex items-center gap-2"><Logo size={32} tile="mint" /><div><div className="font-bold text-white">RepMe</div><div className="text-[11px] leading-tight opacity-80">{t('shell.tagline')}</div></div></div>
        <ModeBadge className="mt-4" />
        <nav className="mt-4 space-y-1">
          {nav.map(([k, l, I]) => <button key={k} onClick={() => setScreen(k)} aria-current={screen === k} className={`flex min-h-11 w-full items-center gap-2 rounded-xl px-3 text-[14px] font-semibold ${screen === k ? 'bg-white/15 text-white' : 'hover:bg-white/10'}`}><I size={16} /> {l} {k === 'opps' && oppCount > 0 && <span aria-label={`${oppCount}`} className="ml-auto min-w-5 rounded-full bg-primary px-1.5 text-center text-[11px] font-bold leading-5 text-onprimary">{oppCount}</span>}{k === 'followups' && fuCount > 0 && <span aria-label={`${fuCount}`} className="ml-auto min-w-5 rounded-full bg-primary px-1.5 text-center text-[11px] font-bold leading-5 text-onprimary">{fuCount}</span>}{k === 'contacts' && dueCount > 0 && <span aria-label={`${dueCount}`} className="ml-auto min-w-5 rounded-full bg-warn px-1.5 text-center text-[11px] font-bold leading-5 text-surface">{dueCount}</span>}</button>)}
        </nav>
        <LangSwitch className="mt-auto self-start" />
        <ThemeSwitch variant="sidebar" />
        <div className="mt-3 rounded-xl bg-white/10 p-3">
          <div className="flex min-h-9 items-center gap-2">{prof && <><Avatar name={prof.display_name} url={youSrc(prof)} size={36} /><div className="min-w-0"><div className="truncate text-[13px] font-semibold text-white">{prof.display_name}</div><div className="text-[11px] opacity-80">{t('shell.mode.networking', { city: prof.city.split(',')[0] })}</div></div></>}</div>
          {live ? <button onClick={signOut} className="mt-2 flex min-h-9 items-center gap-1 text-[12px] font-semibold text-mint"><LogOut size={13} /> {t('shell.signOut')}</button>
            : <button onClick={() => setScreen('login')} className="mt-2 min-h-9 text-[12px] font-semibold text-mint">{t('shell.signIn')}</button>}
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        {!live && session !== undefined && <div className="bg-warnbg px-4 py-2 text-center text-[12px] font-semibold text-warn">{t('shell.preview')}</div>}
        <div className="sticky top-0 z-30 flex items-center gap-2 bg-side px-4 pb-3 pt-[max(12px,env(safe-area-inset-top))] text-white lg:hidden">
          <div className="flex min-w-0 items-center gap-2 font-bold"><Logo size={28} tile="mint" /> <span className="truncate">RepMe</span></div>
          <ModeBadge className="ml-2 shrink-0" />
          <LangSwitch className="ml-auto shrink-0" />
          {live && me?.is_owner && <button onClick={() => setScreen('personas')} aria-label={t('persona.nav')} aria-current={screen === 'personas'} className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${screen === 'personas' ? 'bg-white/15' : ''}`}><UserSearch size={20} aria-hidden /></button>}
          {live && me?.is_owner && <button onClick={() => setScreen('admin')} aria-label={t('admin.nav')} aria-current={screen === 'admin'} className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${screen === 'admin' ? 'bg-white/15' : ''}`}><ShieldCheck size={20} aria-hidden /></button>}
          <ThemeSwitch variant="icon" />
          {live ? <button onClick={signOut} aria-label={t('shell.signOut')} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-mint"><LogOut size={20} aria-hidden /></button> : <button onClick={() => setScreen('login')} className="min-h-9 shrink-0 text-[13px] font-semibold text-mint">{t('shell.signIn')}</button>}
        </div>
        <main className="mx-auto w-full max-w-[1180px] p-4 pb-[calc(5.5rem+env(safe-area-inset-bottom))] sm:px-6 sm:pt-6 lg:pb-10">{content}</main>
        <nav className="fixed inset-x-0 bottom-0 z-20 flex border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden" aria-label={t('shell.mainNav')}>
          {nav.filter(([k]) => k !== 'admin' && k !== 'personas').map(([k, l, I]) => <button key={k} onClick={() => { setScreen(k); window.scrollTo({ top: 0 }); }} aria-current={screen === k} className={`flex min-h-14 min-w-0 flex-1 basis-0 flex-col items-center justify-center gap-0.5 px-0.5 text-center text-[10.5px] leading-tight font-semibold ${screen === k ? 'text-primary' : 'text-ink2'}`}><span className="relative"><I size={22} />{k === 'opps' && oppCount > 0 && <span aria-label={`${oppCount}`} className="absolute -right-3 -top-1.5 min-w-4 rounded-full bg-primary px-1 text-center text-[10px] font-bold leading-4 text-onprimary">{oppCount}</span>}{k === 'followups' && fuCount > 0 && <span aria-label={`${fuCount}`} className="absolute -right-3 -top-1.5 min-w-4 rounded-full bg-primary px-1 text-center text-[10px] font-bold leading-4 text-onprimary">{fuCount}</span>}{k === 'contacts' && dueCount > 0 && <span aria-label={`${dueCount}`} className="absolute -right-3 -top-1.5 min-w-4 rounded-full bg-warn px-1 text-center text-[10px] font-bold leading-4 text-surface">{dueCount}</span>}</span><span className="block max-w-full truncate">{l}</span></button>)}
        </nav>
      </div>
    </div>
    </AvatarCtx.Provider>
  );
}
