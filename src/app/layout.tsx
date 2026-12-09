import type { Metadata, Viewport } from 'next';
import { GeistSans } from 'geist/font/sans';
import { GeistMono } from 'geist/font/mono';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'CallPay — Every call counts', template: '%s — CallPay' },
  description: 'A reward layer for Pump.fun callers. Hold, call, and earn a share of creator fees from eligible callouts.',
  icons: { icon: '/icon.svg' },
};

export const viewport: Viewport = { themeColor: '#07121E', width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${GeistSans.variable} ${GeistMono.variable}`}>
      <body className="font-sans">
        <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-full focus:bg-green focus:px-4 focus:py-2 focus:text-navy">
          Skip to content
        </a>
        {children}
      </body>
    </html>
  );
}
