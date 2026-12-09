import { beforeEach, describe, expect, it } from 'vitest';
import { tick, type RunnerDeps } from '../src/engine';
import { MemoryStore } from '../src/engine/memoryStore';
import { FakeCallouts, FakeChain, FakeHoldings, RULES, holding } from './fakes';

const T0 = RULES.roundMs * 2000;
const at = (round: number, offsetMs = 1000) => new Date(T0 + round * RULES.roundMs + offsetMs);
const SOL = 1_000_000_000n;

let store: MemoryStore, chain: FakeChain, callouts: FakeCallouts, holdings: FakeHoldings, deps: RunnerDeps;

beforeEach(() => {
  store = new MemoryStore();
  chain = new FakeChain();
  callouts = new FakeCallouts();
  holdings = new FakeHoldings();
  callouts.list = [
    { id: 'c1', wallet: 'A', views: 100n },
    { id: 'c2', wallet: 'B', views: 300n },
    { id: 'c3', wallet: 'C', views: 600n },
  ];
  deps = {
    store, chain, callouts, holdings, rules: RULES, mint: 'MINT', payoutsEnabled: true,
    opsWallet: null, reviewHold: false, feeReserveLamports: 0n, owner: 'test',
  };
});

/** Observe round 0, sit through round 1, then run ticks in round 2 so round 1 is closed and paid. */
async function playToPayout(ticks = 3) {
  await tick(deps, at(0));
  await tick(deps, at(1));
  chain.vault = 10n * SOL;
  for (let i = 0; i < ticks; i++) await tick(deps, at(2, 1000 + i));
}
const paidTotal = () => [...chain.received.values()].reduce((s, v) => s + v, 0n);
const roundOne = () => store.rounds.get(2001)!;

describe('reward engine', () => {
  it('pays callers 90% of the claim in proportion to views', async () => {
    await playToPayout();
    expect(roundOne().phase).toBe('RECONCILED');
    expect(chain.received.get('A')).toBe(900_000_000n);
    expect(chain.received.get('B')).toBe(2_700_000_000n);
    expect(chain.received.get('C')).toBe(5_400_000_000n);
    expect(paidTotal() + store.state.carryLamports).toBe(9n * SOL);
  });

  it('does not pay a callout until it has been tracked for a full round', async () => {
    await tick(deps, at(0, 5000)); // first seen during round 0
    chain.vault = SOL;
    await tick(deps, at(1)); // round 0 closes: nothing is mature yet
    expect(store.rounds.get(2000)!.phase).toBe('SKIPPED');
    expect(paidTotal()).toBe(0n);
    expect(chain.vault).toBe(SOL); // nothing was claimed
  });

  it('never pays twice when the worker restarts repeatedly', async () => {
    await playToPayout(1);
    for (let i = 0; i < 10; i++) await tick(deps, at(2, 5000 + i));
    for (let i = 0; i < 5; i++) await tick(deps, at(3, i));
    expect(chain.received.get('A')).toBe(900_000_000n);
    expect(paidTotal() + store.state.carryLamports).toBe(9n * SOL);
    expect(store.payments.filter((p) => p.roundId === 2001)).toHaveLength(3);
  });

  it('recovers from a crash after a payout landed but before it was recorded', async () => {
    await tick(deps, at(0));
    await tick(deps, at(1));
    chain.vault = 10n * SOL;
    await tick(deps, at(2)); // claim submitted and confirmed, payments allocated and sent
    // Simulate the crash on a fresh round of payments instead: rewind one batch to SUBMITTED.
    const first = store.payments[0];
    first.status = 'SUBMITTED';
    store.rounds.get(2001)!.phase = 'ALLOCATED';
    await tick(deps, at(2, 2000));
    expect(first.signature).toBeTruthy();
    expect(store.payments.find((p) => p.id === first.id)!.status).toBe('CONFIRMED');
    expect(paidTotal() + store.state.carryLamports).toBe(9n * SOL);
  });

  it('recovers when submit throws after the transaction landed', async () => {
    await tick(deps, at(0));
    await tick(deps, at(1));
    chain.vault = 10n * SOL;
    chain.crashAfterSubmit = true;
    await expect(tick(deps, at(2))).rejects.toThrow('crash after submit'); // claim landed, worker died
    chain.crashAfterSubmit = false;
    store.locks.clear(); // lock lease expires
    for (let i = 0; i < 3; i++) await tick(deps, at(2, 2000 + i));
    expect(roundOne().phase).toBe('RECONCILED');
    expect(roundOne().claimedLamports).toBe(10n * SOL);
    expect(paidTotal() + store.state.carryLamports).toBe(9n * SOL);
  });

  it('re-signs a transaction that was recorded but never sent', async () => {
    await tick(deps, at(0));
    await tick(deps, at(1));
    chain.vault = 10n * SOL;
    chain.crashBeforeSubmit = true;
    await expect(tick(deps, at(2))).rejects.toThrow('crash before submit');
    chain.crashBeforeSubmit = false;
    store.locks.clear();
    for (let i = 0; i < 4; i++) await tick(deps, at(2, 2000 + i));
    expect(roundOne().phase).toBe('RECONCILED');
    expect(chain.received.get('C')).toBe(5_400_000_000n);
  });

  it('re-signs a claim that was dropped by the network', async () => {
    await tick(deps, at(0));
    await tick(deps, at(1));
    chain.vault = 10n * SOL;
    chain.dropNext = 1;
    for (let i = 0; i < 3; i++) await tick(deps, at(2, 1000 + i));
    expect(roundOne().claimAttempts).toBe(2);
    expect(roundOne().phase).toBe('RECONCILED');
    expect(paidTotal() + store.state.carryLamports).toBe(9n * SOL);
  });

  it('abandons payouts after the maximum attempts and carries the lamports forward', async () => {
    await tick(deps, at(0));
    await tick(deps, at(1));
    chain.vault = 10n * SOL;
    chain.dropPayouts = true;
    for (let i = 0; i < 8; i++) await tick(deps, at(2, 1000 + i));
    expect(roundOne().phase).toBe('RECONCILED');
    expect(store.payments.every((p) => p.status === 'FAILED')).toBe(true);
    expect(paidTotal()).toBe(0n);
    expect(store.state.carryLamports).toBe(9n * SOL);

    // The carried amount is paid out in the next round that works.
    chain.dropPayouts = false;
    chain.vault = 1n * SOL;
    for (let i = 0; i < 3; i++) await tick(deps, at(3, 1000 + i));
    expect(paidTotal() + store.state.carryLamports).toBe(9_900_000_000n);
    expect(paidTotal()).toBeGreaterThan(9n * SOL);
  });

  it('pauses instead of guessing when callout data is unavailable', async () => {
    callouts.unavailable = true;
    chain.vault = SOL;
    await tick(deps, at(0));
    await tick(deps, at(1));
    expect(store.state.pausedReason).toContain('unavailable');
    expect(paidTotal()).toBe(0n);
    expect(chain.vault).toBe(SOL);
  });

  it('skips rounds missed while offline rather than paying them from stale data', async () => {
    await tick(deps, at(0));
    chain.vault = 10n * SOL;
    await tick(deps, at(5)); // rounds 1-4 were never observed
    expect(store.rounds.get(2000)!.phase).toBe('SKIPPED');
    expect(paidTotal()).toBe(0n);
  });

  it('excludes sellers, large holders and under-minimum wallets', async () => {
    holdings.byWallet.set('A', holding(RULES.minHoldingBaseUnits * 2n, true));
    holdings.byWallet.set('B', holding(holdings.supply / 10n));
    await playToPayout();
    expect(chain.received.has('A')).toBe(false);
    expect(chain.received.has('B')).toBe(false);
    expect(chain.received.get('C')).toBe(9n * SOL);
  });

  it('moves nothing when payouts are disabled', async () => {
    deps.payoutsEnabled = false;
    await playToPayout();
    expect(roundOne().phase).toBe('DRY_RUN');
    expect(chain.vault).toBe(10n * SOL);
    expect(paidTotal()).toBe(0n);
    expect(store.payments).toHaveLength(0);
  });

  it('pauses when the reward wallet cannot cover the round', async () => {
    await tick(deps, at(0));
    await tick(deps, at(1));
    chain.vault = 10n * SOL;
    deps.feeReserveLamports = 1000n * SOL;
    await tick(deps, at(2));
    expect(store.state.pausedReason).toContain('Reward wallet holds');
    expect(paidTotal()).toBe(0n);
  });

  it('sends the operations share when an operations wallet is configured', async () => {
    deps.opsWallet = 'OPS';
    await playToPayout();
    expect(chain.received.get('OPS')).toBe(1n * SOL);
  });

  it('a second worker cannot run while the first holds the lock', async () => {
    await store.acquireLock('reward-engine', 'other', 60_000);
    await tick(deps, at(0));
    expect(store.rounds.size).toBe(0);
  });

  it('holds for review when an anomaly is flagged and review hold is on', async () => {
    deps.reviewHold = true;
    await tick(deps, at(0));
    callouts.list[0].views = 100_000n;
    await tick(deps, at(0, 120_000));
    expect(store.flags[0].kind).toBe('VIEW_SPIKE');
    expect(store.state.pausedReason).toContain('Review hold');
  });
});

describe('callout retention', () => {
  it('drops callouts the source has not returned for 24 hours', async () => {
    const s = new MemoryStore();
    const c = new FakeCallouts();
    c.list = [{ id: 'old', wallet: 'A', views: 1n }];
    const d: RunnerDeps = { store: s, chain: new FakeChain(), callouts: c, holdings: new FakeHoldings(), rules: RULES, mint: 'M', payoutsEnabled: false, opsWallet: null, reviewHold: false, feeReserveLamports: 0n, owner: 't' };
    await tick(d, at(0));
    c.list = [{ id: 'new', wallet: 'B', views: 1n }];
    await tick(d, new Date(at(0).getTime() + 25 * 3600_000));
    expect([...s.callouts.keys()]).toEqual(['new']);
  });
});
