'use client';
import { useState } from 'react';
import { useT } from '@/i18n';
import { sb } from '@/lib/supabase-browser';
import { Btn, Spinner } from './ui';

export function Login({ onDone, onCancel }: { onDone: () => void; onCancel: () => void }) {
  const t = useT();
  const [email, setEmail] = useState(''); const [pw, setPw] = useState(''); const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setErr(null);
    const { error } = await sb().auth.signInWithPassword({ email: email.trim(), password: pw });
    setBusy(false);
    if (error) setErr(t('auth.login.error')); else onDone();
  };
  return (
    <div className="mx-auto mt-10 w-full max-w-sm rounded-3xl bg-white p-6 shadow-soft">
      <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-xl bg-side text-lg font-bold text-mint">R</div>
      <h1 className="text-[22px] font-bold">{t('auth.login.title')}</h1>
      <p className="mt-1 text-[13px] text-ink2">{t('auth.login.subtitle')}</p>
      <form onSubmit={submit} className="mt-4 space-y-3">
        <label className="block text-[13px] font-semibold">{t('auth.login.email')}<input type="email" required autoComplete="username" value={email} onChange={e => setEmail(e.target.value)} className="mt-1 min-h-11 w-full rounded-xl border border-input px-3 text-[15px] font-normal" /></label>
        <label className="block text-[13px] font-semibold">{t('auth.login.password')}<input type="password" required autoComplete="current-password" value={pw} onChange={e => setPw(e.target.value)} className="mt-1 min-h-11 w-full rounded-xl border border-input px-3 text-[15px] font-normal" /></label>
        {err && <p role="alert" className="rounded-xl bg-errbg p-2 text-[13px] text-err">{err}</p>}
        <Btn v="primary" type="submit" disabled={busy} className="w-full">{busy ? <Spinner /> : null} {t('auth.login.submit')}</Btn>
        <Btn v="ghost" onClick={onCancel} className="w-full">{t('auth.login.back')}</Btn>
      </form>
    </div>
  );
}
