import type { MetadataRoute } from 'next';
export default function manifest(): MetadataRoute.Manifest {
  return { name: 'RepMe', short_name: 'RepMe', description: 'Tu representante personal con IA', start_url: '/', display: 'standalone', background_color: '#0B0C0E', theme_color: '#11382A',
    icons: [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml' }, { src: '/apple-icon', sizes: '180x180', type: 'image/png' }] };
}
