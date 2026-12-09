import { earliestEligibleRound } from './rounds';
import type { HoldingActivity, IneligibleReason, RewardRules, RoundEntry, StoredCallout } from './types';

export interface WalletEligibilityInput {
  roundId: number;
  rules: RewardRules;
  totalSupply: bigint;
  callouts: StoredCallout[];
  activity: HoldingActivity;
}

/**
 * Applies the round rules to one wallet.
 *
 * A wallet can have several callouts for the token. Views from every callout that was already
 * being tracked when the round started are added together and the wallet is paid once.
 */
export function evaluateWallet(wallet: string, input: WalletEligibilityInput): RoundEntry {
  const { rules, roundId, totalSupply, activity } = input;
  const reasons: IneligibleReason[] = [];

  const mature = input.callouts.filter((c) => earliestEligibleRound(c.firstSeenAt, rules.roundMs) <= roundId);
  if (input.callouts.length === 0) reasons.push('NO_CALLOUT');
  else if (mature.length === 0) reasons.push('CALLOUT_TOO_NEW');

  const views = mature.reduce((sum, c) => sum + c.views, 0n);
  if (mature.length > 0 && views === 0n) reasons.push('NO_VIEWS');

  if (activity.minBalance < rules.minHoldingBaseUnits) reasons.push('BELOW_MINIMUM');
  if (activity.hadOutflow) reasons.push('OUTFLOW_DURING_ROUND');
  if (totalSupply > 0n && activity.balanceAtEnd * 10_000n >= totalSupply * BigInt(rules.maxSupplyBps)) {
    reasons.push('OVER_SUPPLY_CAP');
  }

  return {
    wallet,
    username: input.callouts.find((c) => c.username)?.username ?? null,
    views,
    calloutIds: mature.map((c) => c.id),
    eligible: reasons.length === 0,
    reasons,
    balanceAtEnd: activity.balanceAtEnd,
  };
}

export const REASON_TEXT: Record<IneligibleReason, string> = {
  NO_CALLOUT: 'No callout for this token was found from this wallet.',
  CALLOUT_TOO_NEW: 'The callout was first seen after this round started. It counts from the next full round.',
  NO_VIEWS: 'The callout has no recorded views yet.',
  BELOW_MINIMUM: 'The balance dropped below the minimum holding during the round.',
  OUTFLOW_DURING_ROUND: 'Tokens were sold or transferred out during the round.',
  OVER_SUPPLY_CAP: 'The wallet holds too large a share of the total supply.',
};
