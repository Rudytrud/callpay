import type { Callout, CalloutSource, Chain, HoldingActivity, HoldingSource, PreparedTx, RewardRules, TxStatus } from '../src/engine';
import { DataUnavailableError } from '../src/engine';

export const RULES: RewardRules = {
  minHoldingBaseUnits: 100_000n * 1_000_000n,
  roundMs: 600_000,
  callerBps: 9000,
  maxSupplyBps: 500,
  minPayoutLamports: 10_000n,
  minClaimLamports: 1_000_000n,
  maxPaymentAttempts: 3,
  maxClaimAttempts: 3,
  maxTransfersPerTx: 2,
};

/** A tiny ledger that behaves like the chain: a signature can land at most once. */
export class FakeChain implements Chain {
  vault = 0n;
  wallet = 1_000_000_000n;
  received = new Map<string, bigint>();
  landed = new Map<string, { claim?: bigint }>();
  dropped = new Set<string>();
  private prepared = new Map<string, { kind: 'claim' } | { kind: 'payout'; transfers: { to: string; lamports: bigint }[] }>();
  private n = 0;
  /** Throw from submit() before the transaction is sent (crash between persist and send). */
  crashBeforeSubmit = false;
  /** Throw from submit() after the transaction has landed (crash before the result is recorded). */
  crashAfterSubmit = false;
  /** Silently drop submitted transactions so they expire. */
  dropNext = 0;
  /** Drop every payout transaction while true. */
  dropPayouts = false;

  async claimableLamports() { return this.vault; }
  async spendableLamports() { return this.wallet; }
  async prepareClaim(): Promise<PreparedTx> {
    const signature = `claim-${++this.n}`;
    this.prepared.set(signature, { kind: 'claim' });
    return { signature, lastValidBlockHeight: 100, raw: new Uint8Array() };
  }
  async preparePayout(transfers: { to: string; lamports: bigint }[]): Promise<PreparedTx> {
    const signature = `pay-${++this.n}`;
    this.prepared.set(signature, { kind: 'payout', transfers });
    return { signature, lastValidBlockHeight: 100, raw: new Uint8Array() };
  }
  async submit(tx: PreparedTx) {
    if (this.crashBeforeSubmit) { this.dropped.add(tx.signature); throw new Error('crash before submit'); }
    if (this.dropNext > 0) { this.dropNext--; this.dropped.add(tx.signature); return; }
    if (this.landed.has(tx.signature)) throw new Error('signature already processed');
    const p = this.prepared.get(tx.signature)!;
    if (p.kind === 'payout' && this.dropPayouts) { this.dropped.add(tx.signature); return; }
    if (p.kind === 'claim') {
      this.landed.set(tx.signature, { claim: this.vault });
      this.wallet += this.vault;
      this.vault = 0n;
    } else {
      for (const t of p.transfers) {
        this.wallet -= t.lamports;
        this.received.set(t.to, (this.received.get(t.to) ?? 0n) + t.lamports);
      }
      this.landed.set(tx.signature, {});
    }
    if (this.crashAfterSubmit) throw new Error('crash after submit');
  }
  async status(signature: string): Promise<TxStatus> {
    if (this.landed.has(signature)) return 'confirmed';
    if (this.dropped.has(signature)) return 'expired';
    return 'pending';
  }
  async claimedLamports(signature: string) { return this.landed.get(signature)?.claim ?? 0n; }
}

export class FakeCallouts implements CalloutSource {
  readonly label = 'dev' as const;
  list: Callout[] = [];
  unavailable = false;
  async listCallouts() {
    if (this.unavailable) throw new DataUnavailableError('callout data unavailable');
    return this.list.map((c) => ({ ...c }));
  }
}

export class FakeHoldings implements HoldingSource {
  supply = 1_000_000_000n * 1_000_000n;
  byWallet = new Map<string, HoldingActivity>();
  async totalSupply() { return this.supply; }
  async activity(wallet: string) {
    return this.byWallet.get(wallet) ?? holding(RULES.minHoldingBaseUnits);
  }
}

export function holding(balance: bigint, hadOutflow = false): HoldingActivity {
  return { balanceAtStart: balance, balanceAtEnd: balance, minBalance: balance, hadOutflow };
}
