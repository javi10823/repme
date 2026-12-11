'use client';
import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, CircleHelp, Copy, Pause, Play, TriangleAlert } from 'lucide-react';
import { useI18n } from '@/i18n';
import { errText } from '@/i18n/errors';
import type { RepmeApi } from '@/services/repme-api';
import type { AdminSettings, PricingRow } from '@/types/admin';
import type { InviteView } from '@/types/ui';
import { Btn, Card, Chip, Spinner } from './ui';
import { Meter } from './QuotaCard';
import { ErrorBox, Msg, Skeleton, inp, useFmt } from './adminShared';

type M = { ok: boolean; text: string } | null;

export function AdminControls({ api }: { api: RepmeApi }) {
  const { t } = useI18n();
  const [s, setS] = useState<AdminSettings | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    setErr(null);
    const r = await api.getAdminSettings();
    if (r.ok) setS(r.data); else setErr(errText(t, r.code, r.message));
  }, [api, t]);
  useEffect(() => { void load(); }, [load]);

  return (
    <div className="space-y-4">
      {err && !s ? <ErrorBox text={err} onRetry={load} />
        : !s ? <Skeleton rows={4} />
        : <>
          <RunsCard s={s} api={api} onSaved={setS} />
          <BudgetCard s={s} api={api} onSaved={setS} />
          <PricingCard s={s} api={api} onSaved={setS} />
        </>}
      <InvitesCard api={api} />
    </div>
  );
}

// ------------------------------------------------------------------ kill-switch

function RunsCard({ s, api, onSaved }: { s: AdminSettings; api: RepmeApi; onSaved: (s: AdminSettings) => void }) {
  const { t } = useI18n();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<M>(null);
  const on = s.runs_enabled;

  const save = async () => {
    setBusy(true); setMsg(null);
    const r = await api.saveAdminSettings({ runs_enabled: !on });
    setBusy(false); setConfirm(false);
    if (!r.ok) return setMsg({ ok: false, text: errText(t, r.code, r.message) });
    onSaved(r.data);
    setMsg({ ok: true, text: t(r.data.runs_enabled ? 'admin.runs.resumed' : 'admin.runs.paused') });
  };

  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-[18px] font-bold">{t('admin.runs.title')}</h2>
        <Chip tone={on && !s.runs_disabled_by_env ? 'green' : 'amber'}>{on && !s.runs_disabled_by_env ? <Play size={13} aria-hidden /> : <Pause size={13} aria-hidden />} {t(on && !s.runs_disabled_by_env ? 'admin.runs.on' : 'admin.runs.off')}</Chip>
      </div>
      <p className="mt-1 text-[14px] text-ink2">{t('admin.runs.desc')}</p>
      {s.runs_disabled_by_env && <p role="note" className="mt-3 flex items-start gap-2 rounded-xl bg-warnbg p-3 text-[14px] text-warn"><TriangleAlert size={16} className="mt-0.5 shrink-0" aria-hidden /> {t('admin.runs.env')}</p>}
      <button type="button" role="switch" aria-checked={on} onClick={() => setConfirm(true)} disabled={busy || confirm}
        className="mt-3 flex min-h-11 items-center gap-3 rounded-xl px-1 text-[14px] font-semibold disabled:opacity-60">
        <span aria-hidden className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border-2 transition ${on ? 'border-primary bg-primary' : 'border-input bg-neutral'}`}>
          <span className={`inline-block h-5 w-5 rounded-full bg-surface shadow transition ${on ? 'translate-x-5' : 'translate-x-0.5'}`} />
        </span>
        {t('admin.runs.switch')}: {t(on ? 'admin.runs.on' : 'admin.runs.off')}
      </button>
      {confirm && (
        <div role="alertdialog" aria-label={t('admin.runs.switch')} className="mt-3 rounded-xl border border-line p-3 text-[14px]">
          <p>{t(on ? 'admin.runs.confirmPause' : 'admin.runs.confirmResume')}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Btn v="primary" onClick={save} disabled={busy} autoFocus>{busy ? <Spinner /> : on ? <Pause size={15} aria-hidden /> : <Play size={15} aria-hidden />} {t(on ? 'admin.runs.pause' : 'admin.runs.resume')}</Btn>
            <Btn v="ghost" onClick={() => setConfirm(false)} disabled={busy}>{t('admin.cancel')}</Btn>
          </div>
        </div>
      )}
      <Msg m={msg} />
    </Card>
  );
}

// ------------------------------------------------------------------ budget

function BudgetCard({ s, api, onSaved }: { s: AdminSettings; api: RepmeApi; onSaved: (s: AdminSettings) => void }) {
  const { t } = useI18n();
  const f = useFmt();
  const [val, setVal] = useState(String(s.monthly_budget_usd));
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<M>(null);
  const b = s.budget;
  const n = Number(val.replace(',', '.'));
  const valid = val.trim() !== '' && Number.isFinite(n) && n >= 1 && n <= 1000;
  const amount = Math.round(n * 100) / 100;

  const save = async () => {
    setBusy(true); setMsg(null);
    const r = await api.saveAdminSettings({ monthly_budget_usd: amount });
    setBusy(false); setConfirm(false);
    if (!r.ok) return setMsg({ ok: false, text: errText(t, r.code, r.message) });
    onSaved(r.data); setVal(String(r.data.monthly_budget_usd));
    setMsg({ ok: true, text: t('admin.budget.saved') });
  };

  return (
    <Card>
      <h2 className="text-[18px] font-bold">{t('admin.budget.title')}</h2>
      <p className="mt-1 text-[14px] text-ink2">{t('admin.budget.desc')}</p>
      <p className="mt-3 text-[14px]">{t('admin.budget.current', { month: b.month, spend: f.usd(b.spend_usd), budget: f.usd(b.budget_usd), pct: f.pct(b.percent), margin: f.usd(b.margin_usd) })}</p>
      <Meter label={t('admin.kpi.budgetBar')} used={Math.round(b.spend_usd * 100) / 100} limit={b.budget_usd} />
      <form className="mt-3 flex flex-wrap items-end gap-2" onSubmit={e => { e.preventDefault(); if (valid && amount !== s.monthly_budget_usd) setConfirm(true); }} noValidate>
        <label className="block w-48 text-[13px] font-semibold">{t('admin.budget.label')}
          <input className={inp} inputMode="decimal" value={val} aria-invalid={!valid} aria-describedby={!valid ? 'budget-err' : undefined}
            onChange={e => { setVal(e.target.value.replace(/[^\d.,]/g, '').slice(0, 8)); setConfirm(false); }} />
        </label>
        <Btn v="primary" type="submit" disabled={!valid || busy || confirm || amount === s.monthly_budget_usd}>{t('admin.budget.save')}</Btn>
      </form>
      {!valid && <p id="budget-err" role="alert" className="mt-2 text-[13px] font-semibold text-err">{t('admin.budget.invalid')}</p>}
      {confirm && (
        <div role="alertdialog" aria-label={t('admin.budget.title')} className="mt-3 rounded-xl border border-line p-3 text-[14px]">
          <p>{t('admin.budget.confirm', { from: f.usd(s.monthly_budget_usd), to: f.usd(amount) })}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Btn v="primary" onClick={save} disabled={busy} autoFocus>{busy && <Spinner />} {t('admin.budget.yes')}</Btn>
            <Btn v="ghost" onClick={() => setConfirm(false)} disabled={busy}>{t('admin.cancel')}</Btn>
          </div>
        </div>
      )}
      <Msg m={msg} />
    </Card>
  );
}

// ------------------------------------------------------------------ pricing

const MODEL_RE = /^[a-z0-9][a-z0-9._-]{1,60}$/i;
const priceOk = (v: string) => { const n = Number(v.replace(',', '.')); return v.trim() !== '' && Number.isFinite(n) && n >= 0 && n <= 1000; };
const priceN = (v: string) => Number(v.replace(',', '.'));

function PriceState({ r }: { r: PricingRow }) {
  const { t } = useI18n();
  return r.confirmed
    ? <Chip tone="green"><CheckCircle2 size={13} aria-hidden /> {t('admin.pricing.confirmed')}</Chip>
    : <Chip tone="amber"><CircleHelp size={13} aria-hidden /> {t('admin.pricing.unconfirmed')}</Chip>;
}

function PriceTable({ rows }: { rows: PricingRow[] }) {
  const { t } = useI18n();
  const f = useFmt();
  const th = 'px-2 py-1 text-left text-[12px] font-semibold text-ink2';
  const td = 'px-2 py-2 text-[13px]';
  return (
    <>
      <ul className="space-y-2 sm:hidden">
        {rows.map(r => (
          <li key={`${r.model}-${r.effective_from}`} className="rounded-2xl border border-line p-3 text-[13px]">
            <div className="flex flex-wrap items-center justify-between gap-2"><code className="font-semibold">{r.model}</code><PriceState r={r} /></div>
            <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1">
              <dt className="text-ink2">{t('admin.pricing.col.since')}</dt><dd>{f.dateTime(r.effective_from)}</dd>
              <dt className="text-ink2">{t('admin.pricing.col.in')}</dt><dd>{f.usd(r.in_per_1m)}</dd>
              <dt className="text-ink2">{t('admin.pricing.col.cached')}</dt><dd>{f.usd(r.cached_per_1m)}</dd>
              <dt className="text-ink2">{t('admin.pricing.col.out')}</dt><dd>{f.usd(r.out_per_1m)}</dd>
              <dt className="text-ink2">{t('admin.pricing.col.web')}</dt><dd>{f.usd(r.web_search_per_1k)}</dd>
            </dl>
            {r.source_url && <a href={r.source_url} target="_blank" rel="noopener noreferrer" className="mt-1 inline-flex min-h-11 items-center break-all text-primary underline">{t('admin.pricing.source')}</a>}
          </li>
        ))}
      </ul>
      <div className="hidden overflow-x-auto sm:block">
        <table className="w-full min-w-[680px]">
          <thead><tr className="border-b border-line">
            <th scope="col" className={th}>{t('admin.pricing.col.model')}</th><th scope="col" className={th}>{t('admin.pricing.col.since')}</th>
            <th scope="col" className={th}>{t('admin.pricing.col.in')}</th><th scope="col" className={th}>{t('admin.pricing.col.cached')}</th>
            <th scope="col" className={th}>{t('admin.pricing.col.out')}</th><th scope="col" className={th}>{t('admin.pricing.col.web')}</th>
            <th scope="col" className={th}>{t('admin.pricing.col.state')}</th>
          </tr></thead>
          <tbody>{rows.map(r => (
            <tr key={`${r.model}-${r.effective_from}`} className="border-b border-line">
              <th scope="row" className={`${td} text-left`}><code className="font-semibold">{r.model}</code>
                {r.source_url && <> · <a href={r.source_url} target="_blank" rel="noopener noreferrer" className="text-primary underline">{t('admin.pricing.source')}</a></>}</th>
              <td className={td}>{f.dateTime(r.effective_from)}</td>
              <td className={td}>{f.usd(r.in_per_1m)}</td><td className={td}>{f.usd(r.cached_per_1m)}</td>
              <td className={td}>{f.usd(r.out_per_1m)}</td><td className={td}>{f.usd(r.web_search_per_1k)}</td>
              <td className={td}><PriceState r={r} /></td>
            </tr>))}</tbody>
        </table>
      </div>
    </>
  );
}

function PricingCard({ s, api, onSaved }: { s: AdminSettings; api: RepmeApi; onSaved: (s: AdminSettings) => void }) {
  const { t } = useI18n();
  const [form, setForm] = useState({ model: '', in: '', cached: '', out: '', web: '', url: '' });
  const [checked, setChecked] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<M>(null);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => { setForm({ ...form, [k]: e.target.value }); setConfirm(false); };

  /** Prefills the four prices from the row in force when an existing model is typed. */
  const pickModel = (m: string) => {
    const cur = s.pricing.find(p => p.model === m);
    setForm(cur ? { model: m, in: String(cur.in_per_1m), cached: String(cur.cached_per_1m), out: String(cur.out_per_1m), web: String(cur.web_search_per_1k), url: cur.source_url ?? '' } : { ...form, model: m });
    setConfirm(false);
  };

  const check = (): string | null => {
    if (!MODEL_RE.test(form.model.trim())) return t('admin.pricing.invalidModel');
    if (![form.in, form.cached, form.out, form.web].every(priceOk)) return t('admin.pricing.invalidPrice');
    if (form.url.trim() && !/^https:\/\/[^\s]{3,296}$/.test(form.url.trim())) return t('admin.pricing.invalidUrl');
    if (!checked) return t('admin.pricing.needCheck');
    return null;
  };
  const ask = (e: React.FormEvent) => { e.preventDefault(); setMsg(null); const p = check(); setProblem(p); if (!p) setConfirm(true); };
  const save = async () => {
    setBusy(true); setMsg(null);
    const r = await api.savePricing({
      model: form.model.trim(), in_per_1m: priceN(form.in), cached_per_1m: priceN(form.cached), out_per_1m: priceN(form.out), web_search_per_1k: priceN(form.web),
      source_url: form.url.trim() || null,
    });
    setBusy(false); setConfirm(false);
    if (!r.ok) return setMsg({ ok: false, text: errText(t, r.code, r.message) });
    onSaved(r.data); setForm({ model: '', in: '', cached: '', out: '', web: '', url: '' }); setChecked(false);
    setMsg({ ok: true, text: t('admin.pricing.saved') });
  };
  const lbl = 'block text-[13px] font-semibold';

  return (
    <Card>
      <h2 className="text-[18px] font-bold">{t('admin.pricing.title')}</h2>
      <p className="mt-1 text-[14px] text-ink2">{t('admin.pricing.desc')}</p>
      <div className="mt-3">{s.pricing.length === 0 ? <p className="rounded-xl bg-neutral p-3 text-[14px] text-ink2">{t('admin.pricing.empty')}</p> : <PriceTable rows={s.pricing} />}</div>
      {s.pricing_history.length > 0 && (
        <details className="mt-3">
          <summary className="flex min-h-11 cursor-pointer items-center text-[14px] font-semibold text-primary">{t('admin.pricing.history')}</summary>
          <div className="mt-2"><PriceTable rows={s.pricing_history} /></div>
        </details>
      )}

      <form onSubmit={ask} noValidate className="mt-4 border-t border-line pt-4">
        <h3 className="text-[16px] font-bold">{t('admin.pricing.new')}</h3>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <label className={lbl}>{t('admin.pricing.model')}
            <input className={inp} list="admin-models" value={form.model} maxLength={61} autoComplete="off" spellCheck={false} onChange={e => pickModel(e.target.value)} />
            <datalist id="admin-models">{s.pricing.map(p => <option key={p.model} value={p.model} />)}</datalist>
          </label>
          <label className={lbl}>{t('admin.pricing.in')}<input className={inp} inputMode="decimal" value={form.in} onChange={set('in')} /></label>
          <label className={lbl}>{t('admin.pricing.cached')}<input className={inp} inputMode="decimal" value={form.cached} onChange={set('cached')} /></label>
          <label className={lbl}>{t('admin.pricing.out')}<input className={inp} inputMode="decimal" value={form.out} onChange={set('out')} /></label>
          <label className={lbl}>{t('admin.pricing.web')}<input className={inp} inputMode="decimal" value={form.web} onChange={set('web')} /></label>
          <label className={lbl}>{t('admin.pricing.url')}<input className={inp} type="url" inputMode="url" maxLength={300} value={form.url} onChange={set('url')} /></label>
        </div>
        <label className="mt-3 flex min-h-11 cursor-pointer items-start gap-3 text-[14px]">
          <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--color-primary)]" checked={checked} onChange={e => { setChecked(e.target.checked); setConfirm(false); }} />
          {t('admin.pricing.check')}
        </label>
        {problem && <p role="alert" className="mt-2 rounded-xl bg-errbg p-3 text-[14px] text-err">{problem}</p>}
        <Btn v="primary" type="submit" className="mt-3" disabled={busy || confirm}>{t('admin.pricing.save')}</Btn>
      </form>
      {confirm && (
        <div role="alertdialog" aria-label={t('admin.pricing.new')} className="mt-3 rounded-xl border border-line p-3 text-[14px]">
          <p>{t('admin.pricing.confirm', { model: form.model.trim() })}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Btn v="primary" onClick={save} disabled={busy} autoFocus>{busy && <Spinner />} {t('admin.pricing.yes')}</Btn>
            <Btn v="ghost" onClick={() => setConfirm(false)} disabled={busy}>{t('admin.cancel')}</Btn>
          </div>
        </div>
      )}
      <Msg m={msg} />
    </Card>
  );
}

// ------------------------------------------------------------------ invitations (moved from Settings)

function InvitesCard({ api }: { api: RepmeApi }) {
  const { t, locale } = useI18n();
  const [list, setList] = useState<InviteView[] | null>(null);
  const [note, setNote] = useState('');
  const [max, setMax] = useState('1');
  const [days, setDays] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<M>(null);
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
    <Card>
      <h2 className="text-[18px] font-bold">{t('account.invites.title')}</h2>
      <p className="mt-1 text-[14px] text-ink2">{t('account.invites.intro')}</p>
      <Msg m={msg} />
      <div className="mt-3 grid gap-3 sm:grid-cols-3">
        <label className="block text-[13px] font-semibold sm:col-span-3">{t('account.invites.note.label')}<input className={inp} maxLength={80} value={note} onChange={e => setNote(e.target.value)} /><span className="mt-0.5 block text-[12px] font-normal text-ink2">{t('account.invites.note.hint')}</span></label>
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
        {list === null ? <Skeleton rows={2} />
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
