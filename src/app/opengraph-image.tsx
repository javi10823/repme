import { ImageResponse } from 'next/og';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';
export const alt = 'RepMe';
export default function Og() {
  return new ImageResponse(
    (<div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 48, background: '#11382A', color: '#B8EFD0' }}>
      <svg width="220" height="220" viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="#B8EFD0" /><path d="M9 20C9 10.5 23 10.5 23 20" fill="none" stroke="#11382A" strokeWidth="2.6" strokeLinecap="round" /><circle cx="9" cy="21.5" r="3.5" fill="#11382A" /><circle cx="23" cy="21.5" r="3.5" fill="#11382A" /></svg>
      <div style={{ display: 'flex', flexDirection: 'column' }}><div style={{ fontSize: 120, fontWeight: 700 }}>RepMe</div><div style={{ fontSize: 40, opacity: 0.85 }}>Tu representante personal con IA</div></div>
    </div>), size);
}
