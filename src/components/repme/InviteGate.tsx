'use client';
import { useState } from 'react';
import { LogOut } from 'lucide-react';
import { useT } from '@/i18n';
import { errText } from '@/i18n/errors';
import { sb } from '@/lib/supabase-browser';
import type { RepmeApi } from '@/services/repme-api';
import { Btn, Spinner } from './ui';
import { AuthCard, ErrorLine, INPUT } from './AuthParts';

/** Waitlist screen: the beta is invite-only, so nothing else of the app is shown until a code is redeemed. */
export function InviteGate({ api, email, onRedeemed }: { api: RepmeApi; email?: string | null; onRedeemed: () => void }) {
  const t = useT();
  const [code, setCode] = useState(''); const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(null);
    const c = code.trim();
    if (!c) return setErr(t('gate.empty'));
    setBusy(true);
    const r = await api.redeemInvite(c);
    setBusy(false);
    if (r.ok) onRedeemed(); else setErr(errText(t, r.code, r.message));
  };
  return (
    <div className="mx-auto min-h-dvh max-w-md p-4 pt-8">
      <AuthCard>
        <h1 className="text-[22px] font-bold">{t('gate.title')}</h1>
        <p className="mt-2 text-[14px] leading-relaxed text-ink2">{t('gate.lead')}</p>
        {email && <p className="mt-2 text-[12px] text-ink3">{t('gate.signedAs', { email })}</p>}
        <form onSubmit={submit} className="mt-4 space-y-3">
          <label className="block text-[13px] font-semibold">{t('gate.code')}
            <input value={code} onChange={e => setCode(e.target.value.toUpperCase())} autoCapitalize="characters" autoComplete="off" spellCheck={false} aria-describedby="gate-hint" className={`${INPUT} font-mono tracking-wider uppercase`} />
          </label>
          <p id="gate-hint" className="-mt-1 text-[12px] text-ink3">{t('gate.codeHint')}</p>
          <ErrorLine text={err} />
          <Btn v="primary" type="submit" disabled={busy} className="w-full">{busy ? <Spinner /> : null} {busy ? t('gate.redeeming') : t('gate.redeem')}</Btn>
        </form>
        <p className="mt-4 text-[12px] leading-relaxed text-ink2">{t('gate.noCode')}</p>
        <Btn v="ghost" onClick={() => { void sb().auth.signOut(); }} className="mt-2 w-full"><LogOut size={14} /> {t('gate.signOut')}</Btn>
      </AuthCard>
    </div>
  );
}
