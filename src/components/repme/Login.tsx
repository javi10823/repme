'use client';
import { useState } from 'react';
import { useT } from '@/i18n';
import { sb } from '@/lib/supabase-browser';
import { Btn, Spinner } from './ui';
import { AuthCard, AuthTabs, ErrorLine, GoogleButton, INPUT } from './AuthParts';

export function Login({ onDone, onCancel, onSignup, onForgot, notice }: { onDone: () => void; onCancel: () => void; onSignup?: () => void; onForgot?: () => void; notice?: string | null }) {
  const t = useT();
  const [email, setEmail] = useState(''); const [pw, setPw] = useState(''); const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(notice ?? null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setErr(null);
    const { error } = await sb().auth.signInWithPassword({ email: email.trim(), password: pw });
    setBusy(false);
    if (error) setErr(t('auth.login.error')); else onDone();
  };
  return (
    <AuthCard>
      {onSignup && <AuthTabs active="login" onLogin={() => {}} onSignup={onSignup} />}
      <h1 className="text-[22px] font-bold">{t('auth.login.title')}</h1>
      <p className="mt-1 text-[13px] text-ink2">{t('auth.login.subtitle')}</p>
      <div className="mt-4"><GoogleButton /></div>
      <form onSubmit={submit} className="mt-3 space-y-3">
        <label className="block text-[13px] font-semibold">{t('auth.login.email')}<input type="email" required autoComplete="username" value={email} onChange={e => setEmail(e.target.value)} className={INPUT} /></label>
        <label className="block text-[13px] font-semibold">{t('auth.login.password')}<input type="password" required autoComplete="current-password" value={pw} onChange={e => setPw(e.target.value)} className={INPUT} /></label>
        <ErrorLine text={err} />
        <Btn v="primary" type="submit" disabled={busy} className="w-full">{busy ? <Spinner /> : null} {busy ? t('auth.login.busy') : t('auth.login.submit')}</Btn>
        {onForgot && <button type="button" onClick={onForgot} className="min-h-11 w-full text-[13px] font-semibold text-primary underline-offset-4 hover:underline">{t('auth.login.forgot')}</button>}
        <Btn v="ghost" onClick={onCancel} className="w-full">{t('auth.login.back')}</Btn>
      </form>
    </AuthCard>
  );
}
