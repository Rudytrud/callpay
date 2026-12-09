import type { Overview } from '@/lib/data';
import { formatCount, formatDateTime, formatSol } from '@/lib/format';
import { site } from '@/lib/site';

/** The six headline figures. Before launch every one of them is a real zero, not a placeholder number. */
export function Stats({ overview }: { overview: Overview }) {
  const waiting = overview.status === 'prelaunch' || overview.status === 'unavailable';
  const items = [
    { label: 'SOL distributed', value: formatSol(overview.totalDistributedLamports), unit: 'SOL' },
    { label: 'Reward pool now', value: formatSol(overview.poolLamports), unit: 'SOL' },
    { label: 'Eligible callers', value: formatCount(overview.eligibleCallers) },
    { label: 'Eligible callout views', value: formatCount(overview.eligibleViews) },
    { label: 'Next payout', value: overview.nextPayoutAt ? formatDateTime(overview.nextPayoutAt) : waiting ? 'After launch' : 'Paused', small: true },
    { label: 'Completed distributions', value: formatCount(overview.completedDistributions) },
  ];
  return (
    <dl className="grid grid-cols-2 border-l border-t border-line lg:grid-cols-3">
      {items.map((s) => (
        <div key={s.label} className="border-b border-r border-line px-5 py-6 sm:px-7 sm:py-8">
          <dt className="text-[0.92rem] text-muted">{s.label}</dt>
          <dd className={`tabular mt-3 font-medium tracking-[-0.02em] text-white ${s.small ? 'text-[1.25rem] sm:text-[1.5rem]' : 'text-[1.9rem] sm:text-[2.5rem]'}`}>
            {s.value}
            {s.unit && <span className="ml-2 text-[0.45em] font-normal text-muted">{s.unit}</span>}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function StatusNote({ overview }: { overview: Overview }) {
  const text =
    overview.status === 'prelaunch'
      ? `$${site.ticker} has not launched yet. Figures stay at zero until the reward engine starts its first round.`
      : overview.status === 'unavailable'
        ? 'The dashboard could not reach its database. Figures shown are not current; try again shortly.'
        : overview.status === 'dev'
          ? 'Development data. These figures come from a test environment and do not represent real payouts.'
          : overview.pausedReason
            ? `Distributions are paused: ${overview.pausedReason}`
            : null;
  if (!text) return null;
  const tone = overview.status === 'dev' || overview.status === 'unavailable' || overview.pausedReason ? 'border-[#d9a441]/40 text-[#f0cf8a]' : 'border-line text-muted';
  return <p role="status" className={`rounded-lg border bg-charcoal px-4 py-3 text-[0.95rem] leading-relaxed ${tone}`}>{text}</p>;
}
