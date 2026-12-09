# Integrations: what is verified, what is blocked

Checked on 2026-12-08.

## Verified

| Item | How it was verified |
| --- | --- |
| Reward maths (90/10 split, view weighting, rounding, minimum payout, carry-forward) | Automated tests, including 200 generated cases that must balance to the lamport |
| Eligibility rules (minimum, full round, any outflow, 5% cap, new callouts wait a round) | Automated tests |
| No duplicate payments across restarts and crashes | Automated tests that kill the engine before send, after send, and replay ticks |
| Database schema, payment uniqueness, atomic allocation, worker lock | Tests run against an embedded Postgres using the real migration |
| Website builds; all six routes respond; pre-launch, empty and error states | Production build and rendered screenshots, desktop and 390px mobile |
| 3D scene renders, scroll drives the camera both ways, fallback appears without WebGL | Headless Chrome with a software renderer |
| Pump.fun callout adapter (pagination, retries, unknown views skipped, wallet resolution, partial lists refused) | Automated tests against mocked API responses |
| Pump.fun creator-fee functions exist in the official SDK | `@pump-fun/pump-sdk` 4.3.1 exports `OnlinePumpSdk.getCreatorVaultBalanceBothPrograms(creator)` and `collectCoinCreatorFeeInstructions(coinCreator, feePayer)`; the worker compiles against them |

## Written but not yet exercised against the live network

These need an RPC key and a funded devnet wallet, which this build environment did not have.

- Claiming creator fees on chain (`worker/adapters/chain.ts`).
- Sending and confirming SOL payouts.
- Reading holdings and replaying token transfers from real transactions (`worker/adapters/holdings.ts`).
  The replay logic itself is unit-tested; the RPC plumbing around it is not.
- The live branch of the wallet checker (`/api/eligibility`).
- Frame rate on real GPUs and on iPhones. Only a software renderer was available.

## Blockers

### 1. Pump.fun API key (blocks all distributions until you add it)

Callouts now come from the **official Pump.fun Developer API** (https://docs.pump.fun),
`worker/adapters/pumpApi.ts`:

| Needed | Source |
| --- | --- |
| Callouts for the token | `GET /v1/callout/coin/{mint}` (scope `content.read`) |
| View count per callout | `viewCount` on each callout |
| Callout time | `createdAt` |
| Caller's wallet | `userId`, or `GET /v1/users/{id}` when the id is not a wallet (scope `profiles.read`) |
| Creator rewards and claiming | on chain, official SDK |

The adapter is tested against mocked responses built from the published schema. It has not
been run against the live API, because that needs your key. Three things to confirm on the
first real run (watch the worker log):

1. **Wallet mapping.** The docs suggest `userId` is the account's wallet address. If it is not,
   the adapter asks the profile route. Callouts it cannot tie to a wallet are left out, never guessed.
2. **Completeness.** The docs call this route "top callouts". If it returns only a top slice
   rather than every callout, smaller callers would be missed. Compare its count with the coin's
   page in the app.
3. **View freshness.** How often `viewCount` updates is not documented.

**What to do:** sign in at https://developers.pump.fun with your pump.fun account, apply (the
first application is approved automatically), create a key with `content.read` and
`profiles.read`, and put it in `PUMP_API_KEY` on the worker host with `PUMP_ADAPTER=pump`.
Describe the purpose honestly in the application: the terms limit use to what you applied for.

**Terms that shape the build** (https://docs.pump.fun/terms/):
- Keys stay server-side; a key seen in a browser can be revoked. Only the worker uses it.
- Cached API data may be kept at most 24 hours. The engine deletes callouts not returned for
  24 hours. Round records and payments keep view totals as the basis of each payment; ask Pump
  if you want that confirmed as acceptable.
- pump.fun must be credited as the source (done on the leaderboard) and no endorsement implied.
- Default limits: 2 requests/second, 50,000/day. One tick uses a handful.

### 2. Launchpad

Not built beyond the "upcoming" page. Creating tokens and routing 10% of other tokens' creator
fees to buy and burn `$CALLPAY` needs its own verification (Pump.fun fee-sharing configuration
has a one-time edit policy, and buy-and-burn needs a swap path). Nothing in the site claims this
allocation is enforced.

### 3. The original logo file

The mark was redrawn as a vector from the approved image. Send the original SVG and replace the
paths in `src/components/Logo.tsx` to make it exact (the 3D rock and favicon read from the same source).


## Design note: what "views" means

A caller's weight is the cumulative view count of their eligible callouts when the round closes,
matching the reference mechanism. Because views accumulate, older callouts carry more weight. If
you would rather weight by views gained during the round, that is a small change in
`src/engine/eligibility.ts`, and worth deciding before launch.
