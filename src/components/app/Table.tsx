import Link from 'next/link';
import type { DataStatus } from '@/lib/data';

export function Pager({ base, page, pages }: { base: string; page: number; pages: number }) {
  if (pages <= 1) return null;
  const link = (n: number, label: string, disabled: boolean) =>
    disabled ? (
      <span className="flex min-h-[44px] items-center rounded-full border border-line px-5 text-muted/50">{label}</span>
    ) : (
      <Link href={`${base}?page=${n}`} className="flex min-h-[44px] items-center rounded-full border border-line px-5 text-white hover:border-white/40">{label}</Link>
    );
  return (
    <nav aria-label="Pages" className="mt-6 flex items-center justify-between gap-4 text-[0.95rem]">
      {link(page - 1, 'Previous', page <= 1)}
      <span className="tabular text-muted">Page {page} of {pages}</span>
      {link(page + 1, 'Next', page >= pages)}
    </nav>
  );
}

/** One message per state: what happened, and what will change it. */
export function EmptyState({ status, empty, prelaunch }: { status: DataStatus; empty: string; prelaunch: string }) {
  const text =
    status === 'unavailable'
      ? 'This list could not be loaded because the database did not respond. Reload the page to try again.'
      : status === 'prelaunch'
        ? prelaunch
        : empty;
  return (
    <div role="status" className="rounded-xl border border-line bg-charcoal px-6 py-14 text-center">
      <p className="mx-auto max-w-[52ch] text-[1.05rem] leading-relaxed text-muted">{text}</p>
    </div>
  );
}

export function DevBanner({ status }: { status: DataStatus }) {
  if (status !== 'dev') return null;
  return (
    <p role="status" className="mb-5 rounded-lg border border-[#d9a441]/40 bg-charcoal px-4 py-3 text-[0.95rem] text-[#f0cf8a]">
      Development data from a test environment. Not real callers and not real payouts.
    </p>
  );
}
