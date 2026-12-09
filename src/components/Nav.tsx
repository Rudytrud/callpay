'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Cross, Menu } from './Icons';
import { Logo } from './Logo';

const LINKS = [
  { href: '/#how-it-works', label: 'How It Works' },
  { href: '/#rewards', label: 'Rewards' },
  { href: '/app', label: 'Dashboard' },
  { href: '/#community', label: 'Community' },
];

/** Transparent over the valley; gains a dark translucent backing once the page moves. */
export function Nav() {
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <header
      className={`fixed inset-x-0 top-0 z-50 transition-[background-color,border-color,backdrop-filter] duration-300 ease-out ${
        scrolled || open ? 'border-b border-line bg-navy/75 backdrop-blur-md' : 'border-b border-transparent'
      }`}
    >
      <div className="mx-auto flex h-[72px] max-w-[1480px] items-center justify-between px-5 sm:px-8 lg:h-[88px] lg:px-14">
        <Link href="/" aria-label="CallPay home" className="shrink-0">
          <Logo />
        </Link>

        <nav aria-label="Main" className="hidden items-center gap-10 md:flex lg:gap-14">
          {LINKS.map((l) => (
            <Link key={l.href} href={l.href} className="text-[0.98rem] text-white/90 transition-colors duration-150 hover:text-green">
              {l.label}
            </Link>
          ))}
        </nav>

        <div className="flex items-center gap-2 md:hidden">
          <Link href="/app" className="btn btn-primary !min-h-[44px] !px-4 text-[0.92rem]">Launch App</Link>
          <button
            type="button"
            className="grid h-11 w-11 place-items-center rounded-full text-white"
            aria-expanded={open}
            aria-controls="mobile-menu"
            aria-label={open ? 'Close menu' : 'Open menu'}
            onClick={() => setOpen((v) => !v)}
          >
            {open ? <Cross size={22} /> : <Menu />}
          </button>
        </div>
      </div>

      {open && (
        <nav id="mobile-menu" aria-label="Main" className="border-t border-line px-5 pb-6 pt-2 md:hidden">
          {LINKS.map((l) => (
            <Link key={l.href} href={l.href} onClick={() => setOpen(false)} className="flex min-h-[52px] items-center border-b border-line text-lg text-white">
              {l.label}
            </Link>
          ))}
        </nav>
      )}
    </header>
  );
}
