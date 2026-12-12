import assert from 'node:assert/strict';
import { resolveTheme, THEME_SCRIPT } from '../src/lib/theme';
assert.equal(resolveTheme('light', true), 'light'); assert.equal(resolveTheme('dark', false), 'dark');
assert.equal(resolveTheme(null, true), 'dark'); assert.equal(resolveTheme(null, false), 'light');
assert.equal(resolveTheme('system', true), 'dark'); // old "Auto" value: follows the system until the user taps
assert.equal(resolveTheme('???', false), 'light');
// the inline script gives the same answer as resolveTheme
const run = (stored: string | null, prefersDark: boolean) => {
  const attrs: Record<string, string> = {}; const style: Record<string, string> = {};
  const g: any = { localStorage: { getItem: () => stored }, window: { matchMedia: () => ({ matches: prefersDark }) }, document: { documentElement: { setAttribute: (k: string, v: string) => { attrs[k] = v; }, style } } };
  new Function('localStorage', 'window', 'document', THEME_SCRIPT)(g.localStorage, g.window, g.document);
  return attrs['data-theme'];
};
for (const [s, p] of [['light', true], ['dark', false], [null, true], [null, false], ['system', true], ['system', false], ['x', true]] as const) assert.equal(run(s, p), resolveTheme(s, p), `${s}/${p}`);
assert.ok(!THEME_SCRIPT.includes("'system'"));
console.log('test-theme ok');
