'use client';
import { useT } from '@/i18n';

/** Loading placeholders shaped like the real screens (no "Loading…" text flash). Motion is off for reduced-motion users. */
const bar = 'rounded-lg bg-line/70 motion-safe:animate-pulse';

/** Content area: title, subtitle and a two-column queue/panel layout. */
export function ContentSkeleton() {
  const t = useT();
  return (
    <div role="status" aria-busy="true" aria-live="polite">
      <span className="sr-only">{t('shell.loading')}</span>
      <div aria-hidden="true">
        <div className={`${bar} h-9 w-56`} />
        <div className={`${bar} mt-3 h-4 w-72 max-w-full`} />
        <div className="mt-6 grid gap-4 lg:grid-cols-[minmax(0,320px)_minmax(0,1fr)]">
          <div className="space-y-3">
            <div className={`${bar} h-16 w-full rounded-2xl`} />
            <div className={`${bar} h-16 w-full rounded-2xl`} />
          </div>
          <div className="rounded-3xl border border-line bg-surface p-5">
            <div className="flex items-center gap-3">
              <div className={`${bar} h-12 w-12 rounded-full`} />
              <div className="flex-1 space-y-2"><div className={`${bar} h-5 w-48 max-w-full`} /><div className={`${bar} h-4 w-64 max-w-full`} /></div>
            </div>
            <div className={`${bar} mt-6 h-4 w-full`} />
            <div className={`${bar} mt-2 h-4 w-11/12`} />
            <div className={`${bar} mt-2 h-4 w-3/4`} />
            <div className={`${bar} mt-6 h-11 w-40 rounded-xl`} />
          </div>
        </div>
      </div>
    </div>
  );
}

/** Whole app shell (sidebar on desktop, top bar on mobile) with the content skeleton inside. */
export function ShellSkeleton() {
  return (
    <div className="min-h-dvh lg:flex">
      <aside className="hidden w-52 shrink-0 flex-col bg-side p-4 lg:sticky lg:top-0 lg:flex lg:h-dvh" aria-hidden="true">
        <div className="flex items-center gap-2"><span className="flex h-8 w-8 items-center justify-center rounded-lg bg-mint font-bold text-onmint">R</span><span className="font-bold text-white">RepMe</span></div>
        <div className="mt-6 space-y-2">{[0, 1, 2, 3].map(i => <div key={i} className="h-11 rounded-xl bg-white/10 motion-safe:animate-pulse" />)}</div>
      </aside>
      <div className="min-w-0 flex-1">
        <div className="flex items-center bg-side px-4 pb-3 pt-[max(12px,env(safe-area-inset-top))] text-white lg:hidden" aria-hidden="true">
          <div className="flex items-center gap-2 font-bold"><span className="flex h-7 w-7 items-center justify-center rounded-lg bg-mint text-onmint">R</span> RepMe</div>
        </div>
        <main className="mx-auto w-full max-w-[1180px] p-4 sm:px-6 sm:pt-6"><ContentSkeleton /></main>
      </div>
    </div>
  );
}
