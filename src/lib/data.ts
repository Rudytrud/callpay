import 'server-only';
import { getSql, hasDatabase } from './db';
import { site } from './site';

/**
 * Read side of the public site. Everything here comes from the reward engine's database.
 * With no database, or before the engine has run, the site shows a waiting-for-launch state
 * with zeros. Nothing is ever filled in with sample numbers.
 */
export type DataStatus = 'prelaunch' | 'dev' | 'live' | 'unavailable';

export interface Overview {
  status: DataStatus;
  pausedReason: string | null;
  totalDistributedLamports: string;
  poolLamports: string;
  eligibleCallers: number;
  eligibleViews: string;
  nextPayoutAt: string | null;
  completedDistributions: number;
  lastTickAt: string | null;
}

const EMPTY: Overview = {
  status: 'prelaunch', pausedReason: null, totalDistributedLamports: '0', poolLamports: '0', eligibleCallers: 0,
  eligibleViews: '0', nextPayoutAt: null, completedDistributions: 0, lastTickAt: null,
};

function statusOf(source: string | null): DataStatus {
  return source === 'live' ? 'live' : source === 'dev' ? 'dev' : 'prelaunch';
}

export async function getOverview(): Promise<Overview> {
  if (!hasDatabase()) return EMPTY;
  try {
    const sql = getSql();
    const state = (await sql.query<any>('select * from engine_state where id = 1')).rows[0];
    if (!state?.data_source) return EMPTY;
    const paid = (await sql.query<any>("select coalesce(sum(lamports), 0) as total from payment where status = 'CONFIRMED' and kind = 'CALLER'")).rows[0];
    const rounds = (await sql.query<any>("select count(*) as n from round where phase = 'RECONCILED'")).rows[0];
    const latest = (await sql.query<any>('select max(round_id) as id from round_entry')).rows[0];
    const entries = latest?.id == null ? { n: 0, views: 0 } : (await sql.query<any>(
      'select count(*) as n, coalesce(sum(views), 0) as views from round_entry where round_id = $1 and eligible', [latest.id],
    )).rows[0];
    const claimable = BigInt(state.claimable_lamports ?? 0);
    const pool = (claimable * BigInt(site.callerBps)) / 10_000n + BigInt(state.carry_lamports ?? 0);
    const roundMs = site.roundMinutes * 60_000;
    return {
      status: statusOf(state.data_source),
      pausedReason: state.paused_reason,
      totalDistributedLamports: String(paid.total),
      poolLamports: pool.toString(),
      eligibleCallers: Number(entries.n),
      eligibleViews: String(entries.views),
      nextPayoutAt: state.paused_reason ? null : new Date((Math.floor(Date.now() / roundMs) + 1) * roundMs).toISOString(),
      completedDistributions: Number(rounds.n),
      lastTickAt: state.last_tick_at ? new Date(state.last_tick_at).toISOString() : null,
    };
  } catch {
    return { ...EMPTY, status: 'unavailable' };
  }
}

export interface LeaderboardRow {
  rank: number;
  wallet: string;
  username: string | null;
  views: string;
  eligible: boolean;
  reasons: string[];
  shareBps: number;
  earnedLamports: string;
  calloutUrl: string | null;
}

export interface Page<T> { status: DataStatus; rows: T[]; page: number; pages: number; total: number }

export const PAGE_SIZE = 25;

export async function getLeaderboard(page: number): Promise<Page<LeaderboardRow>> {
  const empty: Page<LeaderboardRow> = { status: 'prelaunch', rows: [], page: 1, pages: 1, total: 0 };
  if (!hasDatabase()) return empty;
  try {
    const sql = getSql();
    const state = (await sql.query<any>('select data_source from engine_state where id = 1')).rows[0];
    if (!state?.data_source) return empty;
    const latest = (await sql.query<any>('select max(round_id) as id from round_entry')).rows[0]?.id;
    if (latest == null) return { ...empty, status: statusOf(state.data_source) };
    const totals = (await sql.query<any>(
      'select count(*) as n, coalesce(sum(views) filter (where eligible), 0) as views from round_entry where round_id = $1', [latest],
    )).rows[0];
    const total = Number(totals.n);
    const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    const current = Math.min(Math.max(1, page), pages);
    const rows = (await sql.query<any>(
      `select e.wallet, e.username, e.views, e.eligible, e.reasons,
              (select coalesce(sum(p.lamports), 0) from payment p where p.wallet = e.wallet and p.status = 'CONFIRMED' and p.kind = 'CALLER') as earned,
              (select c.url from callout c where c.wallet = e.wallet and c.url is not null order by c.views desc limit 1) as url
       from round_entry e where e.round_id = $1
       order by e.eligible desc, e.views desc, e.wallet asc limit $2 offset $3`,
      [latest, PAGE_SIZE, (current - 1) * PAGE_SIZE],
    )).rows;
    const eligibleViews = BigInt(totals.views);
    return {
      status: statusOf(state.data_source), page: current, pages, total,
      rows: rows.map((r, i) => ({
        rank: (current - 1) * PAGE_SIZE + i + 1,
        wallet: r.wallet,
        username: r.username,
        views: String(r.views),
        eligible: r.eligible,
        reasons: r.reasons ?? [],
        shareBps: r.eligible && eligibleViews > 0n ? Number((BigInt(r.views) * 10_000n) / eligibleViews) : 0,
        earnedLamports: String(r.earned),
        calloutUrl: safeUrl(r.url),
      })),
    };
  } catch {
    return { ...empty, status: 'unavailable' };
  }
}

export interface PayoutRow {
  id: string;
  roundId: number;
  wallet: string;
  views: string;
  lamports: string;
  signature: string | null;
  status: 'CONFIRMED' | 'SUBMITTED';
  time: string;
}

export async function getPayouts(page: number): Promise<Page<PayoutRow>> {
  const empty: Page<PayoutRow> = { status: 'prelaunch', rows: [], page: 1, pages: 1, total: 0 };
  if (!hasDatabase()) return empty;
  try {
    const sql = getSql();
    const state = (await sql.query<any>('select data_source from engine_state where id = 1')).rows[0];
    if (!state?.data_source) return empty;
    const where = "kind = 'CALLER' and status in ('CONFIRMED', 'SUBMITTED')";
    const total = Number((await sql.query<any>(`select count(*) as n from payment where ${where}`)).rows[0].n);
    const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    const current = Math.min(Math.max(1, page), pages);
    const rows = (await sql.query<any>(
      `select id, round_id, wallet, views, lamports, signature, status, coalesce(confirmed_at, created_at) as time
       from payment where ${where} order by id desc limit $1 offset $2`,
      [PAGE_SIZE, (current - 1) * PAGE_SIZE],
    )).rows;
    return {
      status: statusOf(state.data_source), page: current, pages, total,
      rows: rows.map((r) => ({
        id: String(r.id), roundId: r.round_id, wallet: r.wallet, views: String(r.views), lamports: String(r.lamports),
        signature: r.signature, status: r.status, time: new Date(r.time).toISOString(),
      })),
    };
  } catch {
    return { ...empty, status: 'unavailable' };
  }
}

/** Callout links come from an outside source; only ever render https links to pump.fun. */
function safeUrl(url: string | null): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && (u.hostname === 'pump.fun' || u.hostname.endsWith('.pump.fun')) ? u.toString() : null;
  } catch {
    return null;
  }
}
