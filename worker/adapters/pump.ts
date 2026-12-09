import { readFileSync } from 'node:fs';
import { DataUnavailableError, type Callout, type CalloutSource } from '../../src/engine';

/**
 * Pump.fun callout data.
 *
 * Status on 2026-12-08 (see docs/INTEGRATIONS.md):
 * Pump.fun publishes on-chain programs, IDLs and TypeScript SDKs, and those cover creator
 * fees. It does not publish an API for callouts. Callouts, the wallet behind each callout and
 * per-callout view counts are served only by the private endpoints behind pump.fun's own web
 * app, which are undocumented and partly require a logged-in session.
 *
 * This engine does not call those endpoints. Until Pump.fun grants documented access, the
 * default source below refuses to produce data and the engine pauses.
 *
 * To connect a real source later, implement CalloutSource with label "live" and return, for
 * each callout of the mint: a stable id, the caller's wallet, the view count, and if available
 * the username, creation time and URL. Register it in createCalloutSource().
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

export function createCalloutSource(kind: 'none' | 'dev'): CalloutSource {
  if (kind === 'dev') return new DevCallouts(process.env.DEV_CALLOUTS_PATH ?? 'worker/fixtures/callouts.dev.json');
  return new UnavailableCallouts();
}
