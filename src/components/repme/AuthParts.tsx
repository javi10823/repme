'use client';
import { Logo } from './Logo';
import { useState } from 'react';
import type { ReactNode } from 'react';
import { useT } from '@/i18n';
import { sb } from '@/lib/supabase-browser';
import { LangSwitch } from './LangSwitch';
import { Spinner } from './ui';

export const INPUT = 'mt-1 min-h-11 w-full rounded-xl border border-input bg-surface px-3 text-[15px] font-normal text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary';

export function AuthCard({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto mt-6 w-full max-w-sm rounded-3xl bg-surface p-6 shadow-soft sm:mt-10">
      <div className="mb-4 flex items-center justify-between">
        <Logo size={40} />
        <LangSwitch className="!border-line !text-ink2 [&_button]:!text-ink2 [&_button[aria-pressed=true]]:!bg-tint [&_button[aria-pressed=true]]:!text-primary" />
      </div>
      {children}
    </div>
  );
}

/** Switch between "sign in" and "create account". */
export function AuthTabs({ active, onLogin, onSignup }: { active: 'login' | 'signup'; onLogin: () => void; onSignup: () => void }) {
  const t = useT();
  const cls = (on: boolean) => `min-h-11 flex-1 rounded-lg text-[14px] font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary ${on ? 'bg-surface text-primary shadow-soft' : 'text-ink2 hover:text-ink'}`;
  return (
    <div role="group" aria-label={t('auth.tabs.aria')} className="mb-4 flex gap-1 rounded-xl bg-neutral p-1">
      <button type="button" aria-pressed={active === 'login'} onClick={onLogin} className={cls(active === 'login')}>{t('auth.tabs.login')}</button>
      <button type="button" aria-pressed={active === 'signup'} onClick={onSignup} className={cls(active === 'signup')}>{t('auth.tabs.signup')}</button>
    </div>
  );
}

export function ErrorLine({ text }: { text: string | null }) {
  return <div aria-live="polite">{text && <p role="alert" className="rounded-xl bg-errbg p-2 text-[13px] text-err">{text}</p>}</div>;
}

const G = (
  <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
    <path fill="#4285F4" d="M45.1 24.5c0-1.6-.1-3.1-.4-4.5H24v8.5h11.8c-.5 2.7-2.1 5-4.4 6.5v5.4h7.1c4.2-3.8 6.6-9.5 6.6-15.9z" />
    <path fill="#34A853" d="M24 46c5.9 0 10.9-2 14.5-5.3l-7.1-5.4c-2 1.3-4.5 2.1-7.4 2.1-5.7 0-10.5-3.8-12.2-9H4.5v5.6C8.1 41.1 15.5 46 24 46z" />
    <path fill="#FBBC05" d="M11.8 28.4c-.4-1.3-.7-2.7-.7-4.4s.3-3 .7-4.4v-5.6H4.5C3 17 2 20.4 2 24s1 7 2.5 10l7.3-5.6z" />
    <path fill="#EA4335" d="M24 10.6c3.2 0 6.1 1.1 8.4 3.3l6.3-6.3C34.9 4.1 29.9 2 24 2 15.5 2 8.1 6.9 4.5 14l7.3 5.6c1.7-5.2 6.5-9 12.2-9z" />
  </svg>
);

/** "Continue with Google" (Supabase OAuth). If the provider is not configured, shows a clear translated message. */
export function GoogleButton({ before, loginHint, label }: { before?: () => Promise<boolean>; loginHint?: string; label?: string } = {}) {
  const t = useT();
  const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null);
  const go = async () => {
    setBusy(true); setErr(null);
    try {
      if (before && !(await before())) { setBusy(false); return; } // e.g. sign-up: the invitation code is claimed before going to Google
      // Supabase redirects the browser to a raw JSON error when the provider is off, so ask first.
      const st = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/settings`, { headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY! } })
        .then(r => (r.ok ? r.json() : null)).catch(() => null);
      if (st?.external && st.external.google === false) { setErr(t('auth.google.unavailable')); setBusy(false); return; }
      const { error } = await sb().auth.signInWithOAuth({ provider: 'google', options: { redirectTo: window.location.origin, ...(loginHint ? { queryParams: { login_hint: loginHint } } : {}) } });
      if (error) { setErr(/provider|not enabled|unsupported/i.test(error.message) ? t('auth.google.unavailable') : t('auth.google.error')); setBusy(false); }
    } catch { setErr(t('auth.google.error')); setBusy(false); }
  };
  return (
    <div className="space-y-2">
      <button type="button" onClick={go} disabled={busy} className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-input bg-surface px-4 text-[14px] font-semibold text-ink hover:bg-neutral focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-50">
        {busy ? <Spinner /> : G} {label ?? t('auth.google.button')}
      </button>
      <ErrorLine text={err} />
      <div className="flex items-center gap-3 text-[12px] text-ink3" aria-hidden="true"><span className="h-px flex-1 bg-line" />{t('auth.or')}<span className="h-px flex-1 bg-line" /></div>
    </div>
  );
}
