'use client';
import { useI18n } from '@/i18n';
import { LOCALES, LOCALE_NAME } from '@/i18n/core';

/** Compact language switcher (ES | EN). `dark` for the dark sidebar/landing backgrounds. */
export function LangSwitch({ className = '' }: { className?: string }) {
  const { locale, setLocale } = useI18n();
  return (
    <div role="group" aria-label="Language / Idioma" className={`inline-flex overflow-hidden rounded-full border border-white/25 text-[12px] font-bold ${className}`}>
      {LOCALES.map(l => (
        <button key={l} type="button" lang={l} title={LOCALE_NAME[l]} aria-pressed={locale === l} onClick={() => setLocale(l)}
          className={`min-h-9 min-w-10 px-2.5 uppercase ${locale === l ? 'bg-white/20 text-white' : 'text-white/60 hover:text-white'}`}>{l}</button>
      ))}
    </div>
  );
}
