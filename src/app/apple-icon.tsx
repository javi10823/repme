import { ImageResponse } from 'next/og';
export const size = { width: 180, height: 180 };
export const contentType = 'image/png';
export default function AppleIcon() {
  return new ImageResponse(
    (<div style={{ width: '100%', height: '100%', display: 'flex', background: '#11382A' }}>
      <svg width="180" height="180" viewBox="0 0 32 32"><path d="M9 20C9 10.5 23 10.5 23 20" fill="none" stroke="#B8EFD0" strokeWidth="2.6" strokeLinecap="round" /><circle cx="9" cy="21.5" r="3.5" fill="#B8EFD0" /><circle cx="23" cy="21.5" r="3.5" fill="#B8EFD0" /></svg>
    </div>), size);
}
