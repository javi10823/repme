/** Theme rules: only Light / Dark are offered. A saved choice wins; with none, the system preference is read when the page loads and nothing is saved until the user taps a button. */
export type Theme = 'light' | 'dark';
export const THEME_KEY = 'repme-theme';
export function resolveTheme(stored: unknown, prefersDark: boolean): Theme {
  return stored === 'light' || stored === 'dark' ? stored : prefersDark ? 'dark' : 'light';
}
/** Inline script run before paint (no flash). Kept in step with resolveTheme by scripts/test-theme.ts. */
export const THEME_SCRIPT = `(function(){try{var m=localStorage.getItem('${THEME_KEY}');var d=m==='dark'||(m!=='light'&&window.matchMedia('(prefers-color-scheme: dark)').matches);var r=d?'dark':'light';var e=document.documentElement;e.setAttribute('data-theme',r);e.style.colorScheme=r}catch(x){}})()`;
