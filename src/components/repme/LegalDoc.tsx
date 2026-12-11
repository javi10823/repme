import Link from 'next/link';
import { cookies, headers } from 'next/headers';
import { LANG_COOKIE, pickLocale } from '@/i18n/core';
import { translate } from '@/i18n/translate';

type Section = { n: number; p?: number; l?: number };

/** Server-rendered legal page: one scrollable screen, real h1/h2, text from the i18n dictionaries. */
export async function LegalDoc({ doc, sections }: { doc: 'terms' | 'privacy'; sections: Section[] }) {
  const locale = pickLocale((await cookies()).get(LANG_COOKIE)?.value, (await headers()).get('accept-language'));
  const t = (k: string, params?: Record<string, string>) => translate(locale, k, params);
  const email = process.env.NEXT_PUBLIC_CONTACT_EMAIL;
  const base = `legal.${doc}`;
  return (
    <div lang={locale} className="min-h-dvh bg-[#07130f] text-white">
      <main className="mx-auto max-w-2xl px-5 pb-20 pt-8">
        <Link href="/" className="inline-flex min-h-11 items-center text-[14px] font-semibold text-emerald-300 underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-300">← {t('legal.back')}</Link>
        <h1 className="mt-4 text-[32px] font-extrabold leading-tight tracking-tight">{t(`${base}.title`)}</h1>
        <p className="mt-2 inline-block rounded-full border border-amber-200/40 bg-amber-200/10 px-3 py-1 text-[12px] font-semibold text-amber-200">{t('legal.beta')}</p>
        <p className="mt-5 text-[16px] leading-relaxed text-white/80">{t(`${base}.intro`)}</p>
        {sections.map(({ n, p = 0, l = 0 }) => {
          const s = `${base}.s${n}`;
          const isContact = doc === 'terms' && n === 9;
          if (isContact && !email) return null;
          return (
            <section key={n} className="mt-8">
              <h2 className="text-[20px] font-bold text-emerald-200">{t(`${s}.h`)}</h2>
              {Array.from({ length: p }, (_, i) => <p key={i} className="mt-3 text-[15px] leading-relaxed text-white/80">{t(`${s}.p${i + 1}`, { email: email ?? '' })}</p>)}
              {l > 0 && <ul className="mt-3 list-disc space-y-2 pl-5 text-[15px] leading-relaxed text-white/80">{Array.from({ length: l }, (_, i) => <li key={i}>{t(`${s}.l${i + 1}`)}</li>)}</ul>}
              {doc === 'privacy' && n === 7 && email && <p className="mt-3 text-[15px] leading-relaxed text-white/80">{t(`${s}.contact`, { email })}</p>}
            </section>
          );
        })}
      </main>
    </div>
  );
}
