import { detectAnomalies } from './anomalies';
import { computeDistribution } from './distribution';
import { evaluateWallet } from './eligibility';
import { roundIdAt, roundWindow } from './rounds';
import {
  DataUnavailableError,
  type Allocation,
  type CalloutSource,
  type Chain,
  type HoldingSource,
  type Payment,
  type RewardRules,
  type Round,
  type Store,
  type StoredCallout,
} from './types';

export interface RunnerDeps {
  store: Store;
  chain: Chain;
  callouts: CalloutSource;
  holdings: HoldingSource;
  rules: RewardRules;
  mint: string;
  /** When false the engine observes and computes but never signs a transaction. */
  payoutsEnabled: boolean;
  /** Where the operations share is sent. When null it stays in the reward wallet. */
  opsWallet: string | null;
  /** Pause on any anomaly flag until a human clears it. */
  reviewHold: boolean;
  /** Lamports kept back in the reward wallet for transaction fees. */
  feeReserveLamports: bigint;
  owner: string;
  log?: (message: string, data?: Record<string, unknown>) => void;
}

const LOCK_KEY = 'reward-engine';
const IN_FLIGHT = ['CLOSED', 'CLAIMING', 'CLAIMED', 'ALLOCATED'] as const;

/**
 * One pass of the engine. Safe to call at any frequency and safe to kill at any line:
 * every step either records its intent before acting or can be repeated without effect.
 */
export async function tick(deps: RunnerDeps, now: Date): Promise<void> {
  const { store, rules } = deps;
  const log = deps.log ?? (() => {});
  const lockTtl = Math.max(60_000, rules.roundMs / 2);
  if (!(await store.acquireLock(LOCK_KEY, deps.owner, lockTtl))) {
    log('Another worker holds the lock; skipping this tick');
    return;
  }
  try {
    // 1. Finish anything already in flight before touching new rounds.
    for (const round of await store.listRoundsInPhases([...IN_FLIGHT])) {
      await advance(deps, round.id, now);
    }

    const state = await store.getState();
    if (state.pausedReason) {
      log('Engine is paused', { reason: state.pausedReason });
      await store.setState({ lastTickAt: now });
      return;
    }

    // 2. Observe the current round.
    const currentId = roundIdAt(now, rules.roundMs);
    const window = roundWindow(currentId, rules.roundMs);
    await store.ensureRound(currentId, window.startsAt, window.endsAt);
    try {
      const previous = await store.listCallouts();
      const current = await deps.callouts.listCallouts(deps.mint);
      const flags = detectAnomalies({ roundId: currentId, previous, current });
      if (flags.length) {
        await store.addFlags(flags);
        if (deps.reviewHold) {
          await store.setState({ pausedReason: `Review hold: ${flags.length} anomaly flag(s) in round ${currentId}`, lastTickAt: now });
          return;
        }
      }
      await store.upsertCallouts(current, now, deps.callouts.label);
      await store.purgeCallouts(new Date(now.getTime() - 24 * 60 * 60 * 1000));
      await store.setState({ claimableLamports: await deps.chain.claimableLamports() });
    } catch (err) {
      if (err instanceof DataUnavailableError) {
        await store.setState({ pausedReason: err.message, lastTickAt: now });
        log('Paused: callout data unavailable', { reason: err.message });
        return;
      }
      throw err;
    }

    // 3. Close rounds that have ended. Only the most recent one can be paid: for older ones
    //    the view counts at their close were never observed, so they are skipped, not guessed.
    const open = (await store.listRoundsInPhases(['OPEN'])).filter((r) => r.endsAt.getTime() <= now.getTime());
    open.sort((a, b) => a.id - b.id);
    for (const round of open) {
      if (round.id < currentId - 1) {
        await store.updateRound(round.id, { phase: 'SKIPPED', note: 'Worker was offline when this round closed. Unclaimed rewards stay in the vault for the next round.' });
      } else {
        await closeRound(deps, round);
        await advance(deps, round.id, now);
      }
    }
    await store.setState({ lastTickAt: now });
  } finally {
    await store.releaseLock(LOCK_KEY, deps.owner);
  }
}

async function closeRound(deps: RunnerDeps, round: Round): Promise<void> {
  const { store, rules, holdings } = deps;
  try {
    const all = await store.listCallouts();
    const byWallet = new Map<string, StoredCallout[]>();
    for (const c of all) byWallet.set(c.wallet, [...(byWallet.get(c.wallet) ?? []), c]);

    const totalSupply = await holdings.totalSupply();
    const entries = [];
    for (const [wallet, callouts] of byWallet) {
      const activity = await holdings.activity(wallet, round.startsAt, round.endsAt);
      entries.push(evaluateWallet(wallet, { roundId: round.id, rules, totalSupply, callouts, activity }));
    }
    await store.saveEntries(round.id, entries);
    const eligibleViews = entries.filter((e) => e.eligible).reduce((sum, e) => sum + e.views, 0n);
    if (eligibleViews === 0n) {
      await store.updateRound(round.id, { phase: 'SKIPPED', totalEligibleViews: 0n, note: 'No eligible callers. Nothing was claimed; rewards stay in the vault for the next round.' });
    } else {
      await store.updateRound(round.id, { phase: 'CLOSED', totalEligibleViews: eligibleViews });
    }
  } catch (err) {
    if (err instanceof DataUnavailableError) {
      await store.updateRound(round.id, { phase: 'SKIPPED', note: `Holding data unavailable: ${err.message}` });
      await store.setState({ pausedReason: err.message });
      return;
    }
    throw err;
  }
}

/** Moves one round as far forward as it can go right now. */
export async function advance(deps: RunnerDeps, roundId: number, now: Date): Promise<void> {
  const { store, chain, rules } = deps;
  const log = deps.log ?? (() => {});

  for (let guard = 0; guard < 20; guard++) {
    const round = await store.getRound(roundId);
    if (!round) return;

    if (round.phase === 'CLOSED') {
      const claimable = await chain.claimableLamports();
      if (!deps.payoutsEnabled) {
        const entries = (await store.listEntries(roundId)).filter((e) => e.eligible);
        const state = await store.getState();
        const preview = computeDistribution({
          claimedLamports: claimable,
          carryLamports: state.carryLamports,
          callerBps: rules.callerBps,
          minPayoutLamports: rules.minPayoutLamports,
          entries,
        });
        await store.updateRound(roundId, {
          phase: 'DRY_RUN',
          note: `Payouts are disabled. ${claimable} lamports were claimable; ${preview.payouts.length} wallet(s) would have been paid. Nothing was claimed or sent.`,
        });
        return;
      }
      if (claimable < rules.minClaimLamports) {
        await store.updateRound(roundId, { phase: 'SKIPPED', note: `Only ${claimable} lamports claimable, below the minimum claim. They stay in the vault for the next round.` });
        return;
      }
      if (round.claimAttempts >= rules.maxClaimAttempts) {
        await store.updateRound(roundId, { phase: 'SKIPPED', note: 'The claim transaction failed repeatedly. Rewards stay in the vault for the next round.' });
        return;
      }
      const tx = await chain.prepareClaim();
      // Record the signature before sending: after a crash we can always ask the chain what happened.
      await store.updateRound(roundId, {
        phase: 'CLAIMING',
        claimSignature: tx.signature,
        claimLastValidBlockHeight: tx.lastValidBlockHeight,
        claimAttempts: round.claimAttempts + 1,
      });
      await chain.submit(tx);
      continue;
    }

    if (round.phase === 'CLAIMING') {
      const status = await chain.status(round.claimSignature!, round.claimLastValidBlockHeight!);
      if (status === 'pending') return;
      if (status === 'confirmed') {
        const claimed = await chain.claimedLamports(round.claimSignature!);
        await store.updateRound(roundId, { phase: 'CLAIMED', claimedLamports: claimed });
        continue;
      }
      log('Claim did not land; retrying', { roundId, status });
      await store.updateRound(roundId, { phase: 'CLOSED', claimSignature: null, claimLastValidBlockHeight: null });
      continue;
    }

    if (round.phase === 'CLAIMED') {
      const entries = (await store.listEntries(roundId)).filter((e) => e.eligible);
      const state = await store.getState();
      const dist = computeDistribution({
        claimedLamports: round.claimedLamports ?? 0n,
        carryLamports: state.carryLamports,
        callerBps: rules.callerBps,
        minPayoutLamports: rules.minPayoutLamports,
        entries,
      });
      const allocation: Allocation = {
        poolLamports: dist.poolLamports,
        opsLamports: dist.opsLamports,
        carryInLamports: state.carryLamports,
        carryOutLamports: dist.carryOutLamports,
        totalEligibleViews: dist.totalViews,
        payments: dist.payouts.map((p) => ({ ...p, kind: 'CALLER' as const })),
      };
      if (deps.opsWallet && dist.opsLamports >= rules.minPayoutLamports) {
        allocation.payments.push({ wallet: deps.opsWallet, kind: 'OPS', views: 0n, lamports: dist.opsLamports });
      }
      validateAllocation(allocation, round.claimedLamports ?? 0n);
      await store.allocate(roundId, allocation);
      continue;
    }

    if (round.phase === 'ALLOCATED') {
      const done = await sendPayments(deps, roundId);
      if (!done) return;
      const payments = await store.listPayments(roundId);
      const confirmed = payments.filter((p) => p.status === 'CONFIRMED');
      await store.updateRound(roundId, {
        phase: 'RECONCILED',
        note: `${confirmed.length} of ${payments.length} payment(s) confirmed at ${now.toISOString()}.`,
      });
      return;
    }
    return;
  }
}

/** Refuses to let more leave the wallet than came in for this round plus the carry. */
export function validateAllocation(allocation: Allocation, claimedLamports: bigint): void {
  const callers = allocation.payments.filter((p) => p.kind === 'CALLER').reduce((s, p) => s + p.lamports, 0n);
  const ops = allocation.payments.filter((p) => p.kind === 'OPS').reduce((s, p) => s + p.lamports, 0n);
  if (callers + allocation.carryOutLamports !== allocation.poolLamports) {
    throw new Error('Allocation does not balance: caller payments + carry out must equal the pool');
  }
  if (allocation.poolLamports + allocation.opsLamports !== claimedLamports + allocation.carryInLamports) {
    throw new Error('Allocation does not balance: pool + operations must equal claim + carry in');
  }
  if (ops > allocation.opsLamports) throw new Error('Operations payment exceeds the operations share');
  const wallets = new Set<string>();
  for (const p of allocation.payments) {
    const key = `${p.kind}:${p.wallet}`;
    if (wallets.has(key)) throw new Error(`Wallet ${p.wallet} appears twice in one round`);
    wallets.add(key);
    if (p.lamports <= 0n) throw new Error(`Non-positive payment for ${p.wallet}`);
  }
}

/** Returns true when every payment of the round is final. */
async function sendPayments(deps: RunnerDeps, roundId: number): Promise<boolean> {
  const { store, chain, rules } = deps;
  let payments = await store.listPayments(roundId);

  // Resolve what was already signed.
  const bySignature = new Map<string, Payment[]>();
  for (const p of payments.filter((p) => p.status === 'SUBMITTED' && p.signature)) {
    bySignature.set(p.signature!, [...(bySignature.get(p.signature!) ?? []), p]);
  }
  for (const [signature, group] of bySignature) {
    const status = await chain.status(signature, group[0].lastValidBlockHeight ?? 0);
    const ids = group.map((p) => p.id);
    if (status === 'confirmed') {
      await store.updatePayments(ids, { status: 'CONFIRMED', confirmedAt: new Date() });
    } else if (status === 'expired' || status === 'failed') {
      // The transaction can no longer land, so its transfers did not happen. Safe to sign again.
      await store.updatePayments(ids, { status: 'PENDING', signature: null, lastValidBlockHeight: null });
    }
  }

  payments = await store.listPayments(roundId);
  for (const p of payments.filter((p) => p.status === 'PENDING' && p.attempts >= rules.maxPaymentAttempts)) {
    await store.abandonPayment(p.id);
  }

  payments = await store.listPayments(roundId);
  const pending = payments.filter((p) => p.status === 'PENDING');
  if (pending.length) {
    const needed = pending.reduce((s, p) => s + p.lamports, 0n);
    const spendable = await chain.spendableLamports();
    if (spendable < needed + deps.feeReserveLamports) {
      await store.setState({ pausedReason: `Reward wallet holds ${spendable} lamports but round ${roundId} needs ${needed} plus the fee reserve.` });
      return false;
    }
    for (let i = 0; i < pending.length; i += rules.maxTransfersPerTx) {
      const batch = pending.slice(i, i + rules.maxTransfersPerTx);
      const tx = await chain.preparePayout(
        batch.map((p) => ({ to: p.wallet, lamports: p.lamports })),
        `callpay:round:${roundId}`,
      );
      await store.updatePayments(batch.map((p) => p.id), {
        status: 'SUBMITTED',
        signature: tx.signature,
        lastValidBlockHeight: tx.lastValidBlockHeight,
        attempts: batch[0].attempts + 1,
      });
      await chain.submit(tx);
    }
  }

  payments = await store.listPayments(roundId);
  return payments.every((p) => p.status === 'CONFIRMED' || p.status === 'FAILED');
}
