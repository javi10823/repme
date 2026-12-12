'use client';
import { useCallback, useEffect, useState } from 'react';
import { useI18n } from '@/i18n';
import { errText } from '@/i18n/errors';
import type { RepmeApi } from '@/services/repme-api';
import type { AdminSourcesView } from '@/types/admin';
import { Btn, Card, Chip } from './ui';
import { Meter } from './QuotaCard';
import { ErrorBox, Msg, Skeleton, inp, useFmt } from './adminShared';

type Src = AdminSourcesView['sources'][number];

/** Owner-only: per-source switch and monthly cap (migration 013). Keys live in Vercel and are never shown. */
export function AdminSources({ api }: { api: RepmeApi }) {
  const { t } = useI18n();
  const [v, setV] = useState<AdminSourcesView | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(async () => { setErr(null); const r = await api.getAdminSources(); if (r.ok) setV(r.data); else setErr(errText(t, r.code, r.message)); }, [api, t]);
  useEffect(() => { void load(); }, [load]);
  if (err && !v) return <ErrorBox text={err} onRetry={load} />;
  if (!v) return <Skeleton rows={4} />;
  return (
    <div className="space-y-4">
      <Card>
        <h2 className="text-[18px] font-bold">{t('admin.sources.title')}</h2>
        <p className="mt-1 text-[14px] text-ink2">{t('admin.sources.desc')}</p>
        <p className="mt-2 text-[13px] font-semibold">{t('admin.sources.global', { mode: v.global_mode })}</p>
        <p className="mt-1 text-[13px] text-ink2">{t('admin.sources.note')}</p>
      </Card>
      {v.sources.map(s => <SourceCard key={s.id} s={s} api={api} onSaved={setV} />)}
    </div>
  );
}

function SourceCard({ s, api, onSaved }: { s: Src; api: RepmeApi; onSaved: (v: AdminSourcesView) => void }) {
  const { t } = useI18n();
  const f = useFmt();
  const [off, setOff] = useState(s.owner_mode === 'off');
  const [cap, setCap] = useState(s.monthly_cap_usd == null ? '' : String(s.monthly_cap_usd));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const n = Number(cap.replace(',', '.'));
  const capOk = cap.trim() === '' || (Number.isFinite(n) && n >= 0 && n <= 1000);
  const save = async () => {
    setBusy(true); setMsg(null);
    const r = await api.saveAdminSource({ source_id: s.id, mode: off ? 'off' : 'shadow', ...(s.paid ? { monthly_cap_usd: cap.trim() === '' ? null : Math.round(n * 100) / 100 } : {}) });
    setBusy(false);
    if (!r.ok) return setMsg({ ok: false, text: errText(t, r.code, r.message) });
    onSaved(r.data); setMsg({ ok: true, text: t('admin.sources.saved') });
  };
  const m = s.month;
  return (
    <Card>
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-[16px] font-bold">{t(`src.${s.id}.name` as never)}</h3>
        <Chip>{s.paid ? t('admin.sources.paid') : t('admin.sources.free')}</Chip>
        <Chip>{t(`settings.sources.status.${s.status}` as never)}</Chip>
      </div>
      {s.env && <p className="mt-1 text-[13px] text-ink2">{s.has_key ? t('admin.sources.key') : t('admin.sources.nokey', { env: s.env })}</p>}
      <p className="mt-2 text-[13px]">{t('admin.sources.stats', { runs: m.runs, requests: m.requests, leads: m.leads, kept: m.kept })}</p>
      <p className="text-[13px]">{t('admin.sources.outcomes', { viable: m.viable, selected: m.selected, per: m.viable > 0 && s.paid ? f.usd(m.cost_usd / m.viable) : '—' })}</p>
      {s.runs_7d > 0 && <p className="text-[13px] text-ink2">{t('admin.sources.err', { errors: s.errors_7d, runs: s.runs_7d })}</p>}
      {s.paid && <>
        {s.unit_usd != null && <p className="text-[13px] text-ink2">{t('admin.sources.unit', { unit: f.usd(s.unit_usd) })}</p>}
        <p className="mt-2 text-[14px]">{s.monthly_cap_usd != null ? t('admin.sources.spend', { spend: f.usd(m.cost_usd), cap: f.usd(s.monthly_cap_usd) }) : t('admin.sources.spendNoCap', { spend: f.usd(m.cost_usd) })}</p>
        {s.monthly_cap_usd != null && s.monthly_cap_usd > 0 && <Meter label={t('admin.sources.cap')} used={m.cost_usd} limit={s.monthly_cap_usd} />}
      </>}
      <form className="mt-3 flex flex-wrap items-end gap-3" onSubmit={e => { e.preventDefault(); if (capOk) void save(); }} noValidate>
        <label className="flex min-h-11 items-center gap-2 text-[14px] font-semibold">
          <input type="checkbox" checked={off} onChange={e => setOff(e.target.checked)} /> {t('admin.sources.off')}
        </label>
        {s.paid && <label className="block w-40 text-[13px] font-semibold">{t('admin.sources.cap')}
          <input className={inp} inputMode="decimal" placeholder={t('admin.sources.nocap')} value={cap} aria-invalid={!capOk} onChange={e => setCap(e.target.value.replace(/[^\d.,]/g, '').slice(0, 7))} />
        </label>}
        <Btn type="submit" disabled={busy || !capOk}>{t('admin.sources.save')}</Btn>
      </form>
      {msg && <Msg m={msg} />}
    </Card>
  );
}
