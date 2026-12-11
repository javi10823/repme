'use client';
import { useState } from 'react';
import { useT } from '@/i18n';
import { sb } from '@/lib/supabase-browser';
import { Btn, Spinner } from './ui';
import { AuthCard, ErrorLine, INPUT } from './AuthParts';

/** Shown after the recovery link (Supabase PASSWORD_RECOVERY): choose a new password, then enter the app. */
export function ResetPassword({ onDone }: { onDone: () => void }) {
  const t = useT();
  const [pw, setPw] = useState(''); const [pw2, setPw2] = useState(''); const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(null);
    if (pw.length < 8) return setErr(t('auth.reset.err.short'));
    if (pw !== pw2) return setErr(t('auth.reset.err.mismatch'));
    setBusy(true);
    try {
      const { error } = await sb().auth.updateUser({ password: pw });
      if (error) setErr(/weak|password should/i.test(error.message) || (error as { code?: string }).code === 'weak_password' ? t('auth.reset.err.weak') : t('auth.reset.err.generic'));
      else onDone();
    } catch { setErr(t('auth.reset.err.generic')); }
    setBusy(false);
  };
  return (
    <AuthCard>
      <h1 className="text-[22px] font-bold">{t('auth.reset.title')}</h1>
      <p className="mt-1 text-[13px] text-ink2">{t('auth.reset.subtitle')}</p>
      <form onSubmit={submit} className="mt-4 space-y-3">
        <label className="block text-[13px] font-semibold">{t('auth.reset.password')}<input type="password" required minLength={8} autoComplete="new-password" value={pw} onChange={e => setPw(e.target.value)} className={INPUT} /></label>
        <label className="block text-[13px] font-semibold">{t('auth.reset.confirm')}<input type="password" required minLength={8} autoComplete="new-password" value={pw2} onChange={e => setPw2(e.target.value)} className={INPUT} /></label>
        <ErrorLine text={err} />
        <Btn v="primary" type="submit" disabled={busy} className="w-full">{busy ? <Spinner /> : null} {busy ? t('auth.reset.busy') : t('auth.reset.submit')}</Btn>
      </form>
    </AuthCard>
  );
}
