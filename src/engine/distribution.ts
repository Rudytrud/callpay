import type { Lamports } from './types';

export interface DistributionInput {
  /** Lamports received from the creator reward claim for this round. */
  claimedLamports: Lamports;
  /** Lamports carried from earlier rounds (dust, sub-minimum and failed payouts). */
  carryLamports: Lamports;
  callerBps: number;
  minPayoutLamports: Lamports;
  /** One row per eligible callout or wallet. Rows for the same wallet are summed. */
  entries: { wallet: string; views: bigint }[];
}

export interface DistributionResult {
  /** Callers' pool: caller share of the claim plus the carry. */
  poolLamports: Lamports;
  opsLamports: Lamports;
  totalViews: bigint;
  payouts: { wallet: string; views: bigint; lamports: Lamports }[];
  /** Wallets whose share was below the minimum payout. Their amount is inside carryOutLamports. */
  belowMinimum: { wallet: string; views: bigint; lamports: Lamports }[];
  /** Rounding dust plus sub-minimum shares. Goes into the next round's pool. */
  carryOutLamports: Lamports;
}

/**
 * Splits a claim between callers by eligible views.
 *
 * Integer arithmetic only. Each share is floored, so the sum of payouts never exceeds the pool;
 * whatever is left (at most one lamport per wallet, plus sub-minimum shares) is carried forward.
 * Invariant: sum(payouts) + carryOut === pool, and pool + ops === claimed + carryIn.
 */
export function computeDistribution(input: DistributionInput): DistributionResult {
  const { claimedLamports, carryLamports, callerBps, minPayoutLamports } = input;
  if (claimedLamports < 0n || carryLamports < 0n) throw new Error('Amounts cannot be negative');
  if (!Number.isInteger(callerBps) || callerBps < 0 || callerBps > 10_000) {
    throw new Error('callerBps must be an integer between 0 and 10000');
  }

  const callerShare = (claimedLamports * BigInt(callerBps)) / 10_000n;
  const opsLamports = claimedLamports - callerShare;
  const poolLamports = callerShare + carryLamports;

  const byWallet = new Map<string, bigint>();
  for (const e of input.entries) {
    if (e.views < 0n) throw new Error(`Negative views for ${e.wallet}`);
    if (e.views === 0n) continue;
    byWallet.set(e.wallet, (byWallet.get(e.wallet) ?? 0n) + e.views);
  }
  const merged = [...byWallet.entries()]
    .map(([wallet, views]) => ({ wallet, views }))
    .sort((a, b) => (a.views === b.views ? (a.wallet < b.wallet ? -1 : 1) : a.views > b.views ? -1 : 1));

  const totalViews = merged.reduce((sum, e) => sum + e.views, 0n);
  if (totalViews === 0n) {
    return { poolLamports, opsLamports, totalViews, payouts: [], belowMinimum: [], carryOutLamports: poolLamports };
  }

  const payouts: DistributionResult['payouts'] = [];
  const belowMinimum: DistributionResult['belowMinimum'] = [];
  let paid = 0n;
  for (const e of merged) {
    const lamports = (poolLamports * e.views) / totalViews;
    if (lamports === 0n || lamports < minPayoutLamports) {
      belowMinimum.push({ ...e, lamports });
    } else {
      payouts.push({ ...e, lamports });
      paid += lamports;
    }
  }
  return { poolLamports, opsLamports, totalViews, payouts, belowMinimum, carryOutLamports: poolLamports - paid };
}

/**
 * Estimate for the public calculator. If the views are hypothetical (not already counted in
 * totalViews) they are added to the denominator first.
 */
export function estimateShare(params: {
  poolLamports: Lamports;
  totalViews: bigint;
  myViews: bigint;
  alreadyCounted: boolean;
}): { lamports: Lamports; shareBps: number } {
  const { poolLamports, myViews, alreadyCounted } = params;
  if (myViews <= 0n) return { lamports: 0n, shareBps: 0 };
  const denominator = alreadyCounted ? params.totalViews : params.totalViews + myViews;
  if (denominator <= 0n) return { lamports: 0n, shareBps: 0 };
  const capped = myViews > denominator ? denominator : myViews;
  return {
    lamports: (poolLamports * capped) / denominator,
    shareBps: Number((capped * 10_000n) / denominator),
  };
}
