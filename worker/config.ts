import { z } from 'zod';
import type { RewardRules } from '../src/engine';

const bool = z.enum(['true', 'false']).default('false').transform((v) => v === 'true');

const schema = z.object({
  DATABASE_URL: z.string().min(1),
  SOLANA_RPC_URL: z.string().url(),
  SOLANA_CLUSTER: z.enum(['devnet', 'mainnet-beta']).default('devnet'),
  TOKEN_MINT: z.string().min(32),
  TOKEN_DECIMALS: z.coerce.number().int().min(0).max(12).default(6),
  /** Path to a keypair file readable only by the worker user. Never commit it. */
  REWARD_WALLET_KEYPAIR_PATH: z.string().min(1),
  OPS_WALLET: z.string().optional(),
  PUMP_ADAPTER: z.enum(['none', 'dev', 'pump']).default('none'),
  /** Pump.fun Developer API key (developers.pump.fun). Worker only, never the website. */
  PUMP_API_KEY: z.string().optional(),
  PUMP_API_MAX_PAGES: z.coerce.number().int().min(1).max(500).default(30),
  PAYOUTS_ENABLED: bool,
  /** Mainnet payouts need this exact phrase in addition to PAYOUTS_ENABLED. */
  MAINNET_PAYOUTS_APPROVED: z.string().optional(),
  REVIEW_HOLD: bool,
  MIN_HOLDING_TOKENS: z.coerce.number().int().positive().default(100_000),
  ROUND_MINUTES: z.coerce.number().int().positive().default(10),
  CALLER_BPS: z.coerce.number().int().min(0).max(10_000).default(9000),
  MAX_SUPPLY_BPS: z.coerce.number().int().min(1).max(10_000).default(500),
  MIN_PAYOUT_LAMPORTS: z.coerce.bigint().default(100_000n),
  MIN_CLAIM_LAMPORTS: z.coerce.bigint().default(5_000_000n),
  FEE_RESERVE_LAMPORTS: z.coerce.bigint().default(10_000_000n),
  TICK_SECONDS: z.coerce.number().int().min(15).default(120),
});

export const MAINNET_PHRASE = 'I-APPROVE-MAINNET-PAYOUTS';

export function loadConfig(env: NodeJS.ProcessEnv = process.env) {
  const c = schema.parse(env);
  const rules: RewardRules = {
    minHoldingBaseUnits: BigInt(c.MIN_HOLDING_TOKENS) * 10n ** BigInt(c.TOKEN_DECIMALS),
    roundMs: c.ROUND_MINUTES * 60_000,
    callerBps: c.CALLER_BPS,
    maxSupplyBps: c.MAX_SUPPLY_BPS,
    minPayoutLamports: c.MIN_PAYOUT_LAMPORTS,
    minClaimLamports: c.MIN_CLAIM_LAMPORTS,
    maxPaymentAttempts: 5,
    maxClaimAttempts: 3,
    maxTransfersPerTx: 15,
  };
  const mainnet = c.SOLANA_CLUSTER === 'mainnet-beta';
  if (mainnet && c.PUMP_ADAPTER === 'dev') {
    throw new Error('PUMP_ADAPTER=dev is not allowed on mainnet-beta: development callouts must never drive real payouts.');
  }
  if (c.PUMP_ADAPTER === 'pump' && !c.PUMP_API_KEY) {
    throw new Error('PUMP_ADAPTER=pump needs PUMP_API_KEY. Create one at developers.pump.fun.');
  }
  const payoutsEnabled = c.PAYOUTS_ENABLED && (!mainnet || c.MAINNET_PAYOUTS_APPROVED === MAINNET_PHRASE);
  return { ...c, rules, mainnet, payoutsEnabled };
}

export type WorkerConfig = ReturnType<typeof loadConfig>;
