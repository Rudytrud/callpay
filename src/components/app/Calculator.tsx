'use client';

import { useMemo, useState } from 'react';
import { estimateShare } from '@/engine/distribution';
import { formatSol } from '@/lib/format';

const digits = (v: string) => v.replace(/[^\d]/g, '').slice(0, 15);

function solToLamports(v: string): bigint {
  const m = v.trim().match(/^(\d{0,9})(?:\.(\d{0,9}))?$/);
  if (!m || (!m[1] && !m[2])) return 0n;
  return BigInt(m[1] || '0') * 1_000_000_000n + BigInt((m[2] ?? '').padEnd(9, '0'));
}

/**
 * Estimates a share of one round from views alone. Pool and total views start at the live
 * figures and can be changed to explore a what-if. Trading results and follower counts play no part.
 */
export function Calculator({ poolLamports, totalViews }: { poolLamports: string; totalViews: string }) {
  const [views, setViews] = useState('');
  const [counted, setCounted] = useState(false);
  const [pool, setPool] = useState(formatSol(poolLamports, 9).replace(/,/g, ''));
  const [total, setTotal] = useState(totalViews);

  const estimate = useMemo(
    () => estimateShare({ poolLamports: solToLamports(pool), totalViews: BigInt(total || '0'), myViews: BigInt(views || '0'), alreadyCounted: counted }),
    [pool, total, views, counted],
  );
  const edited = solToLamports(pool) !== BigInt(poolLamports) || (total || '0') !== totalViews;

  return (
    <div className="grid gap-8 md:grid-cols-[1fr_0.9fr]">
      <div className="space-y-5">
        <div>
          <label htmlFor="calc-views" className="text-[0.95rem] text-white">Your eligible callout views</label>
          <input id="calc-views" className="field tabular mt-2" inputMode="numeric" placeholder="0" value={views} onChange={(e) => setViews(digits(e.target.value))} />
        </div>
        <label className="flex min-h-[44px] cursor-pointer items-start gap-3 text-[0.95rem] text-muted">
          <input type="checkbox" className="mt-1 h-[18px] w-[18px] shrink-0 accent-[#49FF35]" checked={counted} onChange={(e) => setCounted(e.target.checked)} />
          <span>These views are already counted in the total below. Leave unticked for a hypothetical: your views are then added to the total first.</span>
        </label>
        <div className="grid gap-5 sm:grid-cols-2">
          <div>
            <label htmlFor="calc-pool" className="text-[0.95rem] text-white">Callers’ pool for the round (SOL)</label>
            <input id="calc-pool" className="field tabular mt-2" inputMode="decimal" value={pool} onChange={(e) => setPool(e.target.value.replace(/[^\d.]/g, '').slice(0, 19))} />
          </div>
          <div>
            <label htmlFor="calc-total" className="text-[0.95rem] text-white">Total eligible views</label>
            <input id="calc-total" className="field tabular mt-2" inputMode="numeric" value={total} onChange={(e) => setTotal(digits(e.target.value))} />
          </div>
        </div>
        <p className="text-[0.9rem] leading-relaxed text-muted">
          Pool and total start at the current figures. {edited ? 'You have changed them, so this is your own what-if, not the live state.' : 'Change them to explore a what-if.'}
        </p>
      </div>

      <div className="rounded-xl border border-line bg-charcoal p-6 sm:p-8" aria-live="polite">
        <p className="text-[0.95rem] text-muted">Estimated share of one round</p>
        <p className="tabular mt-3 text-[2.5rem] font-medium leading-none tracking-[-0.02em] text-white sm:text-[3rem]">
          {formatSol(estimate.lamports, 6)} <span className="text-[0.4em] font-normal text-muted">SOL</span>
        </p>
        <p className="tabular mt-3 text-[1.05rem] text-green">{(estimate.shareBps / 100).toFixed(2)}% of the callers’ pool</p>
        <p className="mt-6 border-t border-line pt-4 text-[0.9rem] leading-relaxed text-muted">
          An estimate, not a promise. Actual payouts depend on the fees claimed and the views counted when the round closes, and can be zero.
        </p>
      </div>
    </div>
  );
}
