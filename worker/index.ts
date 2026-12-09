/**
 * CallPay reward engine. Runs on its own, independent of the website.
 *   npm run worker
 */
import { readFileSync } from 'node:fs';
import { hostname } from 'node:os';
import { Connection, Keypair, PublicKey } from '@solana/web3.js';
import { tick, type RunnerDeps } from '../src/engine';
import { getSql } from '../src/lib/db';
import { SolanaChain } from './adapters/chain';
import { SolanaHoldings } from './adapters/holdings';
import { createCalloutSource } from './adapters/pump';
import { loadConfig } from './config';
import { PgStore } from './pgStore';

function log(message: string, data: Record<string, unknown> = {}) {
  console.log(JSON.stringify({ time: new Date().toISOString(), message, ...data }, (_, v) => (typeof v === 'bigint' ? v.toString() : v)));
}

async function main() {
  const config = loadConfig();
  const connection = new Connection(config.SOLANA_RPC_URL, 'confirmed');
  const wallet = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(config.REWARD_WALLET_KEYPAIR_PATH, 'utf8'))));

  // Verify the mint before anything else: it must exist, be a token mint, and match the configured decimals.
  const mintInfo = await connection.getParsedAccountInfo(new PublicKey(config.TOKEN_MINT), 'finalized');
  const parsed = mintInfo.value && 'parsed' in mintInfo.value.data ? mintInfo.value.data.parsed : null;
  if (!parsed || parsed.type !== 'mint') throw new Error(`${config.TOKEN_MINT} is not a token mint on ${config.SOLANA_CLUSTER}`);
  if (parsed.info.decimals !== config.TOKEN_DECIMALS) {
    throw new Error(`TOKEN_DECIMALS is ${config.TOKEN_DECIMALS} but the mint has ${parsed.info.decimals}`);
  }
  if (config.OPS_WALLET) new PublicKey(config.OPS_WALLET);

  const deps: RunnerDeps = {
    store: new PgStore(getSql()),
    chain: new SolanaChain(connection, wallet),
    callouts: createCalloutSource(config.PUMP_ADAPTER, { apiKey: config.PUMP_API_KEY, maxPages: config.PUMP_API_MAX_PAGES, log }),
    holdings: new SolanaHoldings(connection, config.TOKEN_MINT),
    rules: config.rules,
    mint: config.TOKEN_MINT,
    payoutsEnabled: config.payoutsEnabled,
    opsWallet: config.OPS_WALLET ?? null,
    reviewHold: config.REVIEW_HOLD,
    feeReserveLamports: config.FEE_RESERVE_LAMPORTS,
    owner: `${hostname()}:${process.pid}`,
    log,
  };

  log('Reward engine started', {
    cluster: config.SOLANA_CLUSTER,
    mint: config.TOKEN_MINT,
    rewardWallet: wallet.publicKey.toBase58(),
    calloutSource: deps.callouts.label,
    payoutsEnabled: config.payoutsEnabled,
  });
  if (config.PAYOUTS_ENABLED && !config.payoutsEnabled) {
    log('PAYOUTS_ENABLED is true but mainnet payouts are not approved; running in dry-run mode');
  }

  let stopping = false;
  const stop = () => { stopping = true; log('Stopping after the current tick'); };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);

  while (!stopping) {
    try {
      await tick(deps, new Date());
    } catch (err) {
      // Any step can be repeated safely, so an error only costs one tick.
      log('Tick failed', { error: err instanceof Error ? err.message : String(err) });
    }
    for (let waited = 0; waited < config.TICK_SECONDS && !stopping; waited++) {
      await new Promise((r) => setTimeout(r, 1000));
    }
  }
  process.exit(0);
}

main().catch((err) => {
  log('Reward engine could not start', { error: err instanceof Error ? err.message : String(err) });
  process.exit(1);
});
