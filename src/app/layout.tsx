import type { Metadata, Viewport } from 'next';
import { DM_Sans, JetBrains_Mono } from 'next/font/google';
import './globals.css';

const dmSans = DM_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-dm-sans',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-jetbrains-mono',
  display: 'swap',
});

const siteUrl = process.env.VERCEL_PROJECT_PRODUCTION_URL
  ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
  : process.env.VERCEL_URL
  ? `https://${process.env.VERCEL_URL}`
  : 'https://fairslot.vercel.app';

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: 'FairSlot — Friend Hangout & Fair Timezone Overlap',
  description:
    'Find the best time to hang out with friends across timezones—auto-grouping places that share a clock and rotating weekly times fairly when schedules split across continents. Zero database.',
  keywords: [
    'friend timezone planner',
    'hangout overlap finder',
    'fair timezone rotation',
    'timezone grouper',
    'discord hangout scheduler',
  ],
  openGraph: {
    title: 'FairSlot — Friend Hangout & Fair Timezone Overlap',
    description:
      'Auto-grouped timezones, DST drift alerts, fair multi-week rotations, and async squad polls.',
    type: 'website',
    images: [{ url: '/api/og', width: 1200, height: 630, alt: 'FairSlot Hangout Scheduler' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'FairSlot — Friend Hangout & Fair Timezone Overlap',
    description:
      'Find fair hangout times across timezones without spamming duplicate clocks.',
    images: ['/api/og'],
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f3f1ec' },
    { media: '(prefers-color-scheme: dark)', color: '#101216' },
  ],
};

const themeScript = `
(function() {
  try {
    var t = localStorage.getItem('fairslot:theme');
    if (t === 'dark' || t === 'light') {
      document.documentElement.setAttribute('data-theme', t);
    } else if (window.matchMedia('(prefers-color-scheme: dark)').matches) {
      document.documentElement.setAttribute('data-theme', 'dark');
    }
  } catch (e) {}
})();
`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${dmSans.variable} ${jetbrainsMono.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
