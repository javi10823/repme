'use client';
import { useState } from 'react';
import { useT } from '@/i18n';
import { sb } from '@/lib/supabase-browser';
import { Btn, Spinner } from './ui';
import { AuthCard, ErrorLine, INPUT } from './AuthParts';

export function ForgotPassword({ onBack }: { onBack: () => void }) {
  const t = useT();
  const [email, setEmail] = useState(''); const [busy, setBusy] = useState(false); const [msg, setMsg] = useState<string | null>(null); const [err, setErr] = useState<string | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setErr(null); setMsg(null);
    try {
      const { error } = await sb().auth.resetPasswordForEmail(email.trim(), { redirectTo: window.location.origin });
      // Always neutral: never reveal whether the account exists. Only a rate limit is surfaced.
      if (error && (error.status === 429 || /rate limit|too many/i.test(error.message))) setErr(t('auth.forgot.rate')); else setMsg(t('auth.forgot.sent'));
    } catch { setMsg(t('auth.forgot.sent')); }
    setBusy(false);
  };
  return (
    <AuthCard>
      <h1 className="text-[22px] font-bold">{t('auth.forgot.title')}</h1>
      <p className="mt-1 text-[13px] text-ink2">{t('auth.forgot.subtitle')}</p>
      <form onSubmit={submit} className="mt-4 space-y-3">
        <label className="block text-[13px] font-semibold">{t('auth.forgot.email')}<input type="email" required autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} className={INPUT} /></label>
        <ErrorLine text={err} />
        <div aria-live="polite">{msg && <p className="rounded-xl bg-tint p-2 text-[13px] text-primary">{msg}</p>}</div>
        <Btn v="primary" type="submit" disabled={busy} className="w-full">{busy ? <Spinner /> : null} {busy ? t('auth.forgot.busy') : t('auth.forgot.submit')}</Btn>
        <Btn v="ghost" onClick={onBack} className="w-full">{t('auth.forgot.back')}</Btn>
      </form>
    </AuthCard>
  );
}
