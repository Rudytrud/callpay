import { Connection, PublicKey } from '@solana/web3.js';
import { DataUnavailableError, type HoldingActivity, type HoldingSource } from '../../src/engine';

const MAX_SIGNATURES_PER_ACCOUNT = 2000;

/**
 * Reads token holdings straight from the chain.
 *
 * For a round window it starts from the wallet's current balance and replays every transaction
 * that touched its token accounts backwards in time, which yields the balance at the end of the
 * round, the lowest balance inside it, and whether any tokens left the wallet.
 */
export class SolanaHoldings implements HoldingSource {
  private readonly mint: PublicKey;
  constructor(private readonly connection: Connection, mint: string) {
    this.mint = new PublicKey(mint);
  }

  async totalSupply(): Promise<bigint> {
    const supply = await this.connection.getTokenSupply(this.mint, 'finalized');
    return BigInt(supply.value.amount);
  }

  async currentBalance(wallet: string): Promise<{ balance: bigint; accounts: PublicKey[] }> {
    const res = await this.connection.getParsedTokenAccountsByOwner(new PublicKey(wallet), { mint: this.mint }, 'confirmed');
    let balance = 0n;
    for (const a of res.value) balance += BigInt(a.account.data.parsed.info.tokenAmount.amount);
    return { balance, accounts: res.value.map((a) => a.pubkey) };
  }

  /** Signed change of the wallet's balance of the mint in each transaction since `since`, newest first. */
  async deltasSince(wallet: string, accounts: PublicKey[], since: Date): Promise<{ time: number; delta: bigint }[]> {
    const sinceSec = Math.floor(since.getTime() / 1000);
    const seen = new Map<string, number>();
    for (const account of accounts) {
      let before: string | undefined;
      let fetched = 0;
      for (;;) {
        const page = await this.connection.getSignaturesForAddress(account, { before, limit: 1000 }, 'confirmed');
        if (page.length === 0) break;
        let reachedStart = false;
        for (const s of page) {
          if (s.blockTime == null) throw new DataUnavailableError(`Transaction ${s.signature} has no block time`);
          if (s.blockTime < sinceSec) { reachedStart = true; break; }
          if (!s.err) seen.set(s.signature, s.blockTime);
        }
        fetched += page.length;
        if (reachedStart || page.length < 1000) break;
        if (fetched >= MAX_SIGNATURES_PER_ACCOUNT) {
          throw new DataUnavailableError(`Too much token activity for ${wallet} to verify within one round`);
        }
        before = page[page.length - 1].signature;
      }
    }

    const out: { time: number; delta: bigint }[] = [];
    for (const [signature, time] of seen) {
      const tx = await this.connection.getParsedTransaction(signature, { commitment: 'confirmed', maxSupportedTransactionVersion: 0 });
      if (!tx?.meta) throw new DataUnavailableError(`Transaction ${signature} could not be loaded`);
      const sum = (rows: typeof tx.meta.preTokenBalances) =>
        (rows ?? [])
          .filter((b) => b.mint === this.mint.toBase58() && b.owner === wallet)
          .reduce((s, b) => s + BigInt(b.uiTokenAmount.amount), 0n);
      const delta = sum(tx.meta.postTokenBalances) - sum(tx.meta.preTokenBalances);
      if (delta !== 0n) out.push({ time, delta });
    }
    return out.sort((a, b) => b.time - a.time);
  }

  async activity(wallet: string, start: Date, end: Date): Promise<HoldingActivity> {
    const { balance, accounts } = await this.currentBalance(wallet);
    if (accounts.length === 0) return { balanceAtStart: 0n, balanceAtEnd: 0n, minBalance: 0n, hadOutflow: false };
    return replay(balance, await this.deltasSince(wallet, accounts, start), start, end);
  }
}

/** Pure part of the replay, exported for tests. `deltas` must be newest first. */
export function replay(currentBalance: bigint, deltas: { time: number; delta: bigint }[], start: Date, end: Date): HoldingActivity {
  const startSec = start.getTime() / 1000;
  const endSec = end.getTime() / 1000;
  let running = currentBalance;
  let balanceAtEnd: bigint | null = null;
  let minBalance: bigint | null = null;
  let hadOutflow = false;
  for (const d of deltas) {
    if (d.time < startSec) break;
    if (d.time < endSec) {
      if (balanceAtEnd === null) { balanceAtEnd = running; minBalance = running; }
      if (d.delta < 0n) hadOutflow = true;
    }
    running -= d.delta; // balance just before this transaction
    if (d.time < endSec && running < minBalance!) minBalance = running;
  }
  if (balanceAtEnd === null) { balanceAtEnd = running; minBalance = running; }
  return { balanceAtStart: running, balanceAtEnd, minBalance: minBalance!, hadOutflow };
}
