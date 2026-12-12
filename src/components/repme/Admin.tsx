'use client';
import { useRef, useState, type KeyboardEvent } from 'react';
import { useT } from '@/i18n';
import type { RepmeApi } from '@/services/repme-api';
import { AdminUsage } from './AdminUsage';
import { AdminLogs } from './AdminLogs';
import { AdminControls } from './AdminControls';
import { AdminSources } from './AdminSources';

type Tab = 'usage' | 'logs' | 'sources' | 'controls';
const TABS: Tab[] = ['usage', 'logs', 'sources', 'controls'];

/** Owner-only admin screen. Panels mount on first visit and stay mounted (hidden) so filters survive tab switches. */
export function Admin({ api }: { api: RepmeApi }) {
  const t = useT();
  const [tab, setTab] = useState<Tab>('usage');
  const [seen, setSeen] = useState<Set<Tab>>(() => new Set<Tab>(['usage']));
  const refs = useRef<Record<Tab, HTMLButtonElement | null>>({ usage: null, logs: null, sources: null, controls: null });

  const select = (k: Tab, focus = false) => {
    setTab(k); setSeen(s => (s.has(k) ? s : new Set(s).add(k)));
    if (focus) refs.current[k]?.focus();
  };
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const i = TABS.indexOf(tab);
    const next = e.key === 'ArrowRight' ? TABS[(i + 1) % TABS.length] : e.key === 'ArrowLeft' ? TABS[(i + TABS.length - 1) % TABS.length]
      : e.key === 'Home' ? TABS[0] : e.key === 'End' ? TABS[TABS.length - 1] : null;
    if (next) { e.preventDefault(); select(next, true); }
  };
  const label: Record<Tab, string> = { usage: t('admin.tab.usage'), logs: t('admin.tab.logs'), sources: t('admin.tab.sources'), controls: t('admin.tab.controls') };

  return (
    <div>
      <h1 className="text-[22px] font-bold sm:text-[28px]">{t('admin.title')}</h1>
      <p className="mt-1 text-[14px] text-ink2">{t('admin.intro')}</p>
      <div role="tablist" aria-label={t('admin.tabs.label')} onKeyDown={onKey} className="-mx-4 mt-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:mx-0 sm:px-0">
        {TABS.map(k => (
          <button key={k} ref={el => { refs.current[k] = el; }} id={`admin-tab-${k}`} role="tab" type="button" aria-selected={tab === k} aria-controls={`admin-panel-${k}`} tabIndex={tab === k ? 0 : -1}
            onClick={() => select(k)}
            className={`min-h-11 shrink-0 rounded-full px-4 text-[14px] font-semibold ${tab === k ? 'bg-ink text-bg' : 'border border-input bg-surface text-ink hover:bg-neutral'}`}>
            {label[k]}
          </button>
        ))}
      </div>
      {TABS.map(k => (
        <div key={k} id={`admin-panel-${k}`} role="tabpanel" aria-labelledby={`admin-tab-${k}`} hidden={tab !== k} tabIndex={0} className="mt-4 focus-visible:rounded-2xl">
          {seen.has(k) && (k === 'usage' ? <AdminUsage api={api} /> : k === 'logs' ? <AdminLogs api={api} /> : k === 'sources' ? <AdminSources api={api} /> : <AdminControls api={api} />)}
        </div>
      ))}
    </div>
  );
}
