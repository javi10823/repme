'use client';
import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Copy, Download, Mail, ShieldCheck, TriangleAlert } from 'lucide-react';
import { useI18n } from '@/i18n';
import { sb } from '@/lib/supabase-browser';
import { errText } from '@/i18n/errors';
import type { GoogleStatus, InviteView, MeView } from '@/types/ui';
import type { RepmeApi } from '@/services/repme-api';
import { Btn, Card, Chip, Spinner } from './ui';
import { QuotaCard } from './QuotaCard';

const inp = 'mt-1 min-h-11 w-full rounded-xl border border-input bg-surface px-3 text-[15px] font-normal text-ink';

export function Settings({ google, api, live, notice, onGoogle, me }: {
  google: GoogleStatus | null; api: RepmeApi; live: boolean; notice: 'ok' | 'error' | null; onGoogle: (g: GoogleStatus) => void; me?: MeView | null;
}) {
  const { t, locale } = useI18n();
  const [busy, setBusy] = useState<'connect' | 'disconnect' | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const connect = async () => {
    setBusy('connect'); setMsg(null);
    const r = await api.connectGoogle();
    if (!r.ok) { setBusy(null); setMsg({ ok: false, text: errText(t, r.code, r.message) }); return; }
    window.location.assign(r.data.authUrl);
  };
  const disconnect = async () => {
    setBusy('disconnect'); setMsg(null);
    const r = await api.disconnectGoogle();
    if (!r.ok) { setBusy(null); setMsg({ ok: false, text: errText(t, r.code, r.message) }); return; }
    const g = await api.getGoogle();
    setBusy(null); setConfirm(false);
    if (g.ok) onGoogle(g.data);
    setMsg({ ok: true, text: t('settings.gmail.disconnected') });
  };

  const reconnect = !!google?.connected && google.needs_reconnect;
  const ready = !!google?.connected && !google.needs_reconnect;

  return (
    <div>
      <h1 className="text-[22px] font-bold sm:text-[28px]">{t('settings.title')}</h1>
      <div role="status" aria-live="polite">
        {notice && !msg && <p className={`mt-3 rounded-xl p-3 text-[14px] ${notice === 'ok' ? 'bg-tint text-primary' : 'bg-errbg text-err'}`}>{t(notice === 'ok' ? 'settings.notice.ok' : 'settings.notice.error')}</p>}
        {msg && <p className={`mt-3 rounded-xl p-3 text-[14px] ${msg.ok ? 'bg-tint text-primary' : 'bg-errbg text-err'}`}>{msg.text}</p>}
      </div>

      <Card className="mt-4 max-w-2xl">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-[18px] font-bold"><Mail size={18} aria-hidden /> {t('settings.gmail.title')}</h2>
          {ready && <Chip tone="green"><CheckCircle2 size={13} aria-hidden /> {t('settings.gmail.connected')}</Chip>}
          {reconnect && <Chip tone="amber"><TriangleAlert size={13} aria-hidden /> {t('settings.gmail.reconnect')}</Chip>}
        </div>
        <p className="mt-1 text-[14px] text-ink2">{t('settings.gmail.intro')}</p>

        <div className="mt-4 text-[14px]">
          {!live ? <p className="rounded-xl bg-neutral p-3 text-ink2">{t('settings.gmail.demo')}</p>
            : !google ? <p className="text-ink2">{t('settings.gmail.loading')}</p>
            : !google.configured ? <p className="rounded-xl bg-neutral p-3 text-ink2">{t('settings.gmail.notConfigured')}</p>
            : !google.allowed ? <p className="rounded-xl bg-neutral p-3 text-ink2">{t('settings.gmail.notAllowed')}</p>
            : !google.connected ? (
              <div>
                <p className="text-ink2">{t('settings.gmail.notConnected')}</p>
                <Btn v="primary" className="mt-3" onClick={connect} disabled={!!busy}>{busy === 'connect' ? <><Spinner /> {t('settings.gmail.connecting')}</> : <><Mail size={16} /> {t('settings.gmail.connect')}</>}</Btn>
              </div>
            ) : (
              <div>
                <p className="font-semibold break-all">{t('settings.gmail.connectedAs', { email: google.email ?? '' })}</p>
                {reconnect && <p role="alert" className="mt-2 rounded-xl bg-warnbg p-3 text-warn">{t('settings.gmail.needsReconnect')}</p>}
                <p className="mt-2 flex items-start gap-2 text-ink2"><ShieldCheck size={16} className="mt-0.5 shrink-0" aria-hidden /> {t('settings.gmail.scope')}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {reconnect && <Btn v="primary" onClick={connect} disabled={!!busy}>{busy === 'connect' ? <><Spinner /> {t('settings.gmail.connecting')}</> : t('settings.gmail.reconnect')}</Btn>}
                  {!confirm && <Btn onClick={() => setConfirm(true)} disabled={!!busy}>{t('settings.gmail.disconnect')}</Btn>}
                </div>
                {confirm && (
                  <div role="alertdialog" aria-label={t('settings.gmail.disconnect')} className="mt-3 rounded-xl border border-line p-3">
                    <p>{t('settings.gmail.confirmDisconnect', { email: google.email ?? '' })}</p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <Btn onClick={disconnect} disabled={!!busy}>{busy === 'disconnect' ? <><Spinner /> {t('settings.gmail.disconnecting')}</> : t('settings.gmail.confirmYes')}</Btn>
                      <Btn v="ghost" onClick={() => setConfirm(false)} disabled={!!busy}>{t('settings.gmail.confirmNo')}</Btn>
                    </div>
                  </div>
                )}
              </div>
            )}
        </div>
        <p className="mt-4 border-t border-line pt-3 text-[12px] text-ink2">{t('settings.gmail.note')}</p>
      </Card>

      {live && me && (
        <>
          {me.is_owner || !me.quota ? (
            me.is_owner && <Card className="mt-4 max-w-2xl"><h2 className="text-[18px] font-bold">{t('account.plan.title')}</h2><p className="mt-1 text-[14px] text-ink2">{t('account.plan.owner')}</p></Card>
          ) : (
            <Card className="mt-4 max-w-2xl"><h2 className="text-[18px] font-bold">{t('account.plan.title')}</h2><div className="mt-3"><QuotaCard me={me} /></div></Card>
          )}
          <AccountCard api={api} me={me} />
          {me.is_owner && <InvitesCard api={api} locale={locale} />}
        </>
      )}
    </div>
  );
}

function AccountCard({ api, me }: { api: RepmeApi; me: MeView }) {
  const { t } = useI18n();
  const [busy, setBusy] = useState<'export' | 'delete' | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [typed, setTyped] = useState('');
  const match = !!me.email && typed.trim().toLowerCase() === me.email.toLowerCase();

  const exportData = async () => {
    setBusy('export'); setMsg(null);
    const r = await api.exportAccount();
    setBusy(null);
    if (!r.ok) return setMsg({ ok: false, text: errText(t, r.code, r.message) });
    const url = URL.createObjectURL(r.data);
    const a = document.createElement('a');
    a.href = url; a.download = 'repme-data.json'; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setMsg({ ok: true, text: t('account.export.done') });
  };
  const del = async () => {
    if (!match || !me.email) return;
    setBusy('delete'); setMsg(null);
    const r = await api.deleteAccount(typed.trim());
    if (!r.ok) { setBusy(null); return setMsg({ ok: false, text: errText(t, r.code, r.message) }); }
    try { await sb().auth.signOut(); } catch { /* the account is already gone */ }
    setBusy(null); setTyped(''); setMsg({ ok: true, text: t('account.delete.done') });
  };

  return (
    <Card className="mt-4 max-w-2xl">
      <h2 className="text-[18px] font-bold">{t('account.title')}</h2>
      {me.email && <p className="mt-1 break-all text-[14px] text-ink2">{t('account.email', { email: me.email })}</p>}
      <div role="status" aria-live="polite">{msg && <p className={`mt-3 rounded-xl p-3 text-[14px] ${msg.ok ? 'bg-tint text-primary' : 'bg-errbg text-err'}`}>{msg.text}</p>}</div>
      <p className="mt-3 text-[14px] text-ink2">{t('account.export.desc')}</p>
      <Btn className="mt-2" onClick={exportData} disabled={busy !== null}>{busy === 'export' ? <><Spinner /> {t('account.export.busy')}</> : <><Download size={15} aria-hidden /> {t('account.export.button')}</>}</Btn>
      {!me.is_owner && me.email && (
        <div className="mt-5 border-t border-line pt-4">
          <h3 className="text-[16px] font-bold">{t('account.delete.title')}</h3>
          <p className="mt-1 rounded-xl bg-warnbg p-3 text-[13px] text-warn">{t('account.delete.warn')}</p>
          <label className="mt-3 block text-[13px] font-semibold">{t('account.delete.label', { email: me.email })}
            <input type="email" autoComplete="off" value={typed} onChange={e => setTyped(e.target.value)} className={inp} />
          </label>
          <Btn className="mt-3 !border-err !text-err" onClick={del} disabled={!match || busy !== null}>{busy === 'delete' ? <><Spinner /> {t('account.delete.busy')}</> : t('account.delete.button')}</Btn>
        </div>
      )}
    </Card>
  );
}

function InvitesCard({ api, locale }: { api: RepmeApi; locale: string }) {
  const { t } = useI18n();
  const [list, setList] = useState<InviteView[] | null>(null);
  const [note, setNote] = useState('');
  const [max, setMax] = useState('1');
  const [days, setDays] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [code, setCode] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    const r = await api.listInvites();
    if (r.ok) setList(r.data.invites); else { setList([]); setMsg({ ok: false, text: errText(t, r.code, r.message) }); }
  }, [api, t]);
  useEffect(() => { void load(); }, [load]);

  const maxN = Math.max(1, Math.min(100, parseInt(max, 10) || 1));
  const create = async () => {
    setBusy(true); setMsg(null); setCode(null); setCopied(false);
    const d = parseInt(days, 10);
    const r = await api.createInvite({ ...(note.trim() ? { note: note.trim() } : {}), max_uses: maxN, ...(d > 0 ? { expires_days: d } : {}) });
    setBusy(false);
    if (!r.ok) return setMsg({ ok: false, text: errText(t, r.code, r.message) });
    setCode(r.data.code); setNote(''); setMax('1'); setDays(''); setMsg({ ok: true, text: t('account.invites.created') });
    void load();
  };
  const copy = async () => {
    if (!code) return;
    try { await navigator.clipboard.writeText(code); setCopied(true); } catch { setMsg({ ok: false, text: t('account.invites.copyFail') }); }
  };

  return (
    <Card className="mt-4 max-w-2xl">
      <h2 className="text-[18px] font-bold">{t('account.invites.title')}</h2>
      <p className="mt-1 text-[14px] text-ink2">{t('account.invites.intro')}</p>
      <div role="status" aria-live="polite">{msg && <p className={`mt-3 rounded-xl p-3 text-[14px] ${msg.ok ? 'bg-tint text-primary' : 'bg-errbg text-err'}`}>{msg.text}</p>}</div>
      <div className="mt-3 grid gap-3 sm:grid-cols-3">
        <label className="block text-[13px] font-semibold sm:col-span-3">{t('account.invites.note.label')}<input className={inp} maxLength={120} value={note} onChange={e => setNote(e.target.value)} /><span className="mt-0.5 block text-[12px] font-normal text-ink2">{t('account.invites.note.hint')}</span></label>
        <label className="block text-[13px] font-semibold">{t('account.invites.max.label')}<input className={inp} inputMode="numeric" value={max} onChange={e => setMax(e.target.value.replace(/\D/g, '').slice(0, 3))} /></label>
        <label className="block text-[13px] font-semibold">{t('account.invites.days.label')}<input className={inp} inputMode="numeric" value={days} onChange={e => setDays(e.target.value.replace(/\D/g, '').slice(0, 3))} /></label>
      </div>
      <Btn v="primary" className="mt-3" onClick={create} disabled={busy}>{busy ? <><Spinner /> {t('account.invites.creating')}</> : t('account.invites.create')}</Btn>
      {code && (
        <div className="mt-3 rounded-2xl border border-tintline bg-tint p-3">
          <p className="text-[13px] font-semibold">{t('account.invites.new')}</p>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <code className="break-all rounded-lg bg-surface2 px-3 py-2 text-[16px] font-bold tracking-wider">{code}</code>
            <Btn onClick={copy}><Copy size={15} aria-hidden /> {copied ? t('account.invites.copied') : t('account.invites.copy')}</Btn>
          </div>
          <p className="mt-2 text-[12px] text-ink2">{t('account.invites.redeemHint')}</p>
        </div>
      )}
      <div className="mt-4 border-t border-line pt-3">
        {list === null ? <p className="text-[14px] text-ink2">{t('account.invites.loading')}</p>
          : list.length === 0 ? <p className="text-[14px] text-ink2">{t('account.invites.empty')}</p>
          : <ul className="space-y-2">{list.map(i => (
            <li key={i.code} className="rounded-xl border border-line p-3 text-[13px]">
              <code className="break-all text-[14px] font-bold">{i.code}</code>
              {i.note && <p className="mt-0.5 break-words text-ink2">{i.note}</p>}
              <p className="mt-0.5 text-ink2">{t('account.invites.uses', { used: i.uses, max: i.max_uses })} · {i.expires_at ? t('account.invites.expires', { date: new Date(i.expires_at).toLocaleDateString(locale === 'es' ? 'es' : 'en-US', { dateStyle: 'medium' }) }) : t('account.invites.noExpiry')}</p>
            </li>))}</ul>}
      </div>
    </Card>
  );
}
