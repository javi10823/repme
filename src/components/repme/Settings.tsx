'use client';
import { useState } from 'react';
import { CheckCircle2, Mail, ShieldCheck, TriangleAlert } from 'lucide-react';
import { useT } from '@/i18n';
import { errText } from '@/i18n/errors';
import type { GoogleStatus } from '@/types/ui';
import type { RepmeApi } from '@/services/repme-api';
import { Btn, Card, Chip, Spinner } from './ui';

export function Settings({ google, api, live, notice, onGoogle }: {
  google: GoogleStatus | null; api: RepmeApi; live: boolean; notice: 'ok' | 'error' | null; onGoogle: (g: GoogleStatus) => void;
}) {
  const t = useT();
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
    </div>
  );
}
