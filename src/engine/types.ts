/** Shared types for the reward engine. All SOL amounts are integer lamports (bigint). */

export type Lamports = bigint;

export interface RewardRules {
  /** Minimum token balance, in base units of the mint (already multiplied by 10^decimals). */
  minHoldingBaseUnits: bigint;
  /** Round length in milliseconds. */
  roundMs: number;
  /** Share of claimed creator rewards paid to callers, in basis points (9000 = 90%). */
  callerBps: number;
  /** Wallets holding this share of total supply or more are excluded, in basis points (500 = 5%). */
  maxSupplyBps: number;
  /** Payouts smaller than this are not sent; the amount returns to the pool for the next round. */
  minPayoutLamports: Lamports;
  /** Do not claim when the vault holds less than this. */
  minClaimLamports: Lamports;
  /** A payment is abandoned after this many failed or expired submissions. */
  maxPaymentAttempts: number;
  /** A claim is abandoned for the round after this many failed or expired submissions. */
  maxClaimAttempts: number;
  /** Maximum transfers packed into one payout transaction. */
  maxTransfersPerTx: number;
}

export interface Callout {
  /** Stable identifier of the callout on Pump.fun. */
  id: string;
  wallet: string;
  username?: string | null;
  views: bigint;
  /** When Pump.fun says the callout was created, if known. */
  createdAt?: Date | null;
  url?: string | null;
}

export interface StoredCallout extends Callout {
  /** When this engine first observed the callout. Eligibility is measured from here. */
  firstSeenAt: Date;
  lastSeenAt: Date;
}

/** What the chain says about one wallet's holding over one round. */
export interface HoldingActivity {
  balanceAtStart: bigint;
  balanceAtEnd: bigint;
  /** Lowest balance observed at any point in the round. */
  minBalance: bigint;
  /** True if any amount of the token left the wallet during the round (sale or transfer). */
  hadOutflow: boolean;
}

export type IneligibleReason =
  | 'NO_CALLOUT'
  | 'BELOW_MINIMUM'
  | 'OUTFLOW_DURING_ROUND'
  | 'OVER_SUPPLY_CAP'
  | 'CALLOUT_TOO_NEW'
  | 'NO_VIEWS';

export interface RoundEntry {
  wallet: string;
  username?: string | null;
  views: bigint;
  calloutIds: string[];
  eligible: boolean;
  reasons: IneligibleReason[];
  balanceAtEnd: bigint;
}

export type RoundPhase =
  | 'OPEN' // being observed
  | 'CLOSED' // eligibility fixed, nothing claimed yet
  | 'CLAIMING' // claim transaction signed and recorded
  | 'CLAIMED' // claim confirmed, amount known
  | 'ALLOCATED' // payments written, being sent
  | 'RECONCILED' // every payment is final and the totals balance
  | 'SKIPPED' // closed without a distribution (see note)
  | 'DRY_RUN'; // payouts disabled; allocation computed but nothing moved

export interface Round {
  id: number;
  startsAt: Date;
  endsAt: Date;
  phase: RoundPhase;
  note?: string | null;
  claimSignature?: string | null;
  claimLastValidBlockHeight?: number | null;
  claimAttempts: number;
  claimedLamports?: Lamports | null;
  poolLamports?: Lamports | null;
  opsLamports?: Lamports | null;
  carryInLamports?: Lamports | null;
  carryOutLamports?: Lamports | null;
  totalEligibleViews?: bigint | null;
}

export type PaymentStatus = 'PENDING' | 'SUBMITTED' | 'CONFIRMED' | 'FAILED';
export type PaymentKind = 'CALLER' | 'OPS';

export interface Payment {
  id: string;
  roundId: number;
  wallet: string;
  kind: PaymentKind;
  views: bigint;
  lamports: Lamports;
  status: PaymentStatus;
  signature?: string | null;
  lastValidBlockHeight?: number | null;
  attempts: number;
  confirmedAt?: Date | null;
}

export interface EngineState {
  /** Lamports held in the reward wallet that belong to future rounds (dust, sub-minimum and failed payouts). */
  carryLamports: Lamports;
  pausedReason: string | null;
  lastTickAt: Date | null;
  /** Unclaimed creator rewards last seen in the vault. Informational; shown on the dashboard. */
  claimableLamports?: Lamports | null;
}

export interface Flag {
  roundId: number;
  wallet: string | null;
  kind: 'VIEW_SPIKE' | 'DUPLICATE_ATTRIBUTION' | 'VIEWS_DECREASED' | 'SHARED_FUNDER';
  detail: string;
}

/** Thrown by an adapter when it cannot produce trustworthy data. The engine pauses instead of guessing. */
export class DataUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DataUnavailableError';
  }
}

export interface PreparedTx {
  signature: string;
  lastValidBlockHeight: number;
  raw: Uint8Array;
}

export type TxStatus = 'pending' | 'confirmed' | 'expired' | 'failed';

/** Source of callout data. See worker/adapters/pump.ts. */
export interface CalloutSource {
  readonly label: 'live' | 'dev';
  listCallouts(mint: string): Promise<Callout[]>;
}

/** Source of token holding data. */
export interface HoldingSource {
  totalSupply(): Promise<bigint>;
  activity(wallet: string, start: Date, end: Date): Promise<HoldingActivity>;
}

/** Everything that signs or reads SOL movements. */
export interface Chain {
  claimableLamports(): Promise<Lamports>;
  spendableLamports(): Promise<Lamports>;
  prepareClaim(): Promise<PreparedTx>;
  preparePayout(transfers: { to: string; lamports: Lamports }[], memo: string): Promise<PreparedTx>;
  submit(tx: PreparedTx): Promise<void>;
  status(signature: string, lastValidBlockHeight: number): Promise<TxStatus>;
  /** Net lamports the reward wallet received from a confirmed claim transaction. */
  claimedLamports(signature: string): Promise<Lamports>;
}

export interface Allocation {
  poolLamports: Lamports;
  opsLamports: Lamports;
  carryInLamports: Lamports;
  carryOutLamports: Lamports;
  totalEligibleViews: bigint;
  payments: { wallet: string; kind: PaymentKind; views: bigint; lamports: Lamports }[];
}

/** Persistence. worker/prismaStore.ts is the production implementation; memoryStore.ts backs the tests. */
export interface Store {
  acquireLock(key: string, owner: string, ttlMs: number): Promise<boolean>;
  releaseLock(key: string, owner: string): Promise<void>;

  upsertCallouts(callouts: Callout[], seenAt: Date, source: string): Promise<void>;
  listCallouts(): Promise<StoredCallout[]>;
  /** Deletes callouts not seen since `before`. Pump.fun's API terms cap caching at 24 hours. */
  purgeCallouts(before: Date): Promise<void>;

  ensureRound(id: number, startsAt: Date, endsAt: Date): Promise<Round>;
  getRound(id: number): Promise<Round | null>;
  listRoundsInPhases(phases: RoundPhase[]): Promise<Round[]>;
  updateRound(id: number, patch: Partial<Round>): Promise<void>;

  saveEntries(roundId: number, entries: RoundEntry[]): Promise<void>;
  listEntries(roundId: number): Promise<RoundEntry[]>;

  /** Atomically writes payments, moves the carry and marks the round ALLOCATED. A second call is a no-op. */
  allocate(roundId: number, allocation: Allocation): Promise<void>;
  listPayments(roundId: number): Promise<Payment[]>;
  updatePayments(ids: string[], patch: Partial<Payment>): Promise<void>;
  /** Atomically marks a payment FAILED and returns its lamports to the carry. */
  abandonPayment(id: string): Promise<void>;

  getState(): Promise<EngineState>;
  setState(patch: Partial<EngineState>): Promise<void>;
  addFlags(flags: Flag[]): Promise<void>;
}
