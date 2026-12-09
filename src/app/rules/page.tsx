import type { Metadata } from 'next';
import { AppNav } from '@/components/app/AppNav';
import { Footer } from '@/components/Footer';
import { callerPercent, opsPercent, site } from '@/lib/site';

export const metadata: Metadata = { title: 'Rules' };

const min = site.minHolding.toLocaleString('en-US');
const cap = site.maxSupplyBps / 100;

export default function Rules() {
  return (
    <>
      <AppNav />
      <main id="main" className="mx-auto max-w-[860px] px-5 pb-24 pt-10 sm:px-8 sm:pt-14">
        <h1 className="text-[clamp(2.2rem,5vw,3.5rem)] font-semibold leading-[1.02] tracking-[-0.03em]">Eligibility and reward rules</h1>
        <p className="mt-5 max-w-[62ch] text-[1.12rem] leading-relaxed text-muted">
          These are the rules the reward engine applies, written the way the engine applies them. They describe the planned launch settings and only take effect once the engine is live.
        </p>

        <Section title="Who is eligible in a round">
          <Rule k="Hold the minimum">Your wallet holds at least {min} ${site.ticker} for the entire round. Buying more during the round is fine.</Rule>
          <Rule k="Sell or send nothing">If any amount of ${site.ticker} leaves the wallet during a round, by sale or transfer, the wallet earns nothing for that round. It can qualify again in the next one.</Rule>
          <Rule k="Have a callout">The same wallet has published a callout for the token on Pump.fun.</Rule>
          <Rule k="Complete a full round first">A newly detected callout starts counting from the next round that begins after it was first seen. A callout made mid-round is not paid for that round.</Rule>
          <Rule k={`Stay under ${cap}% of supply`}>Wallets holding {cap}% of the total supply or more are excluded.</Rule>
        </Section>

        <Section title="How a round is paid">
          <Rule k={`Every ${site.roundMinutes} minutes`}>Rounds are fixed {site.roundMinutes}-minute windows. When one closes, eligibility is decided for that window and the creator rewards available are claimed.</Rule>
          <Rule k={`${callerPercent}% to callers`}>{callerPercent}% of the SOL claimed goes into the callers’ pool. {opsPercent}% goes to platform operations, which includes the transaction fees for claiming and paying.</Rule>
          <Rule k="Weighted by views">Your payment is the callers’ pool multiplied by your eligible callout views, divided by all eligible callout views. Trading results and follower counts are not used.</Rule>
        </Section>

        <div className="mt-8 rounded-xl border border-line bg-charcoal p-6 sm:p-8">
          <p className="text-[0.95rem] text-muted">Worked example</p>
          <p className="mt-3 max-w-[62ch] text-[1.05rem] leading-relaxed text-white">
            10 SOL is claimed. 9 SOL goes to the callers’ pool and 1 SOL to operations. A caller with 10% of the eligible views receives 0.9 SOL.
          </p>
        </div>

        <Section title="The details">
          <Rule k="Rounding">Amounts are calculated in lamports with whole-number arithmetic and always rounded down. The few lamports left over are added to the next round’s pool.</Rule>
          <Rule k="Minimum payout">A share smaller than the minimum payout is not sent, because the transaction would cost more than it delivers. It returns to the pool for the next round.</Rule>
          <Rule k="Several callouts, one wallet">Views from all of a wallet’s eligible callouts are added together and the wallet is paid once per round.</Rule>
          <Rule k="Failed transfers">A payment that fails is retried. If it still cannot be delivered, the amount returns to the pool for the next round. A payment is never sent twice.</Rule>
          <Rule k="Rounds with no eligible callers">Nothing is claimed. The creator rewards stay where they are and are shared in the next round that has eligible callers.</Rule>
          <Rule k="Missing data">If callout views or holdings cannot be verified, the engine pauses and pays nothing rather than estimating.</Rule>
        </Section>

        <Section title="Fair play and disclosure">
          <Rule k="Callers are compensated">Anyone posting a callout for this token may be paid for it through CallPay. Treat callouts as paid promotion.</Rule>
          <Rule k="Artificial engagement">View counts are monitored for sudden spikes, decreases and conflicting attribution. Flagged activity can be held for review and excluded.</Rule>
          <Rule k="No guarantee">Rewards depend on creator fees from trading and can be zero. Nothing here is financial advice or a promise of earnings.</Rule>
          <Rule k="Independence">CallPay is an independent project, not affiliated with or endorsed by Pump.fun, and separate from Pump.fun’s own Callout Rewards.</Rule>
        </Section>
      </main>
      <Footer />
    </>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-14">
      <h2 className="text-[1.6rem] font-semibold tracking-[-0.02em]">{title}</h2>
      <dl className="mt-5 border-t border-line">{children}</dl>
    </section>
  );
}

function Rule({ k, children }: { k: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-x-8 gap-y-1 border-b border-line py-4 sm:grid-cols-[230px_1fr]">
      <dt className="font-medium text-white">{k}</dt>
      <dd className="max-w-[60ch] leading-relaxed text-muted">{children}</dd>
    </div>
  );
}
