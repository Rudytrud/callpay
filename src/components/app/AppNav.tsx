'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Logo } from '../Logo';

const TABS = [
  { href: '/app', label: 'Dashboard' },
  { href: '/app/leaderboard', label: 'Leaderboard' },
  { href: '/app/payouts', label: 'Payouts' },
  { href: '/app/launch', label: 'Launch' },
  { href: '/rules', label: 'Rules' },
];

export function AppNav() {
  const path = usePathname();
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-navy/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-[1320px] flex-col px-5 sm:px-8 md:h-[72px] md:flex-row md:items-center md:justify-between">
        <Link href="/" aria-label="CallPay home" className="flex h-[60px] items-center md:h-auto"><Logo size={30} /></Link>
        <nav aria-label="App" className="-mx-5 flex gap-1 overflow-x-auto px-5 pb-2 md:mx-0 md:px-0 md:pb-0">
          {TABS.map((t) => {
            const current = t.href === '/app' ? path === '/app' : path.startsWith(t.href);
            return (
              <Link
                key={t.href}
                href={t.href}
                aria-current={current ? 'page' : undefined}
                className={`flex min-h-[44px] shrink-0 items-center rounded-full px-4 text-[0.95rem] transition-colors duration-150 ${
                  current ? 'bg-white/10 text-white' : 'text-muted hover:text-white'
                }`}
              >
                {t.label}
              </Link>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
