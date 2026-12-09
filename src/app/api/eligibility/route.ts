import { Connection, PublicKey } from '@solana/web3.js';
import { NextResponse, type NextRequest } from 'next/server';
import { earliestEligibleRound, roundIdAt, roundWindow } from '@/engine/rounds';
import { getSql, hasDatabase } from '@/lib/db';
import { site } from '@/lib/site';
import { SolanaHoldings } from '../../../../worker/adapters/holdings';

export const dynamic = 'force-dynamic';

type State = 'pass' | 'fail' | 'unknown';
interface CheckLine { label: string; state: State; detail: string }

// Small per-instance limiter. Put a real rate limit in front of this route in production (see docs/SECURITY.md).
const hits = new Map<string, number[]>();
function limited(ip: string): boolean {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < 60_000);
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 5000) hits.clear();
  return recent.length > 12;
}

const tokens = (base: bigint, decimals: number) => (base / 10n ** BigInt(decimals)).toLocaleString('en-US');
const time = (d: Date) => d.toLocaleString('en-US', { hour: '2-digit', minute: '2-digit', timeZone: 'UTC', timeZoneName: 'short' });

export async function GET(req: NextRequest) {
  const wallet = (req.nextUrl.searchParams.get('wallet') ?? '').trim();
  let key: PublicKey;
  try {
    if (wallet.length < 32 || wallet.length > 44) throw new Error('length');
    key = new PublicKey(wallet);
  } catch {
    return NextResponse.json({ error: 'That is not a valid Solana wallet address. Check it and paste it again.' }, { status: 400 });
  }
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
  if (limited(ip)) return NextResponse.json({ error: 'Too many checks from this connection. Wait a minute and try again.' }, { status: 429 });

  const min = site.minHolding.toLocaleString('en-US');
  const rpc = process.env.SOLANA_RPC_URL;
  if (!site.mint || !rpc) {
    return NextResponse.json({
      verdict: 'unknown',
      summary: `Wallet checks open when $${site.ticker} launches.`,
      checks: [
        { label: 'Token balance', state: 'unknown', detail: 'The token has not been created yet, so there is no balance to read.' },
        { label: 'Minimum holding', state: 'unknown', detail: `You will need at least ${min} $${site.ticker}.` },
        { label: 'Callout', state: 'unknown', detail: 'You will need a callout for the token on Pump.fun, published from this wallet.' },
        { label: 'Held for the whole round', state: 'unknown', detail: `The balance must stay at or above the minimum for a full ${site.roundMinutes}-minute round.` },
        { label: 'No sales or transfers out', state: 'unknown', detail: 'Selling or sending any amount during a round forfeits that round.' },
        { label: 'Supply limit', state: 'unknown', detail: `Wallets holding ${site.maxSupplyBps / 100}% of supply or more are excluded.` },
      ] satisfies CheckLine[],
    });
  }

  try {
    const connection = new Connection(rpc, 'confirmed');
    const holdings = new SolanaHoldings(connection, site.mint);
    const supplyInfo = await connection.getTokenSupply(new PublicKey(site.mint));
    const decimals = supplyInfo.value.decimals;
    const supply = BigInt(supplyInfo.value.amount);
    const minBase = BigInt(site.minHolding) * 10n ** BigInt(decimals);

    const roundMs = site.roundMinutes * 60_000;
    const now = new Date();
    const roundId = roundIdAt(now, roundMs);
    const { startsAt, endsAt } = roundWindow(roundId, roundMs);
    const activity = await holdings.activity(key.toBase58(), startsAt, now);
    const balance = activity.balanceAtEnd;

    const checks: CheckLine[] = [];
    checks.push({ label: 'Token balance', state: balance > 0n ? 'pass' : 'fail', detail: `${tokens(balance, decimals)} $${site.ticker} right now.` });
    const hasMin = balance >= minBase;
    checks.push({
      label: 'Minimum holding',
      state: hasMin ? 'pass' : 'fail',
      detail: hasMin ? `At or above the ${min} minimum.` : `Below the ${min} minimum by ${tokens(minBase - balance, decimals)}.`,
    });

    // Callouts come from the engine's database. Without it this check is honestly unknown.
    let calloutState: State = 'unknown';
    let calloutDetail = 'Callout data is not connected yet, so this cannot be confirmed here.';
    let firstSeen: Date | null = null;
    if (hasDatabase()) {
      try {
        const sql = getSql();
        const source = (await sql.query<any>('select data_source from engine_state where id = 1')).rows[0]?.data_source;
        if (source) {
          const rows = (await sql.query<any>('select first_seen_at, views from callout where wallet = $1 order by first_seen_at asc', [key.toBase58()])).rows;
          if (rows.length) {
            firstSeen = new Date(rows[0].first_seen_at);
            calloutState = 'pass';
            calloutDetail = `${rows.length} callout${rows.length > 1 ? 's' : ''} found, first seen ${time(firstSeen)}.`;
          } else {
            calloutState = 'fail';
            calloutDetail = 'No callout from this wallet has been seen. Publish one on the token’s Pump.fun page; it can take a couple of minutes to appear.';
          }
        }
      } catch {
        /* leave unknown */
      }
    }
    checks.push({ label: 'Callout', state: calloutState, detail: calloutDetail });

    const heldAll = activity.minBalance >= minBase;
    checks.push({
      label: 'Held for the whole round',
      state: heldAll ? 'pass' : 'fail',
      detail: heldAll
        ? `Stayed at or above the minimum since this round began at ${time(startsAt)}.`
        : `Dropped below the minimum at some point since this round began at ${time(startsAt)}.`,
    });
    checks.push({
      label: 'No sales or transfers out',
      state: activity.hadOutflow ? 'fail' : 'pass',
      detail: activity.hadOutflow ? 'Tokens left this wallet during the current round, so this round pays nothing to it.' : 'No tokens have left this wallet during the current round.',
    });
    const overCap = supply > 0n && balance * 10_000n >= supply * BigInt(site.maxSupplyBps);
    checks.push({
      label: 'Supply limit',
      state: overCap ? 'fail' : 'pass',
      detail: overCap ? `Holds ${site.maxSupplyBps / 100}% of supply or more, which is excluded.` : `Holds less than ${site.maxSupplyBps / 100}% of supply.`,
    });

    const failed = checks.some((c) => c.state === 'fail');
    const unknown = checks.some((c) => c.state === 'unknown');
    let earliest = roundId;
    if (failed) earliest = roundId + 1;
    if (firstSeen) earliest = Math.max(earliest, earliestEligibleRound(firstSeen, roundMs));
    const earliestWindow = roundWindow(earliest, roundMs);
    if (!failed && !unknown) {
      checks.push({ label: 'Earliest payout', state: 'pass', detail: `The round ending ${time(earliestWindow.endsAt)}, if nothing changes before then.` });
    } else if (hasMin && !overCap) {
      checks.push({ label: 'Earliest payout', state: 'unknown', detail: `No sooner than the round ending ${time(roundWindow(Math.max(earliest, roundId + 1), roundMs).endsAt)}, once every rule above is met for a full round.` });
    }

    return NextResponse.json({
      verdict: failed ? 'not-eligible' : unknown ? 'unknown' : 'eligible',
      summary: failed ? 'Not eligible for the current round.' : unknown ? 'Holding rules are met. The callout could not be confirmed.' : `Eligible for the round ending ${time(endsAt)}.`,
      checks,
    });
  } catch {
    return NextResponse.json({ error: 'The Solana network did not answer in time. Try the check again in a moment.' }, { status: 503 });
  }
}
