import type { Callout, Flag, StoredCallout } from './types';

/**
 * Cheap, explainable checks for manipulated engagement. A flag never changes a payout by itself:
 * it is written to the database for review, and REVIEW_HOLD=true makes the engine pause on any flag.
 */
export function detectAnomalies(params: {
  roundId: number;
  previous: StoredCallout[];
  current: Callout[];
  /** A callout whose views grow by more than this factor between two observations is flagged. */
  spikeFactor?: number;
  /** Ignore spikes below this absolute growth. */
  spikeFloor?: bigint;
}): Flag[] {
  const { roundId, previous, current } = params;
  const spikeFactor = BigInt(params.spikeFactor ?? 10);
  const spikeFloor = params.spikeFloor ?? 500n;
  const flags: Flag[] = [];
  const before = new Map(previous.map((c) => [c.id, c]));

  const owners = new Map<string, string>();
  for (const c of current) {
    const seen = owners.get(c.id);
    if (seen && seen !== c.wallet) {
      flags.push({ roundId, wallet: c.wallet, kind: 'DUPLICATE_ATTRIBUTION', detail: `Callout ${c.id} is attributed to ${seen} and ${c.wallet}` });
    }
    owners.set(c.id, c.wallet);

    const old = before.get(c.id);
    if (!old) continue;
    if (old.wallet !== c.wallet) {
      flags.push({ roundId, wallet: c.wallet, kind: 'DUPLICATE_ATTRIBUTION', detail: `Callout ${c.id} changed wallet from ${old.wallet} to ${c.wallet}` });
    }
    if (c.views < old.views) {
      flags.push({ roundId, wallet: c.wallet, kind: 'VIEWS_DECREASED', detail: `Callout ${c.id} went from ${old.views} to ${c.views} views` });
    }
    const growth = c.views - old.views;
    if (growth >= spikeFloor && old.views > 0n && c.views >= old.views * spikeFactor) {
      flags.push({ roundId, wallet: c.wallet, kind: 'VIEW_SPIKE', detail: `Callout ${c.id} went from ${old.views} to ${c.views} views in one interval` });
    }
  }
  return flags;
}
