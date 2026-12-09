import type { Metadata } from 'next';
import Link from 'next/link';
import { Calculator } from '@/components/app/Calculator';
import { EligibilityChecker } from '@/components/app/EligibilityChecker';
import { Stats, StatusNote } from '@/components/app/Stats';
import { ArrowRight } from '@/components/Icons';
import { getOverview } from '@/lib/data';
import { site } from '@/lib/site';

export const metadata: Metadata = { title: 'Dashboard' };
export const revalidate = 20;

export default async function Dashboard() {
  const overview = await getOverview();
  return (
    <div className="space-y-16 sm:space-y-20">
      <section aria-labelledby="overview-title">
        <h1 id="overview-title" className="text-[clamp(2rem,4.5vw,3rem)] font-semibold tracking-[-0.03em]">Rewards dashboard</h1>
        <p className="mt-3 max-w-[60ch] text-[1.05rem] leading-relaxed text-muted">
          Creator fees from ${site.ticker}, shared with eligible callers every {site.roundMinutes} minutes.
        </p>
        <div className="mt-8 space-y-5">
          <StatusNote overview={overview} />
          <Stats overview={overview} />
        </div>
        <div className="mt-6 flex flex-wrap gap-x-8 gap-y-3 text-[0.98rem]">
          <Link href="/app/leaderboard" className="inline-flex min-h-[44px] items-center gap-2 text-white hover:text-green">Caller leaderboard <ArrowRight size={16} /></Link>
          <Link href="/app/payouts" className="inline-flex min-h-[44px] items-center gap-2 text-white hover:text-green">Payment history <ArrowRight size={16} /></Link>
        </div>
      </section>

      <section aria-labelledby="check-title" className="grid gap-8 lg:grid-cols-[0.8fr_1.2fr]">
        <div>
          <h2 id="check-title" className="text-[1.75rem] font-semibold tracking-[-0.02em]">Check a wallet</h2>
          <p className="mt-3 max-w-[44ch] leading-relaxed text-muted">
            See whether a wallet qualifies for the current round, and if not, exactly which rule it misses.
          </p>
        </div>
        <EligibilityChecker />
      </section>

      <section aria-labelledby="calc-title">
        <h2 id="calc-title" className="text-[1.75rem] font-semibold tracking-[-0.02em]">Estimate a share</h2>
        <p className="mb-8 mt-3 max-w-[60ch] leading-relaxed text-muted">
          Your share of a round is your eligible views divided by everyone’s eligible views, applied to the callers’ pool.
        </p>
        <Calculator poolLamports={overview.poolLamports} totalViews={overview.eligibleViews} />
      </section>
    </div>
  );
}
