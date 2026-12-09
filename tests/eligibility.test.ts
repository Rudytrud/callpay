import { describe, expect, it } from 'vitest';
import { detectAnomalies, earliestEligibleRound, evaluateWallet, roundIdAt, roundWindow, type StoredCallout } from '../src/engine';
import { RULES, holding } from './fakes';

const ROUND = 1000;
const { startsAt } = roundWindow(ROUND, RULES.roundMs);
const SUPPLY = 1_000_000_000n * 1_000_000n;
const MIN = RULES.minHoldingBaseUnits;

function callout(over: Partial<StoredCallout> = {}): StoredCallout {
  return { id: 'c1', wallet: 'A', views: 500n, firstSeenAt: new Date(startsAt.getTime() - 1), lastSeenAt: startsAt, ...over };
}
const evalA = (callouts: StoredCallout[], activity = holding(MIN)) =>
  evaluateWallet('A', { roundId: ROUND, rules: RULES, totalSupply: SUPPLY, callouts, activity });

describe('round windows', () => {
  it('maps times to ten-minute rounds', () => {
    expect(roundIdAt(new Date(RULES.roundMs * 5 + 1), RULES.roundMs)).toBe(5);
    expect(roundWindow(5, RULES.roundMs).endsAt.getTime()).toBe(RULES.roundMs * 6);
  });
  it('a callout seen mid-round first counts in the next round', () => {
    expect(earliestEligibleRound(new Date(RULES.roundMs * 5 + 1), RULES.roundMs)).toBe(6);
    expect(earliestEligibleRound(new Date(RULES.roundMs * 5), RULES.roundMs)).toBe(5);
  });
});

describe('evaluateWallet', () => {
  it('accepts a holder with a mature callout', () => {
    const e = evalA([callout()]);
    expect(e.eligible).toBe(true);
    expect(e.views).toBe(500n);
  });
  it('rejects a wallet with no callout', () => {
    expect(evalA([]).reasons).toContain('NO_CALLOUT');
  });
  it('rejects a callout first seen during the round', () => {
    const e = evalA([callout({ firstSeenAt: new Date(startsAt.getTime() + 1) })]);
    expect(e.reasons).toContain('CALLOUT_TOO_NEW');
    expect(e.views).toBe(0n);
  });
  it('rejects a balance that dipped below the minimum', () => {
    const e = evalA([callout()], { balanceAtStart: MIN, balanceAtEnd: MIN, minBalance: MIN - 1n, hadOutflow: false });
    expect(e.reasons).toContain('BELOW_MINIMUM');
  });
  it('rejects any sale or transfer out, even when still above the minimum', () => {
    const e = evalA([callout()], holding(MIN * 10n, true));
    expect(e.reasons).toEqual(['OUTFLOW_DURING_ROUND']);
  });
  it('rejects wallets at or above 5% of supply', () => {
    expect(evalA([callout()], holding(SUPPLY / 20n)).reasons).toContain('OVER_SUPPLY_CAP');
    expect(evalA([callout()], holding(SUPPLY / 20n - 1n)).eligible).toBe(true);
  });
  it('sums only mature callouts for one wallet', () => {
    const e = evalA([callout(), callout({ id: 'c2', views: 100n }), callout({ id: 'c3', views: 999n, firstSeenAt: new Date(startsAt.getTime() + 5) })]);
    expect(e.views).toBe(600n);
    expect(e.calloutIds).toEqual(['c1', 'c2']);
  });
});

describe('detectAnomalies', () => {
  it('flags view spikes, decreases and changed attribution', () => {
    const previous = [callout({ id: 'a', views: 100n }), callout({ id: 'b', views: 100n }), callout({ id: 'c', views: 100n })];
    const flags = detectAnomalies({
      roundId: 1, previous,
      current: [{ id: 'a', wallet: 'A', views: 5000n }, { id: 'b', wallet: 'A', views: 50n }, { id: 'c', wallet: 'Z', views: 110n }],
    });
    expect(flags.map((f) => f.kind).sort()).toEqual(['DUPLICATE_ATTRIBUTION', 'VIEWS_DECREASED', 'VIEW_SPIKE']);
  });
  it('stays quiet for ordinary growth', () => {
    expect(detectAnomalies({ roundId: 1, previous: [callout({ views: 100n })], current: [{ id: 'c1', wallet: 'A', views: 180n }] })).toEqual([]);
  });
});
