import Link from 'next/link';
import { Stats, StatusNote } from '@/components/app/Stats';
import { Footer } from '@/components/Footer';
import { ArrowRight } from '@/components/Icons';
import { Journey } from '@/components/landing/Journey';
import { Nav } from '@/components/Nav';
import { getOverview } from '@/lib/data';
import { callerPercent, opsPercent, site } from '@/lib/site';

export const revalidate = 30;

const FAQ = [
  {
    q: 'Does CallPay replace Pump.fun’s own callout rewards?',
    a: 'No. Pump.fun’s Callout Rewards carry on exactly as before. CallPay is a separate, additional payment funded by this token’s creator fees.',
  },
  {
    q: 'What do I need to be paid?',
    a: `Hold at least ${site.minHolding.toLocaleString('en-US')} $${site.ticker} for a whole round without selling or sending any, publish a callout for the token on Pump.fun from the same wallet, and hold less than ${site.maxSupplyBps / 100}% of the supply.`,
  },
  {
    q: 'How is my share worked out?',
    a: `Each round, ${callerPercent}% of the creator rewards claimed is split between eligible callers by callout views. ${opsPercent}% covers transaction fees and running the platform. If you have a tenth of the eligible views, you receive a tenth of the callers’ pool.`,
  },
  {
    q: 'Is a payout guaranteed?',
    a: 'No. Rewards come from creator fees, which depend on trading. A round with no fees, or with no eligible callers, pays nothing.',
  },
  {
    q: 'Are callers paid to post?',
    a: 'Yes, that is the point of the platform, and it means every callout for this token should be read as paid promotion rather than independent advice.',
  },
];

export default async function Home() {
  const overview = await getOverview();
  return (
    <>
      <Nav />
      <main id="main">
        <Journey live={overview.status === 'live'} />

        <section id="dashboard" className="relative z-10 -mt-[45svh] pb-24 pt-4 sm:pb-32" aria-labelledby="dash-title">
          <div className="mx-auto max-w-[1480px] px-5 sm:px-8 lg:px-14">
            <div className="flex flex-wrap items-end justify-between gap-6">
              <div>
                <h2 id="dash-title" className="text-[clamp(2.2rem,5vw,3.75rem)] font-semibold leading-[1.02] tracking-[-0.03em]">The dashboard</h2>
                <p className="mt-4 max-w-[52ch] text-[1.1rem] leading-relaxed text-muted">
                  Check a wallet, see who is eligible, estimate a share and follow every payment to its transaction. No wallet connection needed to look.
                </p>
              </div>
              <Link href="/app" className="btn btn-primary">Launch App <ArrowRight /></Link>
            </div>
            <div className="mt-10 space-y-5">
              <StatusNote overview={overview} />
              <Stats overview={overview} />
            </div>
          </div>
        </section>

        <section className="border-t border-line bg-charcoal py-20 sm:py-28" aria-labelledby="faq-title">
          <div className="mx-auto grid max-w-[1480px] gap-10 px-5 sm:px-8 lg:grid-cols-[0.8fr_1.2fr] lg:px-14">
            <h2 id="faq-title" className="text-[clamp(2rem,4vw,3rem)] font-semibold leading-[1.05] tracking-[-0.03em]">Questions</h2>
            <div className="border-t border-line">
              {FAQ.map((f) => (
                <details key={f.q} className="group border-b border-line">
                  <summary className="flex min-h-[64px] cursor-pointer list-none items-center justify-between gap-6 py-4 text-[1.12rem] font-medium text-white [&::-webkit-details-marker]:hidden">
                    {f.q}
                    <span aria-hidden="true" className="relative h-4 w-4 shrink-0 text-green before:absolute before:left-0 before:top-1/2 before:h-px before:w-4 before:bg-current after:absolute after:left-1/2 after:top-0 after:h-4 after:w-px after:bg-current after:transition-transform after:duration-200 group-open:after:scale-y-0" />
                  </summary>
                  <p className="max-w-[66ch] pb-6 text-[1.02rem] leading-relaxed text-muted">{f.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
