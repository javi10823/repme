'use client';
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronDown, Download, Info, ShieldAlert, TriangleAlert } from 'lucide-react';
import { useT } from '@/i18n';
import type { TKey } from '@/i18n/dict';
import { errText } from '@/i18n/errors';
import type { RepmeApi } from '@/services/repme-api';
import type { DailyPoint, DailyView, RangeKey, SummaryView, UserDetailView, UserUsageRow, UsersView } from '@/types/admin';
import { Btn, Card, Chip } from './ui';
import { Meter } from './QuotaCard';
import { ErrorBox, Msg, RANGES, Skeleton, dailyWindow, rangeStart, saveBlob, useFmt } from './adminShared';

type Load<T> = { data: T | null; err: string | null; loading: boolean };
const idle = <T,>(): Load<T> => ({ data: null, err: null, loading: true });

export function AdminUsage({ api }: { api: RepmeApi }) {
  const t = useT();
  const [range, setRange] = useState<RangeKey>('month');
  const [sum, setSum] = useState<Load<SummaryView>>(idle);
  const [day, setDay] = useState<Load<DailyView>>(idle);
  const [usr, setUsr] = useState<Load<UsersView>>(idle);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const seq = useRef(0);

  const load = useCallback(async (r: RangeKey) => {
    const n = ++seq.current;
    setSum(s => ({ ...s, loading: true, err: null })); setDay(s => ({ ...s, loading: true, err: null })); setUsr(s => ({ ...s, loading: true, err: null }));
    const w = dailyWindow(r);
    const [a, b, c] = await Promise.all([api.getAdminSummary(r), api.getAdminDaily(w.from, w.to), api.getAdminUsers(r)]);
    if (n !== seq.current) return; // a newer range was picked meanwhile
    setSum(a.ok ? { data: a.data, err: null, loading: false } : { data: null, err: errText(t, a.code, a.message), loading: false });
    setDay(b.ok ? { data: b.data, err: null, loading: false } : { data: null, err: errText(t, b.code, b.message), loading: false });
    setUsr(c.ok ? { data: c.data, err: null, loading: false } : { data: null, err: errText(t, c.code, c.message), loading: false });
  }, [api, t]);
  useEffect(() => { void load(range); }, [load, range]);

  const exportCsv = async () => {
    setBusy(true); setMsg(null);
    const now = new Date();
    const r = await api.exportAdmin({ type: 'usage', format: 'csv', from: rangeStart(range, now).toISOString(), to: now.toISOString() });
    setBusy(false);
    if (!r.ok) return setMsg({ ok: false, text: errText(t, r.code, r.message) });
    saveBlob(r.data.blob, r.data.filename);
    setMsg({ ok: true, text: t(r.data.truncated ? 'admin.export.truncated' : 'admin.export.done', { file: r.data.filename }) });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div role="radiogroup" aria-label={t('admin.range.label')} className="flex flex-wrap gap-2">
          {RANGES.map(k => (
            <button key={k} type="button" role="radio" aria-checked={range === k} onClick={() => setRange(k)}
              className={`min-h-11 min-w-11 rounded-full px-4 text-[14px] font-semibold ${range === k ? 'bg-primary text-onprimary' : 'border border-input bg-surface text-ink hover:bg-neutral'}`}>
              {t(`admin.range.${k}` as TKey)}
            </button>
          ))}
        </div>
        <Btn onClick={exportCsv} disabled={busy}><Download size={15} aria-hidden /> {busy ? t('admin.export.busy') : t('admin.export.usageCsv')}</Btn>
      </div>
      <Msg m={msg} />

      {sum.loading && !sum.data ? <Skeleton rows={3} />
        : sum.err ? <ErrorBox text={sum.err} onRetry={() => load(range)} />
        : sum.data && <Kpis s={sum.data} />}

      <Card>
        <DailyChart state={day} onRetry={() => load(range)} />
      </Card>

      <Card>
        <h2 className="text-[18px] font-bold">{t('admin.users.title')}</h2>
        <div className="mt-3">
          {usr.loading && !usr.data ? <Skeleton rows={4} />
            : usr.err ? <ErrorBox text={usr.err} onRetry={() => load(range)} />
            : usr.data && <UsersTable v={usr.data} api={api} range={range} />}
        </div>
      </Card>
    </div>
  );
}

// ------------------------------------------------------------------ KPIs

function Tile({ title, value, detail, className = '' }: { title: string; value: string; detail?: string; className?: string }) {
  return (
    <div className={`rounded-2xl bg-surface p-3 shadow-soft sm:p-4 ${className}`}>
      <p className="text-[12px] font-semibold text-ink2">{title}</p>
      <p className="mt-1 break-words text-[20px] font-bold sm:text-[24px]">{value}</p>
      {detail && <p className="mt-1 text-[12px] text-ink2">{detail}</p>}
    </div>
  );
}

function Kpis({ s }: { s: SummaryView }) {
  const t = useT();
  const f = useFmt();
  const b = s.budget;
  const tok = s.tokens;
  return (
    <div className="space-y-3">
      {s.warnings.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {s.warnings.map(w => <li key={w}><Chip tone="amber" className="!text-[13px]"><TriangleAlert size={13} aria-hidden /> {t(`admin.warn.${w}` as TKey)}</Chip></li>)}
        </ul>
      )}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="col-span-2 rounded-2xl bg-surface p-3 shadow-soft sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[12px] font-semibold text-ink2">{t('admin.kpi.budget')} · {b.month}</p>
            {b.alert !== 'none' && <Chip tone={b.alert === '100' ? 'red' : 'amber'}><TriangleAlert size={13} aria-hidden /> {t(`admin.kpi.alert.${b.alert}` as TKey)}</Chip>}
          </div>
          <p className="mt-1 text-[20px] font-bold sm:text-[24px]">{t('admin.kpi.budgetOf', { spend: f.usd(b.spend_usd), budget: f.usd(b.budget_usd) })}</p>
          <Meter label={t('admin.kpi.budgetBar')} used={Math.round(b.spend_usd * 100) / 100} limit={b.budget_usd} />
          <p className="mt-1 text-[12px] text-ink2">{t('admin.kpi.budgetPct', { pct: f.pct(b.percent) })}</p>
          {b.blocked && <p className="mt-2 flex items-center gap-1 text-[13px] font-semibold text-err"><ShieldAlert size={14} aria-hidden /> {t('admin.kpi.blocked')}</p>}
        </div>
        <Tile className="col-span-2" title={t('admin.kpi.cost')} value={f.usd(s.usd)} detail={s.usd_estimated > 0 ? t('admin.kpi.costEstimated', { usd: f.usd(s.usd_estimated) }) : undefined} />
        <Tile title={t('admin.kpi.tokens')} value={f.compact(tok.input + tok.output)} detail={t('admin.kpi.tokensDetail', { input: f.compact(tok.input), output: f.compact(tok.output), cached: f.compact(tok.cached) })} />
        <Tile title={t('admin.kpi.searches')} value={f.int(s.searches)} detail={t('admin.kpi.searchesDetail', { failed: f.int(s.searches_failed), partial: f.int(s.searches_partial), cv: f.int(s.cv_imports) })} />
        <Tile title={t('admin.kpi.avg')} value={f.usd(s.avg_cost_per_search)} detail={t('admin.kpi.avgDetail', { calls: f.int(s.ai_calls), web: f.int(s.web_search_calls) })} />
        <Tile title={t('admin.kpi.errors')} value={f.rate(s.ai_error_rate)} detail={t('admin.kpi.errorsDetail', { errors: f.int(s.ai_errors), calls: f.int(s.ai_calls), searchRate: f.rate(s.search_failure_rate) })} />
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ daily chart

function DailyChart({ state, onRetry }: { state: Load<DailyView>; onRetry: () => void }) {
  const t = useT();
  const f = useFmt();
  const [asTable, setAsTable] = useState(false);
  const pts = state.data?.points ?? [];
  const empty = pts.every(p => p.usd === 0 && p.ai_calls === 0);
  const max = Math.max(0, ...pts.map(p => p.usd));
  const W = 10, H = 100;

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-[18px] font-bold">{t('admin.daily.title')}</h2>
        {!empty && <Btn v="ghost" aria-pressed={asTable} onClick={() => setAsTable(x => !x)}>{asTable ? t('admin.daily.asChart') : t('admin.daily.asTable')}</Btn>}
      </div>
      <div className="mt-3">
        {state.loading && !state.data ? <Skeleton rows={3} />
          : state.err ? <ErrorBox text={state.err} onRetry={onRetry} />
          : empty ? <p className="rounded-xl bg-neutral p-3 text-[14px] text-ink2">{t('admin.daily.empty')}</p>
          : asTable ? <DailyTable pts={pts} />
          : (
            <figure>
              <p className="text-[12px] text-ink2">{t('admin.daily.max', { max: f.usd(max) })}</p>
              <svg viewBox={`0 0 ${pts.length * W} ${H}`} preserveAspectRatio="none" role="img"
                aria-label={t('admin.daily.chartLabel', { from: f.day(pts[0].day), to: f.day(pts[pts.length - 1].day), max: f.usd(max) })}
                className="mt-1 h-40 w-full border-b border-line text-primary">
                {pts.map((p, i) => {
                  const h = max > 0 ? Math.max(p.usd > 0 ? 1.5 : 0, (p.usd / max) * H) : 0;
                  return (
                    <g key={p.day}>
                      {/* full-height transparent hit area so the tooltip works on empty days too */}
                      <rect x={i * W} y={0} width={W} height={H} fill="transparent"><title>{t('admin.daily.bar', { day: f.day(p.day), usd: f.usd(p.usd), searches: p.searches, errors: p.errors })}</title></rect>
                      <rect x={i * W + 1.5} y={H - h} width={W - 3} height={h} fill="currentColor" rx={1} pointerEvents="none" />
                    </g>
                  );
                })}
              </svg>
              <figcaption className="mt-1 flex justify-between text-[12px] text-ink2"><span>{f.day(pts[0].day)}</span><span>{f.day(pts[pts.length - 1].day)}</span></figcaption>
            </figure>
          )}
      </div>
    </>
  );
}

function DailyTable({ pts }: { pts: DailyPoint[] }) {
  const t = useT();
  const f = useFmt();
  const th = 'px-2 py-2 text-left text-[12px] font-semibold text-ink2';
  const td = 'px-2 py-2 text-[13px]';
  return (
    <div className="overflow-x-auto rounded-xl border border-line sm:max-h-96 sm:overflow-auto">
      <table className="w-full min-w-[520px]">
        <caption className="sr-only">{t('admin.daily.title')}</caption>
        <thead className="sticky top-0 bg-surface"><tr>
          <th scope="col" className={th}>{t('admin.daily.col.day')}</th><th scope="col" className={th}>{t('admin.daily.col.usd')}</th>
          <th scope="col" className={th}>{t('admin.daily.col.calls')}</th><th scope="col" className={th}>{t('admin.daily.col.searches')}</th>
          <th scope="col" className={th}>{t('admin.daily.col.errors')}</th><th scope="col" className={th}>{t('admin.daily.col.tokens')}</th>
        </tr></thead>
        <tbody>{pts.map(p => (
          <tr key={p.day} className="border-t border-line">
            <th scope="row" className={`${td} text-left font-semibold`}>{f.day(p.day)}</th>
            <td className={td}>{f.usd(p.usd)}{p.usd_estimated > 0 && <span className="text-ink2"> ({t('admin.detail.estimated')})</span>}</td>
            <td className={td}>{f.int(p.ai_calls)}</td><td className={td}>{f.int(p.searches)}</td><td className={td}>{f.int(p.errors)}</td>
            <td className={td}>{f.compact(p.input_tokens)} / {f.compact(p.output_tokens)}</td>
          </tr>))}</tbody>
      </table>
    </div>
  );
}

// ------------------------------------------------------------------ users

type SortKey = 'email' | 'plan' | 'searches' | 'cv' | 'tokens' | 'usd' | 'share' | 'quota';
const COLS: SortKey[] = ['email', 'plan', 'searches', 'cv', 'tokens', 'usd', 'share', 'quota'];
const COL_KEY: Record<SortKey, TKey> = {
  email: 'admin.users.col.email', plan: 'admin.users.col.plan', searches: 'admin.users.col.searches', cv: 'admin.users.col.cv',
  tokens: 'admin.users.col.tokens', usd: 'admin.users.col.usd', share: 'admin.users.col.share', quota: 'admin.users.col.quota',
};
const runLeft = (u: UserUsageRow) => (u.quota ? Math.max(0, u.quota.run.month_limit - u.quota.run.month_used) : null);
const cvLeft = (u: UserUsageRow) => (u.quota ? Math.max(0, u.quota.cv.month_limit - u.quota.cv.month_used) : null);
const sortVal = (u: UserUsageRow, k: SortKey): string | number => {
  switch (k) {
    case 'email': return (u.email ?? '').toLowerCase();
    case 'plan': return u.plan;
    case 'searches': return u.searches;
    case 'cv': return u.cv_imports;
    case 'tokens': return u.tokens.input + u.tokens.output;
    case 'usd': return u.usd;
    case 'share': return u.share_pct;
    case 'quota': return runLeft(u) ?? Number.POSITIVE_INFINITY; // no quota = unlimited
  }
};
const rowKey = (u: UserUsageRow, i: number) => u.user_id ?? `deleted-${i}`;

function UsersTable({ v, api, range }: { v: UsersView; api: RepmeApi; range: RangeKey }) {
  const t = useT();
  const f = useFmt();
  const [sort, setSort] = useState<{ k: SortKey; dir: 'asc' | 'desc' }>({ k: 'usd', dir: 'desc' });
  const [open, setOpen] = useState<string | null>(null);
  const rows = useMemo(() => {
    const m = sort.dir === 'asc' ? 1 : -1;
    return v.users.map((u, i) => ({ u, key: rowKey(u, i) })).sort((a, b) => {
      const x = sortVal(a.u, sort.k), y = sortVal(b.u, sort.k);
      return (x < y ? -1 : x > y ? 1 : 0) * m;
    });
  }, [v.users, sort]);
  const toggleSort = (k: SortKey) => setSort(s => (s.k === k ? { k, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { k, dir: k === 'email' || k === 'plan' ? 'asc' : 'desc' }));

  if (v.users.length === 0) return <p className="rounded-xl bg-neutral p-3 text-[14px] text-ink2">{t('admin.users.empty')}</p>;

  const email = (u: UserUsageRow) => u.email ?? t('admin.users.deletedUser');
  const quota = (u: UserUsageRow) => (u.quota ? t('admin.users.quotaLeft', { run: runLeft(u) ?? 0, cv: cvLeft(u) ?? 0 }) : t('admin.users.noQuota'));
  const plan = (u: UserUsageRow) => <Chip tone={u.plan === 'owner' ? 'mint' : u.plan === 'beta' ? 'blue' : 'gray'}>{t(`admin.plan.${u.plan}` as TKey)}</Chip>;
  const th = 'px-2 py-1 text-left text-[12px] font-semibold text-ink2';
  const td = 'px-2 py-2 text-[13px] align-top';
  const SortIcon = ({ k }: { k: SortKey }) => sort.k !== k ? <ArrowUpDown size={13} aria-hidden className="opacity-60" /> : sort.dir === 'asc' ? <ArrowUp size={13} aria-hidden /> : <ArrowDown size={13} aria-hidden />;

  return (
    <>
      <p className="text-[13px] text-ink2">{t('admin.users.total', { usd: f.usd(v.total_usd) })}</p>

      {/* Mobile: sort control + cards */}
      <div className="mt-3 sm:hidden">
        <label className="block text-[13px] font-semibold">{t('admin.users.sortBy', { col: '' }).trim()}
          <select className="mt-1 min-h-11 w-full rounded-xl border border-input bg-surface px-3 text-[15px] text-ink" value={`${sort.k}:${sort.dir}`}
            onChange={e => { const [k, dir] = e.target.value.split(':') as [SortKey, 'asc' | 'desc']; setSort({ k, dir }); }}>
            {COLS.flatMap(k => (['desc', 'asc'] as const).map(d => <option key={`${k}:${d}`} value={`${k}:${d}`}>{t(COL_KEY[k])} {d === 'asc' ? '↑' : '↓'}</option>))}
          </select>
        </label>
        <ul className="mt-3 space-y-2">
          {rows.map(({ u, key }) => (
            <li key={key} className="rounded-2xl border border-line p-3">
              <div className="flex items-start justify-between gap-2"><p className="min-w-0 break-all text-[14px] font-semibold">{email(u)}</p>{plan(u)}</div>
              <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-[13px]">
                <dt className="text-ink2">{t('admin.users.col.usd')}</dt><dd className="font-semibold">{f.usd(u.usd)} · {f.pct(u.share_pct)} %</dd>
                <dt className="text-ink2">{t('admin.users.col.searches')}</dt><dd>{f.int(u.searches)}</dd>
                <dt className="text-ink2">{t('admin.users.col.cv')}</dt><dd>{f.int(u.cv_imports)}</dd>
                <dt className="text-ink2">{t('admin.users.col.tokens')}</dt><dd>{f.compact(u.tokens.input + u.tokens.output)}</dd>
                <dt className="text-ink2">{t('admin.users.col.quota')}</dt><dd>{quota(u)}</dd>
              </dl>
              {u.user_id && <DetailToggle id={u.user_id} open={open === key} onToggle={() => setOpen(o => (o === key ? null : key))} />}
              {u.user_id && open === key && <UserDetail id={u.user_id} api={api} range={range} email={email(u)} />}
            </li>
          ))}
        </ul>
      </div>

      {/* Desktop: sortable table with expandable rows */}
      <div className="mt-3 hidden overflow-x-auto sm:block">
        <table className="w-full min-w-[760px]">
          <caption className="sr-only">{t('admin.users.title')}</caption>
          <thead><tr className="border-b border-line">
            {COLS.map(k => (
              <th key={k} scope="col" className={th} aria-sort={sort.k === k ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
                <button type="button" onClick={() => toggleSort(k)} className="inline-flex min-h-11 items-center gap-1 rounded-lg hover:text-ink">
                  {t(COL_KEY[k])} <SortIcon k={k} />
                </button>
              </th>
            ))}
            <th scope="col" className={th}><span className="sr-only">{t('admin.users.details')}</span></th>
          </tr></thead>
          <tbody>{rows.map(({ u, key }) => (
            <Fragment key={key}>
              <tr className="border-b border-line">
                <th scope="row" className={`${td} max-w-[220px] break-all text-left font-semibold`}>{email(u)}</th>
                <td className={td}>{plan(u)}</td>
                <td className={td}>{f.int(u.searches)}</td>
                <td className={td}>{f.int(u.cv_imports)}</td>
                <td className={td}>{f.compact(u.tokens.input + u.tokens.output)}</td>
                <td className={`${td} font-semibold`}>{f.usd(u.usd)}</td>
                <td className={td}>{f.pct(u.share_pct)} %</td>
                <td className={td}>{quota(u)}</td>
                <td className={td}>{u.user_id && <DetailToggle id={u.user_id} open={open === key} onToggle={() => setOpen(o => (o === key ? null : key))} compact />}</td>
              </tr>
              {u.user_id && open === key && (
                <tr className="border-b border-line bg-surface2"><td colSpan={COLS.length + 1} className="p-3" id={`detail-${u.user_id}`}>
                  <UserDetail id={u.user_id} api={api} range={range} email={email(u)} />
                </td></tr>
              )}
            </Fragment>
          ))}</tbody>
        </table>
      </div>
    </>
  );
}

function DetailToggle({ id, open, onToggle, compact = false }: { id: string; open: boolean; onToggle: () => void; compact?: boolean }) {
  const t = useT();
  return (
    <Btn v="ghost" className={compact ? '!px-2' : 'mt-2'} aria-expanded={open} aria-controls={compact ? `detail-${id}` : undefined} onClick={onToggle}>
      <ChevronDown size={15} aria-hidden className={`transition ${open ? 'rotate-180' : ''}`} /> {open ? t('admin.users.hideDetails') : t('admin.users.details')}
    </Btn>
  );
}

/** Daily sending ceiling of one user: the Admin picks the maximum, the account's health releases it in steps (src/lib/send-quota.ts). */
function SendCapBox({ id, api, send }: { id: string; api: RepmeApi; send: NonNullable<UserDetailView['send']> }) {
  const t = useT();
  const [cur, setCur] = useState(send);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null);
  const opts = [10, 15, 20, 25];
  const save = async (v: number | null) => {
    setBusy(true); setErr(null);
    const r = await api.saveSendCap(id, v);
    setBusy(false);
    if (!r.ok) { setErr(errText(t, r.code, r.message)); return; }
    setCur(c => ({ ...c, cap_admin: r.data.cap_admin, ceiling: r.data.ceiling, limit: r.data.ceiling, reason: r.data.reason as typeof c.reason }));
  };
  return (
    <div className="mt-3 rounded-xl border border-line p-3">
      <h4 className="font-semibold">{t('admin.sendcap.title')}</h4>
      <p className="mt-1 text-ink2">{t('admin.sendcap.now', { n: cur.ceiling, sent: cur.sent30, bounced: cur.bounced30 })} · {t(`admin.sendcap.reason.${cur.reason}` as TKey)}</p>
      <div role="group" aria-label={t('admin.sendcap.title')} className="mt-2 flex flex-wrap gap-2">
        {opts.map(n => (
          <button key={n} type="button" disabled={busy} aria-pressed={(cur.cap_admin ?? 10) === n} onClick={() => void save(n === 10 ? null : n)}
            className={`min-h-9 rounded-full border px-3 text-[13px] font-semibold ${(cur.cap_admin ?? 10) === n ? 'border-primary bg-tint text-primary' : 'border-line text-ink2'}`}>{n === 10 ? t('admin.sendcap.basic') : t('admin.sendcap.upTo', { n })}</button>
        ))}
      </div>
      <p className="mt-2 text-[12px] text-ink2">{t('admin.sendcap.hint')}</p>
      {err && <p role="alert" className="mt-1 text-err">{err}</p>}
    </div>
  );
}

function UserDetail({ id, api, range, email }: { id: string; api: RepmeApi; range: RangeKey; email: string }) {
  const t = useT();
  const f = useFmt();
  const [s, setS] = useState<Load<UserDetailView>>(idle);
  const load = useCallback(async () => {
    setS(x => ({ ...x, loading: true, err: null }));
    const r = await api.getAdminUserDetail(id, range);
    setS(r.ok ? { data: r.data, err: null, loading: false } : { data: null, err: errText(t, r.code, r.message), loading: false });
  }, [api, id, range, t]);
  useEffect(() => { void load(); }, [load]);

  if (s.loading && !s.data) return <Skeleton rows={2} className="mt-2" />;
  if (s.err) return <div className="mt-2"><ErrorBox text={s.err} onRetry={load} /></div>;
  const d = s.data; if (!d) return null;
  return (
    <div className="mt-2 text-[13px]">
      <h3 className="text-[15px] font-bold break-all">{t('admin.detail.title', { email })}</h3>
      <p className="mt-1 text-ink2">{t('admin.detail.month', { usd: f.usd(d.month_spend_usd) })} · {d.user.monthly_usd_cap === null ? t('admin.detail.noCap') : t('admin.detail.cap', { usd: f.usd(d.user.monthly_usd_cap) })}</p>
      {d.send && <SendCapBox id={id} api={api} send={d.send} />}
      <div className="mt-3 grid gap-4 lg:grid-cols-2">
        <section>
          <h4 className="font-semibold">{t('admin.detail.runs')}</h4>
          {d.recent_runs.length === 0 ? <p className="mt-1 text-ink2">{t('admin.detail.runsEmpty')}</p> : (
            <ul className="mt-1 space-y-1">{d.recent_runs.map(r => (
              <li key={r.id} className="flex flex-wrap items-center gap-1 rounded-lg bg-surface px-2 py-1">
                <Chip tone={r.status === 'failed' ? 'red' : r.status === 'partial' ? 'amber' : r.status === 'running' ? 'blue' : 'green'}>{t(`admin.run.${r.status}` as TKey)}</Chip>
                <span>{t('admin.detail.run', { date: f.dateTime(r.started_at), usd: f.usd(r.usd), calls: r.ai_calls })}</span>
                {r.error_code && <code className="text-[12px] text-err">{r.error_code}</code>}
              </li>))}</ul>
          )}
        </section>
        <section>
          <h4 className="font-semibold">{t('admin.detail.calls')}</h4>
          {d.recent_calls.length === 0 ? <p className="mt-1 text-ink2">{t('admin.detail.callsEmpty')}</p> : (
            <ul className="mt-1 max-h-72 space-y-1 overflow-auto">{d.recent_calls.map(c => (
              <li key={c.id} className="flex flex-wrap items-center gap-1 rounded-lg bg-surface px-2 py-1">
                {c.status !== 'ok' && <Chip tone="red">{t(`admin.call.${c.status}` as TKey)}{c.error_code ? ` · ${c.error_code}` : ''}</Chip>}
                <span>{t('admin.detail.call', { date: f.dateTime(c.created_at), kind: c.pass_label ? `${c.kind}/${c.pass_label}` : c.kind, model: c.model, tokens: f.compact(c.input_tokens + c.output_tokens), usd: f.usd(c.cost_usd) })}</span>
                {c.estimated && <span className="inline-flex items-center gap-0.5 text-ink2"><Info size={12} aria-hidden /> {t('admin.detail.estimated')}</span>}
              </li>))}</ul>
          )}
        </section>
      </div>
    </div>
  );
}
