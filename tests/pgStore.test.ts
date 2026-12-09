import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { beforeEach, describe, expect, it } from 'vitest';
import { tick, type RunnerDeps } from '../src/engine';
import type { Sql } from '../src/lib/sql';
import { replay } from '../worker/adapters/holdings';
import { PgStore } from '../worker/pgStore';
import { FakeCallouts, FakeChain, FakeHoldings, RULES } from './fakes';

/** Runs the real SQL schema and store against an embedded Postgres. */
function pgliteSql(db: PGlite): Sql {
  const wrap = (runner: { query: PGlite['query'] }): Sql => ({
    async query(text, params) {
      const res = await runner.query(text, params as any[]);
      return { rows: res.rows as any[] };
    },
    tx: (fn) => db.transaction((t) => fn(wrap(t as any))) as any,
  });
  return wrap(db);
}

const T0 = RULES.roundMs * 2000;
const at = (round: number, offsetMs = 1000) => new Date(T0 + round * RULES.roundMs + offsetMs);
const SOL = 1_000_000_000n;

let db: PGlite, store: PgStore, chain: FakeChain, deps: RunnerDeps;

beforeEach(async () => {
  db = new PGlite();
  await db.exec(readFileSync('db/migrations/0001_init.sql', 'utf8'));
  store = new PgStore(pgliteSql(db));
  chain = new FakeChain();
  const callouts = new FakeCallouts();
  callouts.list = [{ id: 'c1', wallet: 'A', views: 100n }, { id: 'c2', wallet: 'B', views: 900n }];
  deps = { store, chain, callouts, holdings: new FakeHoldings(), rules: RULES, mint: 'M', payoutsEnabled: true, opsWallet: null, reviewHold: false, feeReserveLamports: 0n, owner: 'w1' };
});

describe('PgStore with the real schema', () => {
  it('runs a full round end to end and stays idempotent across repeated ticks', async () => {
    await tick(deps, at(0));
    await tick(deps, at(1));
    chain.vault = 10n * SOL;
    for (let i = 0; i < 6; i++) await tick(deps, at(2, 1000 + i));
    const round = await store.getRound(2001);
    expect(round!.phase).toBe('RECONCILED');
    expect(round!.claimedLamports).toBe(10n * SOL);
    expect(chain.received.get('A')).toBe(900_000_000n);
    expect(chain.received.get('B')).toBe(8_100_000_000n);
    const payments = await store.listPayments(2001);
    expect(payments).toHaveLength(2);
    expect(payments.every((p) => p.status === 'CONFIRMED')).toBe(true);
  });

  it('the database rejects a second payment to the same wallet in the same round', async () => {
    await store.ensureRound(1, new Date(0), new Date(1));
    await db.query("insert into payment (round_id, wallet, kind, views, lamports) values (1, 'A', 'CALLER', 1, 10)");
    await expect(db.query("insert into payment (round_id, wallet, kind, views, lamports) values (1, 'A', 'CALLER', 1, 10)")).rejects.toThrow();
  });

  it('allocation is atomic and cannot run twice', async () => {
    await store.ensureRound(1, new Date(0), new Date(1));
    await store.updateRound(1, { phase: 'CLAIMED', claimedLamports: 100n });
    const allocation = { poolLamports: 90n, opsLamports: 10n, carryInLamports: 0n, carryOutLamports: 0n, totalEligibleViews: 1n, payments: [{ wallet: 'A', kind: 'CALLER' as const, views: 1n, lamports: 90n }] };
    await store.allocate(1, allocation);
    await store.allocate(1, allocation);
    expect(await store.listPayments(1)).toHaveLength(1);
  });

  it('only one worker can hold the lock, and an expired lease can be taken over', async () => {
    expect(await store.acquireLock('k', 'w1', 60_000)).toBe(true);
    expect(await store.acquireLock('k', 'w2', 60_000)).toBe(false);
    expect(await store.acquireLock('k', 'w1', 60_000)).toBe(true);
    await db.query("update engine_lock set expires_at = now() - interval '1 second'");
    expect(await store.acquireLock('k', 'w2', 60_000)).toBe(true);
  });

  it('an abandoned payment returns its lamports to the carry exactly once', async () => {
    await store.ensureRound(1, new Date(0), new Date(1));
    await db.query("insert into payment (round_id, wallet, kind, views, lamports) values (1, 'A', 'CALLER', 1, 500)");
    const [p] = await store.listPayments(1);
    await store.abandonPayment(p.id);
    await store.abandonPayment(p.id);
    expect((await store.getState()).carryLamports).toBe(500n);
  });
});

describe('holding replay', () => {
  const start = new Date(1_000_000), end = new Date(1_600_000);
  const t = (ms: number) => ms / 1000;
  it('reports a quiet wallet as held throughout', () => {
    expect(replay(500n, [], start, end)).toEqual({ balanceAtStart: 500n, balanceAtEnd: 500n, minBalance: 500n, hadOutflow: false });
  });
  it('detects a sale inside the round', () => {
    const r = replay(300n, [{ time: t(1_200_000), delta: -200n }], start, end);
    expect(r).toEqual({ balanceAtStart: 500n, balanceAtEnd: 300n, minBalance: 300n, hadOutflow: true });
  });
  it('ignores activity after the round when judging the round', () => {
    const r = replay(100n, [{ time: t(1_700_000), delta: -400n }], start, end);
    expect(r).toEqual({ balanceAtStart: 500n, balanceAtEnd: 500n, minBalance: 500n, hadOutflow: false });
  });
  it('treats a buy as fine but records the lower starting balance', () => {
    const r = replay(900n, [{ time: t(1_300_000), delta: 400n }], start, end);
    expect(r).toEqual({ balanceAtStart: 500n, balanceAtEnd: 900n, minBalance: 500n, hadOutflow: false });
  });
});
