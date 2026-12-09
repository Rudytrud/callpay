import type { Allocation, Callout, EngineState, Flag, Payment, Round, RoundEntry, RoundPhase, Store, StoredCallout } from './types';

/** In-memory Store used by the automated tests. Mirrors the constraints of the Postgres schema. */
export class MemoryStore implements Store {
  locks = new Map<string, { owner: string; expiresAt: number }>();
  callouts = new Map<string, StoredCallout>();
  rounds = new Map<number, Round>();
  entries = new Map<number, RoundEntry[]>();
  payments: Payment[] = [];
  state: EngineState = { carryLamports: 0n, pausedReason: null, lastTickAt: null };
  flags: Flag[] = [];
  private seq = 0;

  async acquireLock(key: string, owner: string, ttlMs: number) {
    const held = this.locks.get(key);
    if (held && held.owner !== owner && held.expiresAt > Date.now()) return false;
    this.locks.set(key, { owner, expiresAt: Date.now() + ttlMs });
    return true;
  }
  async releaseLock(key: string, owner: string) {
    if (this.locks.get(key)?.owner === owner) this.locks.delete(key);
  }

  async upsertCallouts(callouts: Callout[], seenAt: Date) {
    for (const c of callouts) {
      const old = this.callouts.get(c.id);
      this.callouts.set(c.id, { ...c, firstSeenAt: old?.firstSeenAt ?? seenAt, lastSeenAt: seenAt });
    }
  }
  async purgeCallouts(before: Date) {
    for (const [id, c] of this.callouts) if (c.lastSeenAt < before) this.callouts.delete(id);
  }
  async listCallouts() {
    return [...this.callouts.values()];
  }

  async ensureRound(id: number, startsAt: Date, endsAt: Date) {
    if (!this.rounds.has(id)) this.rounds.set(id, { id, startsAt, endsAt, phase: 'OPEN', claimAttempts: 0 });
    return { ...this.rounds.get(id)! };
  }
  async getRound(id: number) {
    const r = this.rounds.get(id);
    return r ? { ...r } : null;
  }
  async listRoundsInPhases(phases: RoundPhase[]) {
    return [...this.rounds.values()].filter((r) => phases.includes(r.phase)).sort((a, b) => a.id - b.id).map((r) => ({ ...r }));
  }
  async updateRound(id: number, patch: Partial<Round>) {
    this.rounds.set(id, { ...this.rounds.get(id)!, ...patch });
  }

  async saveEntries(roundId: number, entries: RoundEntry[]) {
    this.entries.set(roundId, entries);
  }
  async listEntries(roundId: number) {
    return this.entries.get(roundId) ?? [];
  }

  async allocate(roundId: number, a: Allocation) {
    const round = this.rounds.get(roundId)!;
    if (round.phase !== 'CLAIMED') return;
    for (const p of a.payments) {
      if (this.payments.some((x) => x.roundId === roundId && x.wallet === p.wallet && x.kind === p.kind)) {
        throw new Error('Unique constraint: (roundId, wallet, kind)');
      }
      this.payments.push({ id: `p${++this.seq}`, roundId, ...p, status: 'PENDING', attempts: 0 });
    }
    this.state.carryLamports = a.carryOutLamports;
    this.rounds.set(roundId, {
      ...round,
      phase: 'ALLOCATED',
      poolLamports: a.poolLamports,
      opsLamports: a.opsLamports,
      carryInLamports: a.carryInLamports,
      carryOutLamports: a.carryOutLamports,
      totalEligibleViews: a.totalEligibleViews,
    });
  }
  async listPayments(roundId: number) {
    return this.payments.filter((p) => p.roundId === roundId).map((p) => ({ ...p }));
  }
  async updatePayments(ids: string[], patch: Partial<Payment>) {
    this.payments = this.payments.map((p) => (ids.includes(p.id) ? { ...p, ...patch } : p));
  }
  async abandonPayment(id: string) {
    const p = this.payments.find((x) => x.id === id)!;
    if (p.status === 'FAILED' || p.status === 'CONFIRMED') return;
    p.status = 'FAILED';
    this.state.carryLamports += p.lamports;
  }

  async getState() {
    return { ...this.state };
  }
  async setState(patch: Partial<EngineState>) {
    this.state = { ...this.state, ...patch };
  }
  async addFlags(flags: Flag[]) {
    this.flags.push(...flags);
  }
}
