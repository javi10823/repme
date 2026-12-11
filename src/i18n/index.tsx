'use client';
import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { DEFAULT_LOCALE, LANG_COOKIE, type Locale } from './core';
import { translate, type T } from './translate';

export { translate, type T, type TParams } from './translate';

const Ctx = createContext<{ locale: Locale; setLocale: (l: Locale) => void }>({ locale: DEFAULT_LOCALE, setLocale: () => {} });

export function I18nProvider({ locale: initial, children }: { locale: Locale; children: React.ReactNode }) {
  const [locale, set] = useState<Locale>(initial);
  const setLocale = useCallback((l: Locale) => {
    set(l);
    document.cookie = `${LANG_COOKIE}=${l}; path=/; max-age=31536000; samesite=lax`;
    document.documentElement.lang = l;
  }, []);
  const v = useMemo(() => ({ locale, setLocale }), [locale, setLocale]);
  return <Ctx.Provider value={v}>{children}</Ctx.Provider>;
}

export function useI18n() {
  const { locale, setLocale } = useContext(Ctx);
  const t = useCallback<T>((key, params) => translate(locale, key, params), [locale]);
  return { t, locale, setLocale };
}
export const useT = () => useI18n().t;
