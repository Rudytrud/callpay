import Link from 'next/link';
import { Logo } from './Logo';
import { site } from '@/lib/site';

export function Footer() {
  const community = [
    site.xUrl && { href: site.xUrl, label: 'X' },
    site.telegramUrl && { href: site.telegramUrl, label: 'Telegram' },
  ].filter(Boolean) as { href: string; label: string }[];

  return (
    <footer id="community" className="border-t border-line bg-navy">
      <div className="mx-auto grid max-w-[1480px] gap-12 px-5 py-16 sm:px-8 md:grid-cols-[1.4fr_1fr_1fr] lg:px-14">
        <div>
          <Logo />
          <p className="mt-5 max-w-[46ch] text-[0.95rem] leading-relaxed text-muted">
            CallPay pays callers. Anyone whose callout appears here may be receiving SOL for it, so treat every callout as paid promotion and do your own research.
          </p>
          <p className="mt-3 max-w-[46ch] text-[0.95rem] leading-relaxed text-muted">
            Independent project. Not affiliated with Pump.fun or with any other callout rewards site. Rewards depend on creator fees and can be zero.
          </p>
        </div>
        <div>
          <h2 className="text-sm font-medium text-white">Platform</h2>
          <ul className="mt-4 space-y-3 text-[0.95rem] text-muted">
            <li><Link className="hover:text-white" href="/app">Dashboard</Link></li>
            <li><Link className="hover:text-white" href="/app/leaderboard">Leaderboard</Link></li>
            <li><Link className="hover:text-white" href="/app/payouts">Payouts</Link></li>
            <li><Link className="hover:text-white" href="/rules">Rules</Link></li>
          </ul>
        </div>
        <div>
          <h2 className="text-sm font-medium text-white">Community</h2>
          {community.length ? (
            <ul className="mt-4 space-y-3 text-[0.95rem] text-muted">
              {community.map((c) => (
                <li key={c.href}><a className="hover:text-white" href={c.href} target="_blank" rel="noreferrer">{c.label}</a></li>
              ))}
            </ul>
          ) : (
            <p className="mt-4 text-[0.95rem] leading-relaxed text-muted">Community links are published here at launch.</p>
          )}
        </div>
      </div>
    </footer>
  );
}
