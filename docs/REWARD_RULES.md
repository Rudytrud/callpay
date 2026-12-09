# Reward rules, as implemented

All parameters come from worker configuration (`worker/config.ts`); the defaults are below.

| Parameter | Default |
| --- | --- |
| Minimum holding | 100,000 tokens |
| Round length | 10 minutes |
| Callers' share of each claim | 90% (9000 bps) |
| Operations share | 10% |
| Supply cap | wallets at 5% of supply or more are excluded |
| Minimum payout | 100,000 lamports (0.0001 SOL) |
| Minimum claim | 5,000,000 lamports (0.005 SOL) |

## Calculation

```
callers' pool   = floor(claimed × 9000 / 10000) + carry from earlier rounds
operations      = claimed − floor(claimed × 9000 / 10000)
wallet payment  = floor(pool × wallet's eligible views / total eligible views)
```

Example: 10 SOL claimed gives a 9 SOL pool and 1 SOL for operations. A caller with 10% of
eligible views receives 0.9 SOL.

All arithmetic is integer lamports (`bigint`). There is no floating point anywhere in the path.

## Edge cases

- **Rounding.** Shares are rounded down. The leftover lamports are carried into the next pool.
- **Minimum payout.** A share below the minimum is not sent and is carried into the next pool.
- **Several callouts from one wallet.** Their views are added; the wallet is paid once.
- **New callouts.** A callout counts from the first round that starts at or after the moment the
  engine first saw it.
- **Failed transfers.** Retried up to 5 times. After that the payment is marked failed and its
  lamports are carried into the next pool. Never sent twice.
- **No eligible callers.** Nothing is claimed; fees stay in the creator vault for a later round.
- **Vault below the minimum claim.** Same: nothing is claimed.
- **Worker offline.** Rounds that closed while the worker was down are skipped, not paid from
  stale data. Their fees remain in the vault and are shared in the next round.
- **Transaction fees** for claims and payouts are paid by the reward wallet, out of the
  operations share.
- **Carry is only paid out alongside a claim.** If a round has no claim, the carry waits.

## Round lifecycle

`OPEN → CLOSED → CLAIMING → CLAIMED → ALLOCATED → RECONCILED`, or `SKIPPED` / `DRY_RUN`.
Each step records its intent before acting, so the engine can be stopped at any point and resume.
