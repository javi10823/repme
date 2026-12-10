import './globals.css';
import type { Metadata, Viewport } from 'next';
export const metadata: Metadata = { title: 'RepMe — your personal AI representative', description: 'RepMe finds connections worth making and prepares a source-backed first message. It never sends anything.' };
export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: '#11382A' };
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
