# CallPay

Every call counts. A reward layer for Pump.fun callers: holders of `$CALLPAY` who publish a callout
for the token share its creator fees, paid in SOL every round.

This repository holds the website, the public dashboard and the reward engine.

> **Status: pre-launch.** The site and engine are built and tested, but nothing here has moved
> real funds. Payouts are off by default. Callouts come from the official Pump.fun Developer API,
> which needs a key in `PUMP_API_KEY`. See [docs/INTEGRATIONS.md](docs/INTEGRATIONS.md) for exactly what is
> verified and what is blocked.

## What is in here

| Path | What it is |
| --- | --- |
| `src/app` | Next.js site: `/` (scroll journey), `/app`, `/app/leaderboard`, `/app/payouts`, `/app/launch`, `/rules` |
| `src/components/scene` | The 3D valley: procedural terrain, river shader, camera route, static fallback |
| `src/engine` | Reward engine core. Pure TypeScript, no I/O: rounds, eligibility, lamport maths, the idempotent round runner |
| `worker` | The long-running process: Solana and Pump adapters, Postgres store |
| `db/migrations` | SQL schema |
| `tests` | 57 automated tests, including the store against a real (embedded) Postgres |
| `docs` | Rules, security, integrations and blockers |

## Run it locally

```bash
npm install
cp .env.example .env.local      # every value is optional for the website
npm run dev                     # http://localhost:3000
npm test                        # engine + database tests
```

With no database configured the site shows its waiting-for-launch state: zeros, empty tables and
a note saying so. It never shows sample numbers.

## Configure the real token and reward wallet

1. **Launch the token on Pump.fun** from the wallet that will be the reward wallet, or set that
   wallet as the creator-fee recipient. The engine claims creator fees for the reward wallet's
   own address, so the two must be the same wallet.
2. **Create the reward wallet on the worker host**, not on your laptop:
   ```bash
   solana-keygen new --outfile /etc/callpay/reward-wallet.json
   chmod 600 /etc/callpay/reward-wallet.json
   ```
   Use a fresh wallet that holds nothing else. Fund it with a little SOL for fees.
3. **Set the mint** in two places: `NEXT_PUBLIC_TOKEN_MINT` for the website, `TOKEN_MINT` for the
   worker. On start the worker checks the address is a real mint and that `TOKEN_DECIMALS` matches.
4. **Set `SOLANA_RPC_URL`** (Helius or similar) for both. The website uses it for wallet checks.
5. Optionally set `OPS_WALLET` to have the operations share sent out each round. If unset it
   stays in the reward wallet.

## Deploy

**Database** (managed Postgres, e.g. Neon or Supabase):

```bash
DATABASE_URL=postgres://... npm run db:migrate
```

Create two users: one with write access for the worker, one read-only for the website.

**Website** on Vercel: import the repo, set the `NEXT_PUBLIC_*` values, `DATABASE_URL` (read-only
user) and `SOLANA_RPC_URL`. Do not put any worker variable on Vercel.

**Reward engine** on a VPS (it must run continuously; it does not depend on any browser tab):

```bash
git clone <repo> && cd callpay && npm ci
# put the worker variables from .env.example in /etc/callpay/worker.env (chmod 600)
pm2 start "npm run worker" --name callpay-engine --env-file /etc/callpay/worker.env   # or a systemd unit
```

Run one instance. A second instance is harmless (a database lock lets only one work at a time)
but pointless.

## Going live, in order

1. Devnet, `PUMP_ADAPTER=dev`, `PAYOUTS_ENABLED=false`: watch rounds close as `DRY_RUN`.
2. Devnet, `PAYOUTS_ENABLED=true`: real devnet transfers. Kill the worker mid-round a few times
   and confirm no wallet is paid twice.
3. Get a Pump.fun API key, set `PUMP_ADAPTER=pump`, and check the first runs against the app (see `docs/INTEGRATIONS.md`).
4. Mainnet with `PAYOUTS_ENABLED=false` for at least a day of dry runs.
5. Only then set `PAYOUTS_ENABLED=true` **and** `MAINNET_PAYOUTS_APPROVED=I-APPROVE-MAINNET-PAYOUTS`.
   Either one missing keeps mainnet in dry-run.

## Stack notes

Next.js 14, TypeScript, Tailwind, React Three Fiber, Three.js, GSAP ScrollTrigger, custom GLSL.
Backend: Node, TypeScript, Postgres, `@solana/web3.js`, the official `@pump-fun/pump-sdk`.

Two deliberate departures from the suggested stack:

- **Plain SQL (`pg`) instead of Prisma.** The engine's safety rests on a few precise statements
  (row locks, a conditional upsert for the worker lock, a unique constraint on payments). Written
  as SQL they are tested here against a real Postgres engine.
- **A Postgres lease lock instead of Redis.** One worker, one lock row; nothing else to run.

The landscape is generated in code (terrain, river, pines, sky, mist), so there are no model or
texture downloads and no third-party assets to license. It is stylised-realistic, not photoreal.
