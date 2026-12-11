'use client';
import { useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { useI18n } from '@/i18n';
import { errText } from '@/i18n/errors';
import type { OpportunityView } from '@/types/ui';
import type { RepmeApi } from '@/services/repme-api';
import { Spinner } from './ui';

const textBtnCls = 'inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-[14px] font-semibold text-primary underline-offset-2 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus disabled:opacity-50';

/**
 * Discreet "Search for contact again": the server re-reads the person's own public pages (no AI) and adds any channel they
 * published. Shown for people without a channel or with only a website/profile (docs/diseno-contacto.md, contact.retry).
 */
export function RefreshContacts({ o, api, onUpdated, className = '' }: { o: OpportunityView; api: RepmeApi; onUpdated: (o: OpportunityView) => void; className?: string }) {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const run = async () => {
    if (busy) return;
    setBusy(true); setMsg(null);
    const before = (o.contact_channels ?? []).length;
    const r = await api.updateOpportunity({ id: o.id, action: 'refresh_contacts', expected_version: o.draft_version });
    setBusy(false);
    if (!r.ok) { setMsg({ kind: 'err', text: errText(t, r.code, r.message) }); return; }
    const added = Math.max(0, (r.data.contact_channels ?? []).length - before);
    setMsg({ kind: 'ok', text: added ? t('cp.retry.found', { count: added }) : t('cp.retry.none') });
    if (added || (r.data.photo_url ?? null) !== (o.photo_url ?? null)) onUpdated(r.data);
  };
  return (
    <div className={className}>
      <button type="button" onClick={run} disabled={busy} aria-busy={busy} aria-describedby={`rc-hint-${o.id}`} className={textBtnCls}>
        {busy ? <Spinner /> : <RefreshCw size={15} aria-hidden />} {busy ? t('cp.retry.busy') : t('cp.retry')}
      </button>
      <p id={`rc-hint-${o.id}`} className="px-2 text-[12px] text-ink2">{t('cp.retry.hint')}</p>
      <div role="status" aria-live="polite" className="empty:hidden">{msg && <p className={`mt-2 rounded-xl p-3 text-[14px] ${msg.kind === 'ok' ? 'bg-tint text-primary' : 'bg-errbg text-err'}`}>{msg.text}</p>}</div>
    </div>
  );
}
