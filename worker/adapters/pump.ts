import { readFileSync } from 'node:fs';
import { DataUnavailableError, type Callout, type CalloutSource } from '../../src/engine';
import { PumpApiCallouts } from './pumpApi';

/**
 * Pump.fun callout data.
 *
 * Sources (PUMP_ADAPTER):
 *  - "pump": the official Pump.fun Developer API (./pumpApi.ts). Needs PUMP_API_KEY.
 *  - "none" (default): refuses to produce data, so the engine pauses.
 *  - "dev": a local JSON file, devnet only.
 */
export class UnavailableCallouts implements CalloutSource {
  readonly label = 'live' as const;
  async listCallouts(): Promise<Callout[]> {
    throw new DataUnavailableError(
      'No approved Pump.fun callout data source is configured. Distributions are paused until one is connected.',
    );
  }
}

/**
 * DEVELOPMENT ONLY. Reads callouts from a local JSON file so the engine can be exercised on
 * devnet. Rows written from this source are stored with source="dev" and the public site labels
 * them as development data. The worker refuses to start with this adapter on mainnet-beta.
 */
export class DevCallouts implements CalloutSource {
  readonly label = 'dev' as const;
  constructor(private readonly path: string) {}
  async listCallouts(): Promise<Callout[]> {
    const rows = JSON.parse(readFileSync(this.path, 'utf8')) as { id: string; wallet: string; username?: string; views: number; url?: string }[];
    return rows.map((r) => ({ id: r.id, wallet: r.wallet, username: r.username ?? null, views: BigInt(r.views), url: r.url ?? null }));
  }
}

export function createCalloutSource(
  kind: 'none' | 'dev' | 'pump',
  options: { apiKey?: string; maxPages?: number; log?: (m: string, d?: Record<string, unknown>) => void } = {},
): CalloutSource {
  if (kind === 'dev') return new DevCallouts(process.env.DEV_CALLOUTS_PATH ?? 'worker/fixtures/callouts.dev.json');
  if (kind === 'pump') return new PumpApiCallouts({ apiKey: options.apiKey ?? '', maxPages: options.maxPages, log: options.log });
  return new UnavailableCallouts();
}
