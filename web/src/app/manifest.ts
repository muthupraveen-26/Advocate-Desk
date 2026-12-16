import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'ADVOCATE DESK',
    short_name: 'Advocate Desk',
    description: 'Premium legal practice management for advocates.',
    start_url: '/dashboard',
    display: 'standalone',
    background_color: '#0B1B2B',
    theme_color: '#0B1B2B',
    icons: [
      {
        src: '/brand/advocate-desk-app-icon.svg',
        sizes: 'any',
        type: 'image/svg+xml',
        purpose: 'any',
      },
      {
        src: '/brand/advocate-desk-mark.svg',
        sizes: '64x64',
        type: 'image/svg+xml',
        purpose: 'maskable',
      },
    ],
  };
}
