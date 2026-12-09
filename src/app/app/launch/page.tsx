import type { Metadata } from 'next';
import { site } from '@/lib/site';

export const metadata: Metadata = { title: 'Launch' };

const FIELDS = [
  'Token name and ticker', 'Token image', 'Description', 'Website and social links',
  'Creator fee configuration', 'Caller reward eligibility settings', 'Launch transaction', 'A reward dashboard for each token',
];

export default function Launch() {
  return (
    <section aria-labelledby="launch-title" className="max-w-[860px]">
      <h1 id="launch-title" className="text-[clamp(2rem,4.5vw,3rem)] font-semibold tracking-[-0.03em]">Launchpad</h1>
      <p role="status" className="mt-6 rounded-lg border border-[#d9a441]/40 bg-charcoal px-4 py-3 text-[0.98rem] leading-relaxed text-[#f0cf8a]">
        Not open yet. Launches stay switched off until token creation and fee routing have been tested end to end. Nothing on this page creates a token or moves funds.
      </p>
      <p className="mt-8 max-w-[62ch] text-[1.08rem] leading-relaxed text-muted">
        The launchpad will let any Pump.fun token use the same caller rewards as ${site.ticker}: holders who publish callouts share the token’s creator fees.
      </p>

      <h2 className="mt-12 text-[1.5rem] font-semibold tracking-[-0.02em]">Proposed split for launched tokens</h2>
      <dl className="mt-5 grid max-w-[520px] grid-cols-[auto_1fr] gap-x-6 gap-y-3 text-[1.05rem]">
        <dt className="tabular font-medium text-green">90%</dt><dd className="text-white">of applicable creator rewards to eligible callers</dd>
        <dt className="tabular font-medium text-white">10%</dt><dd className="text-white">toward ${site.ticker} buybacks and burns</dd>
      </dl>
      <p className="mt-4 max-w-[62ch] text-[0.95rem] leading-relaxed text-muted">
        This is a proposal. It is not enforced by any program today, and it will only be described as enforced once the routing exists on chain and has been verified.
      </p>

      <h2 className="mt-12 text-[1.5rem] font-semibold tracking-[-0.02em]">What a launch will ask for</h2>
      <ul className="mt-5 grid gap-x-10 border-t border-line sm:grid-cols-2">
        {FIELDS.map((f) => (
          <li key={f} className="border-b border-line py-3.5 text-white">{f}</li>
        ))}
      </ul>
    </section>
  );
}
