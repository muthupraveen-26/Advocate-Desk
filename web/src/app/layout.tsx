import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000'),
  title: 'ADVOCATE DESK — Your Complete Digital Law Office',
  description: 'Premium legal practice management software for advocates. Manage cases, clients, hearings, documents, and more.',
  applicationName: 'ADVOCATE DESK',
  keywords: 'advocate, legal, case management, law office, Tamil Nadu, court, petition',
  authors: [{ name: 'Advocate Desk' }],
  robots: 'index, follow',
  icons: {
    icon: [{ url: '/brand/advocate-desk-mark.svg', type: 'image/svg+xml' }],
    shortcut: '/brand/advocate-desk-mark.svg',
    apple: '/brand/advocate-desk-app-icon.svg',
  },
  manifest: '/manifest.webmanifest',
  openGraph: {
    title: 'ADVOCATE DESK — Your Complete Digital Law Office',
    description: 'Premium legal practice management ecosystem for advocates',
    type: 'website',
    images: ['/brand/advocate-desk-logo-inverse.svg'],
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" data-theme="dark">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700;800&family=Noto+Sans+Tamil:wght@300;400;500;600;700&family=Noto+Serif+Tamil:wght@400;500;600;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body suppressHydrationWarning={true}>
        {children}
      </body>
    </html>
  );
}
