import { PublicKey } from '@solana/web3.js';
import { DataUnavailableError, type Callout, type CalloutSource } from '../../src/engine';

/**
 * Callouts from the official Pump.fun Developer API (https://docs.pump.fun).
 *
 *   GET /v1/callout/coin/{mint}   scope content.read   -> callouts on the coin, with viewCount
 *   GET /v1/users/{id}            scope profiles.read  -> resolves a userId to its wallet address
 *
 * The key is server-side only (Pump revokes keys seen from a browser) and lives on the worker host.
 * Default limits: 2 requests/second, 50,000/day. One tick here costs a few requests.
 *
 * Anything this adapter cannot verify is left out rather than guessed:
 *  - a callout without viewCount ("absent means unknown, not zero") is skipped this tick;
 *  - a callout whose author cannot be resolved to a wallet is skipped;
 *  - if the list is longer than maxPages allows, the whole tick fails, because paying from a
 *    partial list would shortchange the callers that were cut off.
 */

export interface PumpApiOptions {
  apiKey: string;
  baseUrl?: string;
  pageSize?: number;
  maxPages?: number;
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  log?: (message: string, data?: Record<string, unknown>) => void;
}

type Json = Record<string, any>;

const MIN_GAP_MS = 550; // stay under 2 requests/second
const WALLET_CACHE_MS = 24 * 60 * 60 * 1000; // API terms allow caching for at most 24 hours

export class PumpApiCallouts implements CalloutSource {
  readonly label = 'live' as const;
  private readonly baseUrl: string;
  private readonly fetchImpl: typeof fetch;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly wallets = new Map<string, { wallet: string | null; at: number }>();
  private lastRequestAt = 0;

  constructor(private readonly opts: PumpApiOptions) {
    if (!opts.apiKey) throw new Error('PUMP_API_KEY is required for the Pump.fun API adapter');
    this.baseUrl = (opts.baseUrl ?? 'https://api.pump.fun/v1').replace(/\/$/, '');
    this.fetchImpl = opts.fetchImpl ?? fetch;
    this.sleep = opts.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
  }

  async listCallouts(mint: string): Promise<Callout[]> {
    const pageSize = this.opts.pageSize ?? 100;
    const maxPages = this.opts.maxPages ?? 30;
    const raw: Json[] = [];
    let cursor: string | null = null;
    for (let page = 0; ; page++) {
      if (page >= maxPages) {
        throw new DataUnavailableError(`More than ${maxPages * pageSize} callouts on the coin; raise PUMP_API_MAX_PAGES to read them all`);
      }
      const query = new URLSearchParams({ limit: String(pageSize) });
      if (cursor) query.set('cursor', cursor);
      const body = await this.get(`/callout/coin/${encodeURIComponent(mint)}?${query}`);
      const items = listOf(body);
      raw.push(...items);
      cursor = typeof body?.nextCursor === 'string' && body.nextCursor ? body.nextCursor : null;
      if (!cursor || items.length === 0) break;
    }

    const out: Callout[] = [];
    let skippedViews = 0;
    let skippedWallet = 0;
    const seen = new Set<string>();
    for (const c of raw) {
      const id = str(c.calloutId ?? c.id);
      if (!id || seen.has(id)) continue;
      seen.add(id);
      if (c.coinMint && c.coinMint !== mint) continue;
      if (typeof c.viewCount !== 'number' || !Number.isFinite(c.viewCount) || c.viewCount < 0) {
        skippedViews++;
        continue;
      }
      const wallet = await this.walletFor(c);
      if (!wallet) {
        skippedWallet++;
        continue;
      }
      out.push({
        id,
        wallet,
        username: str(c.user?.username ?? c.username ?? c.author?.username) ?? null,
        views: BigInt(Math.floor(c.viewCount)),
        createdAt: typeof c.createdAt === 'number' ? new Date(c.createdAt) : null,
        url: `https://pump.fun/coin/${mint}`,
      });
    }
    if (skippedViews || skippedWallet) {
      this.opts.log?.('Some callouts were left out this tick', { skippedViews, skippedWallet, kept: out.length });
    }
    return out;
  }

  /** The callout author's Solana wallet. userId is often the wallet itself; otherwise ask the profile route. */
  private async walletFor(c: Json): Promise<string | null> {
    const direct = [c.walletAddress, c.address, c.user?.address, c.author?.address].map(str).find(isWallet);
    if (direct) return direct;
    const userId = str(c.userId ?? c.user_uuid);
    if (!userId) return null;
    if (isWallet(userId)) return userId;

    const cached = this.wallets.get(userId);
    if (cached && Date.now() - cached.at < WALLET_CACHE_MS) return cached.wallet;
    let wallet: string | null = null;
    try {
      const profile = await this.get(`/users/${encodeURIComponent(userId)}`);
      const p = profile?.user ?? profile?.data ?? profile;
      wallet = [p?.address, p?.walletAddress, p?.wallet, p?.solanaAddress].map(str).find(isWallet) ?? null;
    } catch (err) {
      if (err instanceof DataUnavailableError && /not found/i.test(err.message)) wallet = null;
      else throw err;
    }
    this.wallets.set(userId, { wallet, at: Date.now() });
    return wallet;
  }

  private async get(path: string): Promise<Json> {
    for (let attempt = 0; attempt < 4; attempt++) {
      const wait = this.lastRequestAt + MIN_GAP_MS - Date.now();
      if (wait > 0) await this.sleep(wait);
      this.lastRequestAt = Date.now();

      let res: Response;
      try {
        res = await this.fetchImpl(`${this.baseUrl}${path}`, {
          headers: { Authorization: `Bearer ${this.opts.apiKey}`, Accept: 'application/json' },
          signal: AbortSignal.timeout(15_000),
        });
      } catch {
        await this.sleep(1000 * 2 ** attempt);
        continue;
      }
      if (res.ok) return (await res.json()) as Json;
      if (res.status === 429 || res.status >= 500) {
        const retryAfter = Number(res.headers.get('retry-after'));
        await this.sleep(Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 1000 * 2 ** attempt);
        continue;
      }
      if (res.status === 401) throw new DataUnavailableError('Pump.fun API rejected the key (401). Check PUMP_API_KEY.');
      if (res.status === 403) {
        const body = (await res.json().catch(() => ({}))) as Json;
        throw new DataUnavailableError(`Pump.fun API key lacks scope ${body.requiredScope ?? 'for this route'} (403).`);
      }
      if (res.status === 404) throw new DataUnavailableError(`Pump.fun API: not found (${path.split('?')[0]})`);
      throw new DataUnavailableError(`Pump.fun API answered ${res.status}`);
    }
    throw new DataUnavailableError('Pump.fun API did not answer after several attempts');
  }
}

function listOf(body: Json): Json[] {
  if (Array.isArray(body)) return body;
  for (const key of ['callouts', 'items', 'data', 'results']) {
    if (Array.isArray(body?.[key])) return body[key];
  }
  throw new DataUnavailableError('Pump.fun API returned callouts in an unexpected shape');
}

function str(v: unknown): string | undefined {
  return typeof v === 'string' && v.trim() ? v.trim() : undefined;
}

function isWallet(v: string | undefined): v is string {
  if (!v || v.length < 32 || v.length > 44) return false;
  try {
    return PublicKey.isOnCurve(new PublicKey(v).toBytes());
  } catch {
    return false;
  }
}
