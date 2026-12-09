# Security

## Keys

- The reward wallet's private key exists in one place: a file on the worker host, readable only
  by the worker's user (`chmod 600`). The worker reads the path from `REWARD_WALLET_KEYPAIR_PATH`.
- The key is never sent to the browser, never read by the website, never logged, and is not an
  environment variable (so it does not appear in process listings or hosting dashboards).
- The website has no signing capability at all. Give it a read-only database user.
- `.gitignore` excludes `.env*` and `*.keypair.json`. Do not commit keys; if one is ever
  committed, treat the wallet as compromised and rotate it.
- Use a dedicated wallet that holds only what it needs for the next few rounds.

## Payment safety

- **Mainnet is off by default.** Payouts need `PAYOUTS_ENABLED=true`, and on mainnet also the
  exact phrase `MAINNET_PAYOUTS_APPROVED=I-APPROVE-MAINNET-PAYOUTS`.
- **No duplicate payments.** Every transaction's signature is written to the database before it
  is sent. After a crash the engine asks the chain what happened to that signature. A transfer is
  signed again only once its blockhash has provably expired at finalized commitment, which means
  the first one can never land. The database also refuses a second payment row for the same
  wallet, round and kind.
- **Finality.** A payment counts as confirmed only when finalized.
- **Bounded spend.** Before paying, the engine checks that payments plus carry equal the claim
  plus the previous carry, to the lamport, and that the wallet can cover the round with a fee
  reserve. If not, it pauses.
- **Recipients are checked**: valid on-curve addresses, never the reward wallet itself.
- **Mint is checked** on worker start: it must be a token mint with the configured decimals.
- **One worker at a time**, enforced by a database lease.
- **Missing data pauses the engine.** It never estimates views or holdings.

## Abuse

Paying for views invites fake views. What exists today:

- View spikes (10x between observations), decreasing view counts and conflicting attribution are
  written to the `flag` table. With `REVIEW_HOLD=true` any flag pauses distributions until a
  person clears `engine_state.paused_reason`.
- New callouts wait a full round, wallets at 5% of supply or more are excluded, and any sale or
  transfer out forfeits the round.

What does not exist yet and should before real money flows: detection of wallets funded from a
common source (sybil clusters), and any independent check on the view counts themselves. The
engine can only be as honest as the view data it is given.

## Disclosure

The site states, in the footer of every page, in the FAQ and in the rules, that callers may be
compensated and that callouts should be treated as paid promotion. Keep that. Paying people to
promote a token without disclosure is a legal risk in many places; get advice for yours.

## Website

- The wallet checker validates input, returns no internal errors, and has a small in-memory rate
  limit. On serverless hosting that limit is per instance: add a real one (Vercel Firewall or an
  edge rate limiter) before launch, since each check costs RPC calls.
- Callout links from outside sources are rendered only if they are `https://` links to pump.fun.
- No wallet connection is requested anywhere on the site.

## Before launch checklist

- [ ] Reward wallet created on the worker host, key file `600`, backed up offline
- [ ] Website database user is read-only
- [ ] Devnet end-to-end run, including killing the worker mid-round
- [ ] At least a day of mainnet dry runs with sensible `DRY_RUN` notes
- [ ] Rate limit in front of `/api/eligibility`
- [ ] Alerts on `engine_state.paused_reason` and on the worker process being down
