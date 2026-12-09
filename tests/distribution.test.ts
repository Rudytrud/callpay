import { describe, expect, it } from 'vitest';
import { computeDistribution, estimateShare } from '../src/engine';

const SOL = 1_000_000_000n;

describe('computeDistribution', () => {
  it('matches the documented example: 10 SOL claimed, 10% of views receives 0.9 SOL', () => {
    const r = computeDistribution({
      claimedLamports: 10n * SOL, carryLamports: 0n, callerBps: 9000, minPayoutLamports: 0n,
      entries: [{ wallet: 'A', views: 100n }, { wallet: 'B', views: 900n }],
    });
    expect(r.poolLamports).toBe(9n * SOL);
    expect(r.opsLamports).toBe(1n * SOL);
    expect(r.payouts.find((p) => p.wallet === 'A')!.lamports).toBe(900_000_000n);
  });

  it('never pays out more than the pool and carries the rounding dust', () => {
    const r = computeDistribution({
      claimedLamports: 1_000_000_007n, carryLamports: 0n, callerBps: 9000, minPayoutLamports: 0n,
      entries: [{ wallet: 'A', views: 1n }, { wallet: 'B', views: 1n }, { wallet: 'C', views: 1n }],
    });
    const paid = r.payouts.reduce((s, p) => s + p.lamports, 0n);
    expect(paid + r.carryOutLamports).toBe(r.poolLamports);
    expect(r.poolLamports + r.opsLamports).toBe(1_000_000_007n);
    expect(r.carryOutLamports).toBeLessThan(3n);
  });

  it('balances for many random-looking inputs', () => {
    let seed = 12345n;
    const next = () => (seed = (seed * 6364136223846793005n + 1442695040888963407n) % (1n << 64n));
    for (let i = 0; i < 200; i++) {
      const entries = Array.from({ length: Number(next() % 40n) + 1 }, (_, k) => ({ wallet: `W${k}`, views: next() % 1_000_000n }));
      const claimed = next() % (50n * SOL);
      const carry = next() % SOL;
      const r = computeDistribution({ claimedLamports: claimed, carryLamports: carry, callerBps: 9000, minPayoutLamports: 5000n, entries });
      const paid = r.payouts.reduce((s, p) => s + p.lamports, 0n);
      expect(paid + r.carryOutLamports).toBe(r.poolLamports);
      expect(r.poolLamports + r.opsLamports).toBe(claimed + carry);
      for (const p of r.payouts) expect(p.lamports).toBeGreaterThanOrEqual(5000n);
    }
  });

  it('adds several callouts from one wallet together and pays once', () => {
    const r = computeDistribution({
      claimedLamports: SOL, carryLamports: 0n, callerBps: 9000, minPayoutLamports: 0n,
      entries: [{ wallet: 'A', views: 30n }, { wallet: 'A', views: 20n }, { wallet: 'B', views: 50n }],
    });
    expect(r.payouts).toHaveLength(2);
    expect(r.payouts.find((p) => p.wallet === 'A')!.lamports).toBe(450_000_000n);
  });

  it('holds back shares below the minimum payout', () => {
    const r = computeDistribution({
      claimedLamports: SOL, carryLamports: 0n, callerBps: 9000, minPayoutLamports: 1_000_000n,
      entries: [{ wallet: 'A', views: 1_000_000n }, { wallet: 'B', views: 1n }],
    });
    expect(r.payouts.map((p) => p.wallet)).toEqual(['A']);
    expect(r.belowMinimum.map((p) => p.wallet)).toEqual(['B']);
    expect(r.carryOutLamports).toBeGreaterThan(0n);
  });

  it('carries the whole pool when nobody is eligible', () => {
    const r = computeDistribution({ claimedLamports: SOL, carryLamports: 5n, callerBps: 9000, minPayoutLamports: 0n, entries: [] });
    expect(r.payouts).toEqual([]);
    expect(r.carryOutLamports).toBe(900_000_005n);
  });

  it('includes the carry from earlier rounds in the pool', () => {
    const r = computeDistribution({ claimedLamports: 0n, carryLamports: 1000n, callerBps: 9000, minPayoutLamports: 0n, entries: [{ wallet: 'A', views: 1n }] });
    expect(r.payouts[0].lamports).toBe(1000n);
  });

  it('rejects invalid configuration', () => {
    expect(() => computeDistribution({ claimedLamports: 1n, carryLamports: 0n, callerBps: 10_001, minPayoutLamports: 0n, entries: [] })).toThrow();
    expect(() => computeDistribution({ claimedLamports: -1n, carryLamports: 0n, callerBps: 9000, minPayoutLamports: 0n, entries: [] })).toThrow();
  });
});

describe('estimateShare', () => {
  it('adds hypothetical views to the denominator', () => {
    const r = estimateShare({ poolLamports: 9n * SOL, totalViews: 900n, myViews: 100n, alreadyCounted: false });
    expect(r.lamports).toBe(900_000_000n);
    expect(r.shareBps).toBe(1000);
  });
  it('does not add views that are already counted', () => {
    const r = estimateShare({ poolLamports: 9n * SOL, totalViews: 1000n, myViews: 100n, alreadyCounted: true });
    expect(r.lamports).toBe(900_000_000n);
  });
  it('returns zero with an empty pool or no views', () => {
    expect(estimateShare({ poolLamports: 0n, totalViews: 0n, myViews: 10n, alreadyCounted: false }).lamports).toBe(0n);
    expect(estimateShare({ poolLamports: SOL, totalViews: 10n, myViews: 0n, alreadyCounted: false }).lamports).toBe(0n);
  });
});
