import './globals.css';
import { cookies, headers } from 'next/headers';
import type { Metadata, Viewport } from 'next';
import { LANG_COOKIE, pickLocale, type Locale } from '@/i18n/core';
import { translate } from '@/i18n/translate';
import { I18nProvider } from '@/i18n';
import { THEME_SCRIPT } from '@/lib/theme';


async function currentLocale(): Promise<Locale> {
  return pickLocale((await cookies()).get(LANG_COOKIE)?.value, (await headers()).get('accept-language'));
}
export async function generateMetadata(): Promise<Metadata> {
  const l = await currentLocale();
  return { title: translate(l, 'meta.title'), description: translate(l, 'meta.description') };
}
export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: [{ media: '(prefers-color-scheme: light)', color: '#11382A' }, { media: '(prefers-color-scheme: dark)', color: '#0B0C0E' }] };
export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const locale = await currentLocale();
  return <html lang={locale} suppressHydrationWarning><head><script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} /></head><body><I18nProvider locale={locale}>{children}</I18nProvider></body></html>;
}
