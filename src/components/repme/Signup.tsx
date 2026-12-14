'use client';
import { useState } from 'react';
import { useT } from '@/i18n';
import { errText } from '@/i18n/errors';
import { Btn, Spinner } from './ui';
import { AuthCard, AuthTabs, ErrorLine, GoogleButton, INPUT } from './AuthParts';

const link = 'font-semibold text-primary underline underline-offset-2';

export function Signup({ onDone, onCancel, onLogin, notice }: { onDone: () => void; onCancel: () => void; onLogin: () => void; notice?: string | null }) {
  const t = useT();
  const [code, setCode] = useState(''); const [email, setEmail] = useState(''); const [ok, setOk] = useState(false);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(notice ?? null); const [sent, setSent] = useState(false);
  /** Sign-up is closed: the only way in is a valid invitation code. The server consumes it and creates the account (see /api/invite/claim). */
  const claim = async (method: 'google' | 'password'): Promise<boolean> => {
    setErr(null);
    if (!code.trim() || !email.trim()) { setErr(t('auth.claim.err.missing')); return false; }
    if (!ok) { setErr(t('auth.signup.err.terms')); return false; }
    try {
      const r = await fetch('/api/invite/claim', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code, email, method }) });
      if (r.ok) return true;
      const j = await r.json().catch(() => ({})) as { code?: string; message?: string };
      setErr(r.status === 429 ? t('auth.signup.err.rate') : errText(t, j.code, j.message ?? ''));
    } catch { setErr(t('auth.signup.err.generic')); }
    return false;
  };
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true);
    if (await claim('password')) setSent(true);
    setBusy(false);
  };
  if (sent) return (
    <AuthCard>
      <div aria-live="polite"><h1 className="text-[22px] font-bold">{t('auth.signup.check.title')}</h1><p className="mt-2 text-[14px] text-ink2">{t('auth.claim.check.body', { email: email.trim() })}</p></div>
      <Btn v="primary" onClick={onLogin} className="mt-4 w-full">{t('auth.signup.check.back')}</Btn>
    </AuthCard>
  );
  return (
    <AuthCard>
      <AuthTabs active="signup" onLogin={onLogin} onSignup={() => {}} />
      <h1 className="text-[22px] font-bold">{t('auth.signup.title')}</h1>
      <p className="mt-1 text-[13px] text-ink2">{t('auth.signup.subtitle')}</p>
      <form onSubmit={submit} className="mt-4 space-y-3">
        <label className="block text-[13px] font-semibold">{t('auth.claim.code')}<input type="text" required autoComplete="off" autoCapitalize="characters" spellCheck={false} placeholder="RM-XXXX-XXXX" value={code} onChange={e => setCode(e.target.value)} className={INPUT} /></label>
        <label className="block text-[13px] font-semibold">{t('auth.signup.email')}<input type="email" required autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} className={INPUT} /></label>
        <div className="flex items-start gap-3">
          <input id="signup-terms" type="checkbox" required checked={ok} onChange={e => setOk(e.target.checked)} className="mt-1 h-5 w-5 shrink-0 accent-primary" />
          <label htmlFor="signup-terms" className="flex min-h-11 items-center text-[13px] leading-snug text-ink2">
            <span>{t('auth.signup.terms.pre')}<a href="/terms" target="_blank" rel="noopener noreferrer" className={link}>{t('auth.signup.terms.link')}</a>{t('auth.signup.terms.mid')}<a href="/privacy" target="_blank" rel="noopener noreferrer" className={link}>{t('auth.signup.privacy.link')}</a>{t('auth.signup.terms.post')}</span>
          </label>
        </div>
        <ErrorLine text={err} />
        <GoogleButton before={() => claim('google')} loginHint={email.trim()} label={t('auth.claim.google')} />
        <Btn v="primary" type="submit" disabled={busy} className="w-full">{busy ? <Spinner /> : null} {busy ? t('auth.signup.busy') : t('auth.claim.email')}</Btn>
        <Btn v="ghost" onClick={onCancel} className="w-full">{t('auth.login.back')}</Btn>
      </form>
    </AuthCard>
  );
}
