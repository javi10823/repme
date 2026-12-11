'use client';
import { useState } from 'react';
import { useT } from '@/i18n';
import { sb } from '@/lib/supabase-browser';
import { Btn, Spinner } from './ui';
import { AuthCard, AuthTabs, ErrorLine, GoogleButton, INPUT } from './AuthParts';

const link = 'font-semibold text-primary underline underline-offset-2';

export function Signup({ onDone, onCancel, onLogin }: { onDone: () => void; onCancel: () => void; onLogin: () => void }) {
  const t = useT();
  const [email, setEmail] = useState(''); const [pw, setPw] = useState(''); const [pw2, setPw2] = useState(''); const [ok, setOk] = useState(false);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null); const [sent, setSent] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(null);
    if (pw.length < 8) return setErr(t('auth.signup.err.short'));
    if (pw !== pw2) return setErr(t('auth.signup.err.mismatch'));
    if (!ok) return setErr(t('auth.signup.err.terms'));
    setBusy(true);
    try {
      const { data, error } = await sb().auth.signUp({ email: email.trim(), password: pw, options: { emailRedirectTo: window.location.origin } });
      if (error) {
        const c = (error as { code?: string }).code ?? '';
        setErr(c === 'weak_password' || /weak|password should/i.test(error.message) ? t('auth.signup.err.weak')
          : error.status === 429 || /rate.?limit/i.test(c) || /rate limit|too many/i.test(error.message) ? t('auth.signup.err.rate')
          : t('auth.signup.err.generic'));
      } else if (data.session) onDone();
      else setSent(true); // email confirmation required (also the neutral answer when the address already exists)
    } catch { setErr(t('auth.signup.err.generic')); }
    setBusy(false);
  };
  if (sent) return (
    <AuthCard>
      <div aria-live="polite"><h1 className="text-[22px] font-bold">{t('auth.signup.check.title')}</h1><p className="mt-2 text-[14px] text-ink2">{t('auth.signup.check.body', { email: email.trim() })}</p></div>
      <Btn v="primary" onClick={onLogin} className="mt-4 w-full">{t('auth.signup.check.back')}</Btn>
    </AuthCard>
  );
  return (
    <AuthCard>
      <AuthTabs active="signup" onLogin={onLogin} onSignup={() => {}} />
      <h1 className="text-[22px] font-bold">{t('auth.signup.title')}</h1>
      <p className="mt-1 text-[13px] text-ink2">{t('auth.signup.subtitle')}</p>
      <div className="mt-4"><GoogleButton /></div>
      <form onSubmit={submit} className="mt-3 space-y-3">
        <label className="block text-[13px] font-semibold">{t('auth.signup.email')}<input type="email" required autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} className={INPUT} /></label>
        <label className="block text-[13px] font-semibold">{t('auth.signup.password')}<input type="password" required minLength={8} autoComplete="new-password" value={pw} onChange={e => setPw(e.target.value)} className={INPUT} /></label>
        <label className="block text-[13px] font-semibold">{t('auth.signup.confirm')}<input type="password" required minLength={8} autoComplete="new-password" value={pw2} onChange={e => setPw2(e.target.value)} className={INPUT} /></label>
        <div className="flex items-start gap-3">
          <input id="signup-terms" type="checkbox" required checked={ok} onChange={e => setOk(e.target.checked)} className="mt-1 h-5 w-5 shrink-0 accent-[#135A42]" />
          <label htmlFor="signup-terms" className="flex min-h-11 items-center text-[13px] leading-snug text-ink2">
            <span>{t('auth.signup.terms.pre')}<a href="/terms" target="_blank" rel="noopener noreferrer" className={link}>{t('auth.signup.terms.link')}</a>{t('auth.signup.terms.mid')}<a href="/privacy" target="_blank" rel="noopener noreferrer" className={link}>{t('auth.signup.privacy.link')}</a>{t('auth.signup.terms.post')}</span>
          </label>
        </div>
        <ErrorLine text={err} />
        <Btn v="primary" type="submit" disabled={busy} className="w-full">{busy ? <Spinner /> : null} {busy ? t('auth.signup.busy') : t('auth.signup.submit')}</Btn>
        <Btn v="ghost" onClick={onCancel} className="w-full">{t('auth.login.back')}</Btn>
      </form>
    </AuthCard>
  );
}
