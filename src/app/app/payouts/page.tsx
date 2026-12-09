import type { Metadata } from 'next';
import { DevBanner, EmptyState, Pager } from '@/components/app/Table';
import { External } from '@/components/Icons';
import { getPayouts } from '@/lib/data';
import { formatCount, formatDateTime, formatSol, shortAddress } from '@/lib/format';
import { solscanAccount, solscanTx } from '@/lib/site';

export const metadata: Metadata = { title: 'Payouts' };
export const revalidate = 20;

export default async function Payouts({ searchParams }: { searchParams: { page?: string } }) {
  const data = await getPayouts(Number(searchParams.page) || 1);
  return (
    <section aria-labelledby="pay-title">
      <h1 id="pay-title" className="text-[clamp(2rem,4.5vw,3rem)] font-semibold tracking-[-0.03em]">Payment history</h1>
      <p className="mb-8 mt-3 max-w-[62ch] text-[1.05rem] leading-relaxed text-muted">
        Every reward payment, newest first. Each confirmed payment links to its transaction on Solscan so you can verify it yourself.
      </p>
      <DevBanner status={data.status} />
      {data.rows.length === 0 ? (
        <EmptyState
          status={data.status}
          prelaunch="No payments yet. The first one appears here as soon as the first round pays out."
          empty="No payments have been sent yet. A round pays only when creator fees were claimed and at least one caller was eligible."
        />
      ) : (
        <>
          <div className="hidden overflow-x-auto rounded-xl border border-line md:block">
            <table className="w-full text-left text-[0.95rem]">
              <thead className="bg-charcoal text-muted">
                <tr>
                  {['Round', 'Recipient', 'Eligible views', 'Amount', 'Transaction', 'Time', 'Status'].map((h, i) => (
                    <th key={h} scope="col" className={`px-5 py-3.5 font-normal ${i === 2 || i === 3 ? 'text-right' : ''}`}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="tabular">
                {data.rows.map((r) => (
                  <tr key={r.id} className="border-t border-line">
                    <td className="px-5 py-4 text-muted">{r.roundId}</td>
                    <td className="px-5 py-4"><a href={solscanAccount(r.wallet)} target="_blank" rel="noreferrer" className="font-mono text-[0.88rem] text-white hover:text-green" title={r.wallet}>{shortAddress(r.wallet)}</a></td>
                    <td className="px-5 py-4 text-right text-white">{formatCount(r.views)}</td>
                    <td className="px-5 py-4 text-right text-white">{formatSol(r.lamports, 6)} <span className="text-muted">SOL</span></td>
                    <td className="px-5 py-4"><Tx signature={r.signature} confirmed={r.status === 'CONFIRMED'} /></td>
                    <td className="px-5 py-4 text-muted">{formatDateTime(r.time)}</td>
                    <td className="px-5 py-4"><State status={r.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <ol className="space-y-3 md:hidden">
            {data.rows.map((r) => (
              <li key={r.id} className="rounded-xl border border-line bg-charcoal p-4">
                <div className="flex items-baseline justify-between gap-3">
                  <p className="tabular text-[1.15rem] text-white">{formatSol(r.lamports, 6)} <span className="text-[0.85rem] text-muted">SOL</span></p>
                  <State status={r.status} />
                </div>
                <dl className="tabular mt-3 grid grid-cols-2 gap-y-2 text-[0.92rem]">
                  <dt className="text-muted">Recipient</dt><dd className="text-right font-mono text-white">{shortAddress(r.wallet)}</dd>
                  <dt className="text-muted">Round</dt><dd className="text-right text-white">{r.roundId}</dd>
                  <dt className="text-muted">Eligible views</dt><dd className="text-right text-white">{formatCount(r.views)}</dd>
                  <dt className="text-muted">Time</dt><dd className="text-right text-white">{formatDateTime(r.time)}</dd>
                </dl>
                <div className="mt-2"><Tx signature={r.signature} confirmed={r.status === 'CONFIRMED'} /></div>
              </li>
            ))}
          </ol>
          <Pager base="/app/payouts" page={data.page} pages={data.pages} />
        </>
      )}
    </section>
  );
}

function Tx({ signature, confirmed }: { signature: string | null; confirmed: boolean }) {
  if (!signature) return <span className="text-muted">Pending</span>;
  if (!confirmed) return <span className="font-mono text-[0.88rem] text-muted">{shortAddress(signature, 6)}</span>;
  return (
    <a href={solscanTx(signature)} target="_blank" rel="noreferrer" className="inline-flex min-h-[44px] items-center gap-1.5 font-mono text-[0.88rem] text-white hover:text-green md:min-h-0">
      {shortAddress(signature, 6)} <External />
    </a>
  );
}

function State({ status }: { status: 'CONFIRMED' | 'SUBMITTED' }) {
  return status === 'CONFIRMED' ? (
    <span className="inline-flex items-center gap-2 text-green"><span className="h-1.5 w-1.5 rounded-full bg-green" />Confirmed</span>
  ) : (
    <span className="text-[#f0cf8a]">Confirming</span>
  );
}
