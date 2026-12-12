'use client';
import { useCallback, useEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';
import { useT } from '@/i18n';
import { resolveTheme, THEME_KEY as KEY, type Theme } from '@/lib/theme';

type Mode = Theme;
const EVT = 'repme-theme-change';
const MODES = [['light', 'theme.light', Sun], ['dark', 'theme.dark', Moon]] as const;

const readStored = (): string | null => { try { return localStorage.getItem(KEY); } catch { return null; } };
const current = (): Mode => resolveTheme(readStored(), window.matchMedia('(prefers-color-scheme: dark)').matches);
function apply(m: Mode) { const e = document.documentElement; e.setAttribute('data-theme', m); e.style.colorScheme = m; return m; }

/** Theme state shared across instances: localStorage + 'storage' (other tabs) + own CustomEvent (same tab). The system preference is read once at load; after a tap the choice is saved. */
function useTheme() {
  const [mode, setMode] = useState<Mode>('light');
  useEffect(() => {
    const sync = () => setMode(apply(current()));
    sync();
    const onKey = (e: StorageEvent) => { if (e.key === KEY || e.key === null) sync(); };
    window.addEventListener('storage', onKey); window.addEventListener(EVT, sync);
    return () => { window.removeEventListener('storage', onKey); window.removeEventListener(EVT, sync); };
  }, []);
  const set = useCallback((m: Mode) => {
    try { localStorage.setItem(KEY, m); } catch { /* storage blocked: still applies this session */ }
    setMode(apply(m)); window.dispatchEvent(new Event(EVT));
  }, []);
  return { mode, dark: mode === 'dark', set };
}

/** 'sidebar': 2-option radiogroup for the dark sidebar. 'icon': moon/sun toggle for the mobile top bar. */
export function ThemeSwitch({ variant }: { variant: 'sidebar' | 'icon' }) {
  const t = useT();
  const { mode, dark, set } = useTheme();
  if (variant === 'icon') {
    return (
      <button type="button" aria-pressed={dark} aria-label={t('theme.toggle')} title={t('theme.toggle')} onClick={() => set(dark ? 'light' : 'dark')}
        className="mr-1 flex h-11 w-11 items-center justify-center rounded-full text-white hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-mint">
        {dark ? <Sun size={18} aria-hidden /> : <Moon size={18} aria-hidden />}
      </button>
    );
  }
  const onKey = (e: React.KeyboardEvent, i: number) => {
    const d = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!d) return;
    e.preventDefault(); const n = MODES[(i + d + MODES.length) % MODES.length][0]; set(n);
    (e.currentTarget.parentElement?.querySelector(`[data-mode="${n}"]`) as HTMLElement | null)?.focus();
  };
  return (
    <div role="radiogroup" aria-label={t('theme.group')} className="mt-3 flex rounded-xl bg-white/10 p-1">
      {MODES.map(([m, k, Icon], i) => (
        <button key={m} type="button" role="radio" data-mode={m} aria-checked={mode === m} tabIndex={mode === m ? 0 : -1} onClick={() => set(m)} onKeyDown={e => onKey(e, i)}
          className={`flex min-h-11 flex-1 flex-col items-center justify-center gap-0.5 rounded-lg px-1 text-[11px] font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-mint ${mode === m ? 'bg-white/20 text-white' : 'text-onside hover:bg-white/10'}`}>
          <Icon size={15} aria-hidden />{t(k)}
        </button>
      ))}
    </div>
  );
}
