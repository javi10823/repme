'use client';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { ChevronDown, CircleAlert, Download, Info, TriangleAlert } from 'lucide-react';
import { useT } from '@/i18n';
import type { TKey } from '@/i18n/dict';
import { errText } from '@/i18n/errors';
import type { AdminLogsQuery, RepmeApi } from '@/services/repme-api';
import type { ExportFormat, LogLevel, LogRow, LogSource, LogsSummaryView } from '@/types/admin';
import { Btn, Card, Chip, Spinner } from './ui';
import { DAY, ErrorBox, Msg, Skeleton, UUID_RE, inp, saveBlob, useFmt } from './adminShared';

const LEVELS: LogLevel[] = ['error', 'warn', 'info'];
const SOURCES: LogSource[] = ['api', 'run', 'auth', 'gmail', 'db', 'security', 'admin'];
const CODE_RE = /^[A-Za-z0-9_.:-]{1,60}$/;
const LEVEL_TONE: Record<LogLevel, 'red' | 'amber' | 'gray'> = { error: 'red', warn: 'amber', info: 'gray' };
const LevelIcon = ({ l }: { l: LogLevel }) => l === 'error' ? <CircleAlert size={13} aria-hidden /> : l === 'warn' ? <TriangleAlert size={13} aria-hidden /> : <Info size={13} aria-hidden />;

type Filters = { levels: LogLevel[]; source: LogSource | ''; code: string; user: string; from: string; to: string; q: string; only24h: boolean };
const EMPTY: Filters = { levels: [], source: '', code: '', user: '', from: '', to: '', q: '', only24h: false };

/** Client-side checks mirroring the server (parseLogsQuery). Returns an i18n key or null. */
function invalid(f: Filters): TKey | null {
  if (f.only24h) return null;
  if (f.user.trim() && !UUID_RE.test(f.user.trim())) return 'admin.logs.invalidUser';
  if (f.code.trim() && !CODE_RE.test(f.code.trim())) return 'admin.logs.invalidCode';
  if (f.from && f.to && f.from > f.to) return 'admin.logs.invalidRange';
  return null;
}
function toQuery(f: Filters, now: Date): AdminLogsQuery {
  if (f.only24h) return { level: ['error'], from: new Date(now.getTime() - DAY).toISOString(), limit: 50 };
  return {
    level: f.levels.length ? f.levels : undefined, source: f.source ? [f.source] : undefined,
    code: f.code.trim() || undefined, user: f.user.trim() || undefined, from: f.from || undefined, to: f.to || undefined, q: f.q.trim() || undefined, limit: 50,
  };
}

export function AdminLogs({ api }: { api: RepmeApi }) {
  const t = useT();
  const f = useFmt();
  const [draft, setDraft] = useState<Filters>(EMPTY);
  const [applied, setApplied] = useState<Filters>(EMPTY);
  const [formErr, setFormErr] = useState<string | null>(null);
  const [items, setItems] = useState<LogRow[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [errMore, setErrMore] = useState(false);
  const [loading, setLoading] = useState<'list' | 'more' | null>('list');
  const [open, setOpen] = useState<Set<number>>(new Set());
  const [summary, setSummary] = useState<{ data: LogsSummaryView | null; err: string | null }>({ data: null, err: null });
  const [win, setWin] = useState<'24h' | '7d'>('24h');
  const [exp, setExp] = useState<ExportFormat | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const seq = useRef(0);
  const baseQuery = useRef<AdminLogsQuery>({});

  const load = useCallback(async (flt: Filters) => {
    const n = ++seq.current;
    setLoading('list'); setErr(null); setErrMore(false);
    const q = toQuery(flt, new Date()); baseQuery.current = q;
    const r = await api.getAdminLogs(q);
    if (n !== seq.current) return;
    setLoading(null);
    if (!r.ok) { setErr(errText(t, r.code, r.message)); return; }
    setItems(r.data.items); setCursor(r.data.next_cursor); setOpen(new Set());
  }, [api, t]);
  useEffect(() => { void load(applied); }, [load, applied]);

  const loadSummary = useCallback(async () => {
    setSummary({ data: null, err: null });
    const r = await api.getAdminLogsSummary();
    setSummary(r.ok ? { data: r.data, err: null } : { data: null, err: errText(t, r.code, r.message) });
  }, [api, t]);
  useEffect(() => { void loadSummary(); }, [loadSummary]);

  const more = async () => {
    if (!cursor) return;
    const n = seq.current;
    setLoading('more'); setErr(null); setErrMore(false);
    const r = await api.getAdminLogs({ ...baseQuery.current, cursor });
    if (n !== seq.current) return;
    setLoading(null);
    if (!r.ok) { setErr(errText(t, r.code, r.message)); setErrMore(true); return; }
    setItems(x => [...(x ?? []), ...r.data.items]); setCursor(r.data.next_cursor);
  };

  /** Applies `next` right away when it is valid (chips, toggle, summary codes); the form applies on submit. */
  const apply = (next: Filters) => {
    setDraft(next);
    const bad = invalid(next);
    setFormErr(bad ? t(bad) : null);
    if (!bad) setApplied(next);
  };
  const submit = (e: FormEvent) => { e.preventDefault(); apply(draft); };
  const toggleLevel = (l: LogLevel) => apply({ ...draft, levels: draft.levels.includes(l) ? draft.levels.filter(x => x !== l) : [...draft.levels, l] });

  const doExport = async (format: ExportFormat) => {
    setMsg(null);
    const now = new Date();
    let from: string, to: string;
    if (applied.only24h) { from = new Date(now.getTime() - DAY).toISOString(); to = now.toISOString(); }
    else {
      if (!applied.from || !applied.to) return setMsg({ ok: false, text: t('admin.export.needRange') });
      from = applied.from; to = applied.to;
      // `to` is inclusive (date-only): window = to + 1 day − from
      const days = (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY + 1;
      if (!(days >= 1)) return setMsg({ ok: false, text: t('admin.logs.invalidRange') });
      if (days > 90) return setMsg({ ok: false, text: t('admin.export.tooLong') });
    }
    setExp(format);
    const r = await api.exportAdmin({ type: 'logs', format, from, to });
    setExp(null);
    if (!r.ok) return setMsg({ ok: false, text: errText(t, r.code, r.message) });
    saveBlob(r.data.blob, r.data.filename);
    setMsg({ ok: true, text: t(r.data.truncated ? 'admin.export.truncated' : 'admin.export.done', { file: r.data.filename }) });
  };

  const sumRows = summary.data ? (win === '24h' ? summary.data.last_24h : summary.data.last_7d) : [];
  const dis = draft.only24h;
  const lbl = 'block text-[13px] font-semibold';

  return (
    <div className="space-y-4">
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[18px] font-bold">{t('admin.logs.summary')}</h2>
          <div role="radiogroup" aria-label={t('admin.logs.summary')} className="flex gap-2">
            {(['24h', '7d'] as const).map(w => (
              <button key={w} type="button" role="radio" aria-checked={win === w} onClick={() => setWin(w)}
                className={`min-h-11 rounded-full px-4 text-[13px] font-semibold ${win === w ? 'bg-primary text-onprimary' : 'border border-input bg-surface text-ink hover:bg-neutral'}`}>
                {t(w === '24h' ? 'admin.logs.summary.24h' : 'admin.logs.summary.7d')}
              </button>
            ))}
          </div>
        </div>
        <div className="mt-3">
          {summary.err ? <ErrorBox text={summary.err} onRetry={loadSummary} />
            : !summary.data ? <Skeleton rows={2} />
            : sumRows.length === 0 ? <p className="rounded-xl bg-neutral p-3 text-[14px] text-ink2">{t('admin.logs.summary.empty')}</p>
            : <ul className="flex flex-wrap gap-2">{sumRows.map(s => (
              <li key={`${s.code}-${s.level}-${s.source}`}>
                <button type="button" onClick={() => apply({ ...EMPTY, code: s.code })} aria-label={`${t('admin.logs.summary.filter', { code: s.code })}: ${t('admin.logs.summary.row', { code: s.code, count: s.count, when: f.dateTime(s.last_at) })}`}
                  className="flex min-h-11 items-center gap-2 rounded-xl border border-line bg-surface px-3 text-left text-[13px] hover:bg-neutral">
                  <Chip tone={LEVEL_TONE[s.level]}><LevelIcon l={s.level} /> {t(`admin.logs.level.${s.level}` as TKey)}</Chip>
                  <span><code className="font-semibold">{s.code}</code> · {s.count} · {f.dateTime(s.last_at)}</span>
                </button>
              </li>))}</ul>}
        </div>
      </Card>

      <Card>
        <h2 className="text-[18px] font-bold">{t('admin.logs.filters')}</h2>
        <form onSubmit={submit} className="mt-3 space-y-3" noValidate>
          <label className="flex min-h-11 cursor-pointer items-center gap-3 text-[14px] font-semibold">
            <input type="checkbox" role="switch" className="h-5 w-5 accent-[var(--color-primary)]" checked={draft.only24h} onChange={e => apply({ ...draft, only24h: e.target.checked })} />
            {t('admin.logs.only24h')}
          </label>
          <fieldset disabled={dis} className="space-y-3 disabled:opacity-50">
            <div role="group" aria-label={t('admin.logs.level')} className="flex flex-wrap items-center gap-2">
              <span className="text-[13px] font-semibold">{t('admin.logs.level')}</span>
              {LEVELS.map(l => {
                const on = draft.levels.includes(l);
                return (
                  <button key={l} type="button" aria-pressed={on} onClick={() => toggleLevel(l)}
                    className={`inline-flex min-h-11 items-center gap-1 rounded-full px-4 text-[13px] font-semibold ${on ? 'bg-ink text-bg' : 'border border-input bg-surface text-ink hover:bg-neutral'}`}>
                    <LevelIcon l={l} /> {t(`admin.logs.level.${l}` as TKey)}
                  </button>
                );
              })}
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <label className={lbl}>{t('admin.logs.source')}
                <select className={inp} value={draft.source} onChange={e => setDraft({ ...draft, source: e.target.value as LogSource | '' })}>
                  <option value="">{t('admin.logs.source.all')}</option>
                  {SOURCES.map(s => <option key={s} value={s}>{s}</option>)}
                </select>
              </label>
              <label className={lbl}>{t('admin.logs.code')}<input className={inp} maxLength={60} value={draft.code} onChange={e => setDraft({ ...draft, code: e.target.value })} autoComplete="off" spellCheck={false} /></label>
              <label className={lbl}>{t('admin.logs.user')}<input className={inp} maxLength={36} value={draft.user} onChange={e => setDraft({ ...draft, user: e.target.value })} autoComplete="off" spellCheck={false} /></label>
              <label className={lbl}>{t('admin.logs.q')}<input className={inp} type="search" maxLength={100} value={draft.q} onChange={e => setDraft({ ...draft, q: e.target.value })} /></label>
              <label className={lbl}>{t('admin.logs.from')}<input className={inp} type="date" value={draft.from} onChange={e => setDraft({ ...draft, from: e.target.value })} /></label>
              <label className={lbl}>{t('admin.logs.to')}<input className={inp} type="date" value={draft.to} onChange={e => setDraft({ ...draft, to: e.target.value })} /></label>
            </div>
          </fieldset>
          {formErr && <p role="alert" className="rounded-xl bg-errbg p-3 text-[14px] text-err">{formErr}</p>}
          <div className="flex flex-wrap gap-2">
            <Btn v="primary" type="submit">{t('admin.logs.apply')}</Btn>
            <Btn v="ghost" onClick={() => apply(EMPTY)}>{t('admin.logs.clear')}</Btn>
            <span className="grow" />
            <Btn onClick={() => doExport('csv')} disabled={exp !== null}>{exp === 'csv' ? <><Spinner /> {t('admin.export.busy')}</> : <><Download size={15} aria-hidden /> {t('admin.export.csv')}</>}</Btn>
            <Btn onClick={() => doExport('json')} disabled={exp !== null}>{exp === 'json' ? <><Spinner /> {t('admin.export.busy')}</> : <><Download size={15} aria-hidden /> {t('admin.export.json')}</>}</Btn>
          </div>
          <p className="text-[12px] text-ink2">{t('admin.export.note')}</p>
        </form>
        <Msg m={msg} />
      </Card>

      <Card>
        <div role="status" aria-live="polite" className="text-[14px] text-ink2">
          {loading === 'list' ? t('admin.loading')
            : items && !(err && !errMore) ? (items.length === 0 ? t('admin.logs.empty') : `${t('admin.logs.results', { count: items.length })}${cursor ? ` ${t('admin.logs.more')}` : ''}`)
            : null}
        </div>
        {err && <div className="mt-3"><ErrorBox text={err} onRetry={() => (errMore ? more() : load(applied))} /></div>}
        {loading === 'list' && !items ? <Skeleton rows={5} className="mt-3" />
          : items && items.length > 0 && (
            <ul className={`mt-3 divide-y divide-line ${loading === 'list' ? 'opacity-60' : ''}`}>
              {items.map(r => <LogItem key={r.id} r={r} open={open.has(r.id)} onToggle={() => setOpen(s => { const n = new Set(s); if (n.has(r.id)) n.delete(r.id); else n.add(r.id); return n; })} />)}
            </ul>
          )}
        {cursor && items && (
          <Btn className="mt-3" onClick={more} disabled={loading !== null}>{loading === 'more' ? <><Spinner /> {t('admin.loading')}</> : t('admin.logs.loadMore')}</Btn>
        )}
      </Card>
    </div>
  );
}

function LogItem({ r, open, onToggle }: { r: LogRow; open: boolean; onToggle: () => void }) {
  const t = useT();
  const f = useFmt();
  const pid = `log-${r.id}`;
  const meta: [TKey, string | null][] = [['admin.logs.route', r.route], ['admin.logs.userId', r.user_id], ['admin.logs.runId', r.run_id], ['admin.logs.requestId', r.request_id]];
  return (
    <li className="py-2">
      <button type="button" aria-expanded={open} aria-controls={pid} onClick={onToggle} className="flex min-h-11 w-full items-start gap-2 rounded-xl px-1 py-1 text-left hover:bg-neutral">
        <ChevronDown size={16} aria-hidden className={`mt-1 shrink-0 transition ${open ? 'rotate-180' : ''}`} />
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2 text-[12px] text-ink2">
            <Chip tone={LEVEL_TONE[r.level]}><LevelIcon l={r.level} /> {t(`admin.logs.level.${r.level}` as TKey)}</Chip>
            <span>{f.dateTime(r.created_at)}</span><span>· {r.source}</span>
            <code className="font-semibold text-ink">{r.code}</code>
          </span>
          <span className={`mt-0.5 block text-[13px] ${open ? 'break-words' : 'truncate'}`}>{r.message}</span>
          <span className="sr-only">{open ? t('admin.logs.collapse') : t('admin.logs.expand')}</span>
        </span>
      </button>
      {open && (
        <div id={pid} className="ml-7 mt-1 text-[13px]">
          <dl className="grid gap-x-3 gap-y-0.5 sm:grid-cols-[auto_1fr]">
            {meta.filter(([, v]) => v).map(([k, v]) => <div key={k} className="contents"><dt className="text-ink2">{t(k)}</dt><dd className="break-all font-mono text-[12px]">{v}</dd></div>)}
          </dl>
          <p className="mt-2 font-semibold">{t('admin.logs.context')}</p>
          {r.context && Object.keys(r.context).length > 0
            ? <pre className="mt-1 max-h-72 overflow-auto whitespace-pre-wrap break-all rounded-xl bg-surface2 p-3 font-mono text-[12px] text-ink">{JSON.stringify(r.context, null, 2)}</pre>
            : <p className="text-ink2">{t('admin.logs.noContext')}</p>}
        </div>
      )}
    </li>
  );
}
