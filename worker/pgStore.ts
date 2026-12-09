import type { Allocation, Callout, EngineState, Flag, Payment, Round, RoundEntry, RoundPhase, Store, StoredCallout } from '../src/engine';
import type { Sql } from '../src/lib/sql';

const big = (v: unknown): bigint => BigInt(v as string | number | bigint);
const bigOrNull = (v: unknown): bigint | null => (v == null ? null : big(v));
const numOrNull = (v: unknown): number | null => (v == null ? null : Number(v));

function toRound(r: any): Round {
  return {
    id: r.id,
    startsAt: r.starts_at,
    endsAt: r.ends_at,
    phase: r.phase,
    note: r.note,
    claimSignature: r.claim_signature,
    claimLastValidBlockHeight: numOrNull(r.claim_last_valid_block_height),
    claimAttempts: r.claim_attempts,
    claimedLamports: bigOrNull(r.claimed_lamports),
    poolLamports: bigOrNull(r.pool_lamports),
    opsLamports: bigOrNull(r.ops_lamports),
    carryInLamports: bigOrNull(r.carry_in_lamports),
    carryOutLamports: bigOrNull(r.carry_out_lamports),
    totalEligibleViews: bigOrNull(r.total_eligible_views),
  };
}

function toPayment(p: any): Payment {
  return {
    id: String(p.id),
    roundId: p.round_id,
    wallet: p.wallet,
    kind: p.kind,
    views: big(p.views),
    lamports: big(p.lamports),
    status: p.status,
    signature: p.signature,
    lastValidBlockHeight: numOrNull(p.last_valid_block_height),
    attempts: p.attempts,
    confirmedAt: p.confirmed_at,
  };
}

const ROUND_COLUMNS: Record<string, string> = {
  phase: 'phase', note: 'note', claimSignature: 'claim_signature', claimLastValidBlockHeight: 'claim_last_valid_block_height',
  claimAttempts: 'claim_attempts', claimedLamports: 'claimed_lamports', poolLamports: 'pool_lamports', opsLamports: 'ops_lamports',
  carryInLamports: 'carry_in_lamports', carryOutLamports: 'carry_out_lamports', totalEligibleViews: 'total_eligible_views',
};
const PAYMENT_COLUMNS: Record<string, string> = {
  status: 'status', signature: 'signature', lastValidBlockHeight: 'last_valid_block_height', attempts: 'attempts', confirmedAt: 'confirmed_at',
};
const STATE_COLUMNS: Record<string, string> = { carryLamports: 'carry_lamports', pausedReason: 'paused_reason', lastTickAt: 'last_tick_at', claimableLamports: 'claimable_lamports' };

function setClause(patch: Record<string, unknown>, columns: Record<string, string>, offset = 0) {
  const sets: string[] = [];
  const values: unknown[] = [];
  for (const [key, value] of Object.entries(patch)) {
    const column = columns[key];
    if (!column || value === undefined) continue;
    values.push(typeof value === 'bigint' ? value.toString() : value);
    sets.push(`${column} = $${values.length + offset}`);
  }
  return { sets, values };
}

/** Postgres implementation of the engine Store. */
export class PgStore implements Store {
  constructor(private readonly sql: Sql) {}

  async acquireLock(key: string, owner: string, ttlMs: number): Promise<boolean> {
    const res = await this.sql.query(
      `insert into engine_lock (key, owner, expires_at) values ($1, $2, now() + ($3 || ' milliseconds')::interval)
       on conflict (key) do update set owner = excluded.owner, expires_at = excluded.expires_at
       where engine_lock.owner = excluded.owner or engine_lock.expires_at < now()
       returning owner`,
      [key, owner, String(ttlMs)],
    );
    return res.rows.length === 1;
  }
  async releaseLock(key: string, owner: string): Promise<void> {
    await this.sql.query('delete from engine_lock where key = $1 and owner = $2', [key, owner]);
  }

  async upsertCallouts(callouts: Callout[], seenAt: Date, source: string): Promise<void> {
    await this.sql.tx(async (sql) => {
      for (const c of callouts) {
        await sql.query(
          `insert into callout (id, wallet, username, views, url, created_at, first_seen_at, last_seen_at, source)
           values ($1, $2, $3, $4, $5, $6, $7, $7, $8)
           on conflict (id) do update set wallet = excluded.wallet, username = excluded.username, views = excluded.views,
             url = excluded.url, last_seen_at = excluded.last_seen_at, source = excluded.source`,
          [c.id, c.wallet, c.username ?? null, c.views.toString(), c.url ?? null, c.createdAt ?? null, seenAt, source],
        );
      }
      await sql.query('update engine_state set data_source = $1 where id = 1', [source]);
    });
  }
  async purgeCallouts(before: Date): Promise<void> {
    await this.sql.query('delete from callout where last_seen_at < $1', [before]);
  }
  async listCallouts(): Promise<StoredCallout[]> {
    const res = await this.sql.query<any>('select * from callout');
    return res.rows.map((c) => ({
      id: c.id, wallet: c.wallet, username: c.username, views: big(c.views), url: c.url,
      createdAt: c.created_at, firstSeenAt: c.first_seen_at, lastSeenAt: c.last_seen_at,
    }));
  }

  async ensureRound(id: number, startsAt: Date, endsAt: Date): Promise<Round> {
    await this.sql.query(
      `insert into round (id, starts_at, ends_at, source) values ($1, $2, $3, (select data_source from engine_state where id = 1))
       on conflict (id) do nothing`,
      [id, startsAt, endsAt],
    );
    return (await this.getRound(id))!;
  }
  async getRound(id: number): Promise<Round | null> {
    const res = await this.sql.query('select * from round where id = $1', [id]);
    return res.rows[0] ? toRound(res.rows[0]) : null;
  }
  async listRoundsInPhases(phases: RoundPhase[]): Promise<Round[]> {
    const marks = phases.map((_, i) => `$${i + 1}`).join(', ');
    const res = await this.sql.query(`select * from round where phase in (${marks}) order by id`, phases);
    return res.rows.map(toRound);
  }
  async updateRound(id: number, patch: Partial<Round>): Promise<void> {
    const { sets, values } = setClause(patch as Record<string, unknown>, ROUND_COLUMNS, 1);
    if (sets.length) await this.sql.query(`update round set ${sets.join(', ')} where id = $1`, [id, ...values]);
  }

  async saveEntries(roundId: number, entries: RoundEntry[]): Promise<void> {
    await this.sql.tx(async (sql) => {
      await sql.query('delete from round_entry where round_id = $1', [roundId]);
      for (const e of entries) {
        await sql.query(
          `insert into round_entry (round_id, wallet, username, views, callout_ids, eligible, reasons, balance_at_end)
           values ($1, $2, $3, $4, $5::jsonb, $6, $7::jsonb, $8)`,
          [roundId, e.wallet, e.username ?? null, e.views.toString(), JSON.stringify(e.calloutIds), e.eligible, JSON.stringify(e.reasons), e.balanceAtEnd.toString()],
        );
      }
    });
  }
  async listEntries(roundId: number): Promise<RoundEntry[]> {
    const res = await this.sql.query<any>('select * from round_entry where round_id = $1', [roundId]);
    return res.rows.map((e) => ({
      wallet: e.wallet, username: e.username, views: big(e.views), calloutIds: e.callout_ids,
      eligible: e.eligible, reasons: e.reasons, balanceAtEnd: big(e.balance_at_end),
    }));
  }

  async allocate(roundId: number, a: Allocation): Promise<void> {
    await this.sql.tx(async (sql) => {
      // Lock the round row; only a round still in CLAIMED can be allocated.
      const res = await sql.query<any>("select phase from round where id = $1 for update", [roundId]);
      if (res.rows[0]?.phase !== 'CLAIMED') return;
      for (const p of a.payments) {
        await sql.query('insert into payment (round_id, wallet, kind, views, lamports) values ($1, $2, $3, $4, $5)', [
          roundId, p.wallet, p.kind, p.views.toString(), p.lamports.toString(),
        ]);
      }
      await sql.query('update engine_state set carry_lamports = $1 where id = 1', [a.carryOutLamports.toString()]);
      await sql.query(
        `update round set phase = 'ALLOCATED', pool_lamports = $2, ops_lamports = $3, carry_in_lamports = $4,
           carry_out_lamports = $5, total_eligible_views = $6 where id = $1`,
        [roundId, a.poolLamports.toString(), a.opsLamports.toString(), a.carryInLamports.toString(), a.carryOutLamports.toString(), a.totalEligibleViews.toString()],
      );
    });
  }
  async listPayments(roundId: number): Promise<Payment[]> {
    const res = await this.sql.query('select * from payment where round_id = $1 order by id', [roundId]);
    return res.rows.map(toPayment);
  }
  async updatePayments(ids: string[], patch: Partial<Payment>): Promise<void> {
    if (ids.length === 0) return;
    const { sets, values } = setClause(patch as Record<string, unknown>, PAYMENT_COLUMNS, 0);
    if (!sets.length) return;
    const marks = ids.map((_, i) => `$${values.length + i + 1}`).join(', ');
    await this.sql.query(`update payment set ${sets.join(', ')} where id in (${marks})`, [...values, ...ids.map((id) => Number(id))]);
  }
  async abandonPayment(id: string): Promise<void> {
    await this.sql.tx(async (sql) => {
      const res = await sql.query<any>(
        "update payment set status = 'FAILED' where id = $1 and status in ('PENDING', 'SUBMITTED') returning lamports",
        [Number(id)],
      );
      if (res.rows[0]) {
        await sql.query('update engine_state set carry_lamports = carry_lamports + $1 where id = 1', [big(res.rows[0].lamports).toString()]);
      }
    });
  }

  async getState(): Promise<EngineState> {
    const res = await this.sql.query<any>('select * from engine_state where id = 1');
    const s = res.rows[0];
    return { carryLamports: big(s.carry_lamports), pausedReason: s.paused_reason, lastTickAt: s.last_tick_at, claimableLamports: bigOrNull(s.claimable_lamports) };
  }
  async setState(patch: Partial<EngineState>): Promise<void> {
    const { sets, values } = setClause(patch as Record<string, unknown>, STATE_COLUMNS, 0);
    if (sets.length) await this.sql.query(`update engine_state set ${sets.join(', ')} where id = 1`, values);
  }
  async addFlags(flags: Flag[]): Promise<void> {
    for (const f of flags) {
      await this.sql.query('insert into flag (round_id, wallet, kind, detail) values ($1, $2, $3, $4)', [f.roundId, f.wallet, f.kind, f.detail]);
    }
  }
}
