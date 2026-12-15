'use client';
import { useEffect, useState } from 'react';
import { CalendarClock, CheckCircle2, Download, Mail, ShieldCheck, TriangleAlert } from 'lucide-react';
import { useI18n } from '@/i18n';
import { sb } from '@/lib/supabase-browser';
import { errText } from '@/i18n/errors';
import type { GoogleStatus, MeView } from '@/types/ui';
import type { RepmeApi } from '@/services/repme-api';
import { Btn, Card, Chip, Spinner } from './ui';
import { QuotaCard } from './QuotaCard';
import { SourcesCard } from './SourcesCard';

const inp = 'mt-1 min-h-11 w-full rounded-xl border border-input bg-surface px-3 text-[15px] font-normal text-ink';

export function Settings({ google, api, live, notice, onGoogle, me }: {
  google: GoogleStatus | null; api: RepmeApi; live: boolean; notice: 'ok' | 'error' | null; onGoogle: (g: GoogleStatus) => void; me?: MeView | null;
}) {
  const { t } = useI18n();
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

  const [onlineOnly, setOnlineOnly] = useState<boolean | null>(null);
  const [pol, setPol] = useState<{ busy: boolean; text: string | null; err: string | null }>({ busy: false, text: null, err: null });
  useEffect(() => { if (!live) return; let on = true; api.getSchedulingPolicy().then(r => { if (on && r.ok) setOnlineOnly(r.data.online_only); }); return () => { on = false; }; }, [api, live]);
  const togglePolicy = async () => {
    if (onlineOnly === null) return;
    const next = !onlineOnly; setPol({ busy: true, text: null, err: null });
    const r = await api.setSchedulingPolicy(next);
    if (!r.ok) { setPol({ busy: false, text: null, err: errText(t, r.code, r.message) }); return; }
    setOnlineOnly(r.data.online_only);
    setPol({ busy: false, err: null, text: !next ? t('settings.booking.off') : r.data.cleaned ? t('settings.booking.cleaned', { n: r.data.cleaned, a: r.data.back_to_review }) : t('settings.booking.none') });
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

      {live && onlineOnly !== null && (
        <Card className="mt-4 max-w-2xl">
          <h2 className="flex items-center gap-2 text-[18px] font-bold"><CalendarClock size={18} aria-hidden /> {t('settings.booking.title')}</h2>
          <div className="mt-2 flex items-start justify-between gap-4">
            <div><p className="text-[15px] font-semibold">{t('settings.booking.label')}</p><p className="mt-1 text-[14px] text-ink2">{t('settings.booking.hint')}</p><p className="mt-1 text-[12px] text-ink3">{t('settings.booking.sent')}</p></div>
            <button type="button" role="switch" aria-checked={onlineOnly} aria-label={t('settings.booking.label')} onClick={togglePolicy} disabled={pol.busy} className={`relative mt-1 inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors ${onlineOnly ? 'bg-primary' : 'bg-line'} disabled:opacity-60`}>
              <span className={`inline-block h-5 w-5 rounded-full bg-white transition-transform ${onlineOnly ? 'translate-x-6' : 'translate-x-1'}`} />
            </button>
          </div>
          <div role="status" aria-live="polite">{pol.text && <p className="mt-3 rounded-xl bg-tint p-3 text-[14px] text-primary">{pol.text}</p>}{pol.err && <p role="alert" className="mt-3 rounded-xl bg-errbg p-3 text-[14px] text-err">{pol.err}</p>}</div>
        </Card>
      )}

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
                {!reconnect && google.can_read === false && <p role="alert" className="mt-2 rounded-xl bg-warnbg p-3 text-warn">{t('settings.gmail.noRead')}</p>}
                <p className="mt-2 flex items-start gap-2 text-ink2"><ShieldCheck size={16} className="mt-0.5 shrink-0" aria-hidden /> {t('settings.gmail.scope')}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {!reconnect && google.can_read === false && <Btn v="primary" onClick={connect} disabled={!!busy}>{busy === 'connect' ? <><Spinner /> {t('settings.gmail.connecting')}</> : t('settings.gmail.reconnectRead')}</Btn>}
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

      {live && me && <SourcesCard />}

      {live && me && (
        <>
          {me.is_owner || !me.quota ? (
            me.is_owner && <Card className="mt-4 max-w-2xl"><h2 className="text-[18px] font-bold">{t('account.plan.title')}</h2><p className="mt-1 text-[14px] text-ink2">{t('account.plan.owner')}</p><p className="mt-2 text-[13px] text-ink2">{t('admin.invitesMoved')}</p></Card>
          ) : (
            <Card className="mt-4 max-w-2xl"><h2 className="text-[18px] font-bold">{t('account.plan.title')}</h2><div className="mt-3"><QuotaCard me={me} /></div></Card>
          )}
          <AccountCard api={api} me={me} />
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
