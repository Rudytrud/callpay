import type { Metadata } from 'next';
import { DevBanner, EmptyState, Pager } from '@/components/app/Table';
import { External } from '@/components/Icons';
import { REASON_TEXT } from '@/engine/eligibility';
import type { IneligibleReason } from '@/engine/types';
import { getLeaderboard } from '@/lib/data';
import { formatCount, formatPercentBps, formatSol, shortAddress } from '@/lib/format';
import { solscanAccount } from '@/lib/site';

export const metadata: Metadata = { title: 'Leaderboard' };
export const revalidate = 20;

export default async function Leaderboard({ searchParams }: { searchParams: { page?: string } }) {
  const data = await getLeaderboard(Number(searchParams.page) || 1);
  return (
    <section aria-labelledby="lb-title">
      <h1 id="lb-title" className="text-[clamp(2rem,4.5vw,3rem)] font-semibold tracking-[-0.03em]">Caller leaderboard</h1>
      <p className="mb-8 mt-3 max-w-[62ch] text-[1.05rem] leading-relaxed text-muted">
        Callers ranked by eligible callout views, as counted when the last round closed. The share shown is an estimate for the next payout.
      </p>
      <DevBanner status={data.status} />
      {data.rows.length === 0 ? (
        <EmptyState
          status={data.status}
          prelaunch="No callers yet. The leaderboard fills in once the token has launched and the first round has closed."
          empty="No callouts were being tracked when the last round closed. Publish a callout on Pump.fun while holding the minimum to appear here."
        />
      ) : (
        <>
          {/* Table from md up */}
          <div className="hidden overflow-x-auto rounded-xl border border-line md:block">
            <table className="w-full text-left text-[0.95rem]">
              <thead className="bg-charcoal text-muted">
                <tr>
                  {['Rank', 'Caller', 'Views', 'Status', 'Next payout share', 'Earned', 'Callout'].map((h, i) => (
                    <th key={h} scope="col" className={`px-5 py-3.5 font-normal ${i >= 2 && i !== 3 && i !== 6 ? 'text-right' : ''}`}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="tabular">
                {data.rows.map((r) => (
                  <tr key={r.wallet} className="border-t border-line">
                    <td className="px-5 py-4 text-muted">{r.rank}</td>
                    <td className="px-5 py-4">
                      {r.username && <span className="mr-2 text-white">{r.username}</span>}
                      <a href={solscanAccount(r.wallet)} target="_blank" rel="noreferrer" className="font-mono text-[0.88rem] text-muted hover:text-white" title={r.wallet}>{shortAddress(r.wallet)}</a>
                    </td>
                    <td className="px-5 py-4 text-right text-white">{formatCount(r.views)}</td>
                    <td className="px-5 py-4"><Status eligible={r.eligible} reasons={r.reasons} /></td>
                    <td className="px-5 py-4 text-right text-white">{r.eligible ? formatPercentBps(r.shareBps) : '—'}</td>
                    <td className="px-5 py-4 text-right text-white">{formatSol(r.earnedLamports)} <span className="text-muted">SOL</span></td>
                    <td className="px-5 py-4">
                      {r.calloutUrl ? (
                        <a href={r.calloutUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-white hover:text-green">View <External /></a>
                      ) : (
                        <span className="text-muted">Unavailable</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Stacked rows on phones */}
          <ol className="space-y-3 md:hidden">
            {data.rows.map((r) => (
              <li key={r.wallet} className="rounded-xl border border-line bg-charcoal p-4">
                <div className="flex items-baseline justify-between gap-3">
                  <p className="min-w-0 truncate text-white">
                    <span className="tabular mr-2 text-muted">{r.rank}</span>
                    {r.username ?? <span className="font-mono text-[0.9rem]">{shortAddress(r.wallet)}</span>}
                  </p>
                  <p className="tabular shrink-0 text-white">{formatCount(r.views)} <span className="text-muted">views</span></p>
                </div>
                <dl className="tabular mt-3 grid grid-cols-2 gap-y-2 text-[0.92rem]">
                  <dt className="text-muted">Next payout share</dt><dd className="text-right text-white">{r.eligible ? formatPercentBps(r.shareBps) : '—'}</dd>
                  <dt className="text-muted">Earned</dt><dd className="text-right text-white">{formatSol(r.earnedLamports)} SOL</dd>
                </dl>
                <div className="mt-3 flex items-center justify-between gap-3">
                  <Status eligible={r.eligible} reasons={r.reasons} />
                  {r.calloutUrl && <a href={r.calloutUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-[44px] items-center gap-1.5 text-white">Callout <External /></a>}
                </div>
              </li>
            ))}
          </ol>
          <Pager base="/app/leaderboard" page={data.page} pages={data.pages} />
          <p className="mt-6 text-[0.88rem] text-muted">Callout and view data from pump.fun. CallPay is not affiliated with or endorsed by Pump.fun.</p>
        </>
      )}
    </section>
  );
}

function Status({ eligible, reasons }: { eligible: boolean; reasons: string[] }) {
  if (eligible) return <span className="inline-flex items-center gap-2 text-green"><span className="h-1.5 w-1.5 rounded-full bg-green" />Eligible</span>;
  const why = reasons.map((r) => REASON_TEXT[r as IneligibleReason]).filter(Boolean).join(' ');
  return <span className="text-muted" title={why}>Not eligible{why ? <span className="sr-only">: {why}</span> : null}</span>;
}
