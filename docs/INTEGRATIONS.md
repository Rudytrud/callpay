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

### 1. Pump.fun callout data (blocks all distributions)

Pump.fun does not publish an API for callouts. What the engine needs:

| Needed | Publicly documented? |
| --- | --- |
| Callouts for a specific token | No |
| The wallet behind each callout | No |
| View count per callout | No |
| Callout creation time | No |
| Creator reward balance | Yes: on chain, official SDK |
| Creator reward claim instructions | Yes: official SDK |
| Creator fee recipient configuration | Yes: on chain, official SDK and IDLs |

The callout data exists only behind pump.fun's own private web endpoints, which are
undocumented and partly require a logged-in session. This project does not call them: doing so
would mean relying on endpoints that can change without notice and working around the platform's
access controls, for a system that moves money.

**What to do:** ask Pump.fun for API or partner access to callout data for your token
(pump.fun developer channel: https://t.me/pump_developers). Once you have a documented source,
implement `CalloutSource` in `worker/adapters/pump.ts` (about 30 lines) and register it.

**Until then:** the default adapter refuses to return data and the engine pauses. A development
adapter (`PUMP_ADAPTER=dev`) reads `worker/fixtures/callouts.dev.json` for devnet testing; the
worker refuses to start with it on mainnet, and the site labels its data as development data.

### 2. Launchpad

Not built beyond the "upcoming" page. Creating tokens and routing 10% of other tokens' creator
fees to buy and burn `$CALLPAY` needs its own verification (Pump.fun fee-sharing configuration
has a one-time edit policy, and buy-and-burn needs a swap path). Nothing in the site claims this
allocation is enforced.

### 3. The original logo file

The mark was redrawn as a vector from the approved image. Send the original SVG and replace the
paths in `src/components/Logo.tsx` to make it exact (the 3D rock and favicon read from the same source).

### 4. GitHub repository

`Rudytrud/callpay` was not reachable from the build session. Create it (or grant the Claude
GitHub app access) and the code can be pushed.

## Design note: what "views" means

A caller's weight is the cumulative view count of their eligible callouts when the round closes,
matching the reference mechanism. Because views accumulate, older callouts carry more weight. If
you would rather weight by views gained during the round, that is a small change in
`src/engine/eligibility.ts`, and worth deciding before launch.
