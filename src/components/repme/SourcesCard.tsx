'use client';
import { useEffect, useState } from 'react';
import { useI18n } from '@/i18n';
import { sb } from '@/lib/supabase-browser';
import { KIND_ORDER, type SourceKind, type SourceStatus } from '@/lib/sources/catalog';
import { Card, Chip, Spinner } from './ui';

type Row = { id: string; kind: SourceKind; paid: boolean; status: SourceStatus; env?: string | null; has_key?: boolean | null; terms?: string | null };
const TONE: Record<SourceStatus, 'green' | 'blue' | 'red' | 'gray'> = { active: 'green', shadow: 'blue', needs_key: 'red', off: 'gray', planned: 'gray' };

/** Every data source, free and paid, with its status. Read-only: the owner sees which key each one needs (never its value); keys are loaded server-side. */
export function SourcesCard() {
  const { t } = useI18n();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [err, setErr] = useState(false);
  useEffect(() => {
    let off = false;
    (async () => {
      try {
        const { data } = await sb().auth.getSession();
        const res = await fetch('/api/sources', { headers: { Authorization: `Bearer ${data.session?.access_token ?? ''}` } });
        if (!res.ok) throw new Error('sources');
        const j = await res.json() as { sources: Row[] };
        if (!off) setRows(j.sources);
      } catch { if (!off) setErr(true); }
    })();
    return () => { off = true; };
  }, []);
  const hasShadow = !!rows?.some(r => r.status === 'shadow');
  return (
    <Card className="mt-4 max-w-2xl">
      <h2 className="text-[18px] font-bold">{t('settings.sources.title')}</h2>
      <p className="mt-1 text-[14px] text-ink2">{t('settings.sources.intro')}</p>
      {err && <p role="alert" className="mt-3 text-[14px] text-err">{t('settings.sources.error')}</p>}
      {!rows && !err && <p className="mt-3 flex items-center gap-2 text-[14px] text-ink2"><Spinner /> {t('settings.sources.loading')}</p>}
      {rows && KIND_ORDER.map(k => {
        const list = rows.filter(r => r.kind === k);
        if (!list.length) return null;
        const kindLabel = t(`settings.sources.kind.${k}` as never);
        return (
          <section key={k} className="mt-4" aria-label={kindLabel}>
            <h3 className="text-[13px] font-bold uppercase tracking-wide text-ink2">{kindLabel}</h3>
            <ul className="mt-2 space-y-3">
              {list.map(r => (
                <li key={r.id} className="rounded-xl border border-line p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[15px] font-bold">{t(`src.${r.id}.name` as never)}</span>
                    <Chip tone={TONE[r.status]}>{t(`settings.sources.status.${r.status}` as never)}</Chip>
                    <span className="text-[12px] text-ink2">{r.paid ? t('settings.sources.paid') : t('settings.sources.free')}</span>
                  </div>
                  <p className="mt-1 text-[14px] text-ink2">{t(`src.${r.id}.what` as never)}</p>
                  {r.env && <p className="mt-1 text-[12px] text-ink2">{t('settings.sources.owner.key', { env: r.env, state: t((r.has_key ? 'settings.sources.owner.keyOk' : 'settings.sources.owner.keyMissing') as never) })}</p>}
                  {r.terms && <p className="mt-1 text-[12px] text-ink2">{r.terms}</p>}
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      {hasShadow && <p className="mt-4 text-[13px] text-ink2">{t('settings.sources.shadowNote')}</p>}
    </Card>
  );
}
