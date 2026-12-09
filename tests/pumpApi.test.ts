import { Keypair } from '@solana/web3.js';
import { describe, expect, it } from 'vitest';
import { DataUnavailableError } from '../src/engine';
import { PumpApiCallouts } from '../worker/adapters/pumpApi';

const MINT = Keypair.generate().publicKey.toBase58();
const W1 = Keypair.generate().publicKey.toBase58();
const W2 = Keypair.generate().publicKey.toBase58();

type Route = (url: URL) => { status: number; body?: unknown; headers?: Record<string, string> };

function fakeFetch(route: Route) {
  const calls: string[] = [];
  const impl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    calls.push(url.pathname + url.search);
    expect((init?.headers as Record<string, string>).Authorization).toBe('Bearer pf_live_test');
    const r = route(url);
    return new Response(r.body === undefined ? null : JSON.stringify(r.body), { status: r.status, headers: r.headers });
  }) as typeof fetch;
  return { impl, calls };
}

const make = (route: Route, extra: Partial<ConstructorParameters<typeof PumpApiCallouts>[0]> = {}) => {
  const f = fakeFetch(route);
  const src = new PumpApiCallouts({ apiKey: 'pf_live_test', fetchImpl: f.impl, sleep: async () => {}, ...extra });
  return { src, calls: f.calls };
};

describe('PumpApiCallouts', () => {
  it('reads every page and maps fields', async () => {
    const { src, calls } = make((url) => {
      if (!url.searchParams.get('cursor')) {
        return { status: 200, body: { callouts: [{ calloutId: 'a', userId: W1, coinMint: MINT, viewCount: 120, createdAt: 1_700_000_000_000, user: { username: 'alice' } }], nextCursor: 'p2' } };
      }
      return { status: 200, body: { callouts: [{ calloutId: 'b', userId: W2, coinMint: MINT, viewCount: 30 }], nextCursor: null } };
    });
    const out = await src.listCallouts(MINT);
    expect(calls).toHaveLength(2);
    expect(calls[0]).toContain(`/v1/callout/coin/${MINT}`);
    expect(out).toEqual([
      { id: 'a', wallet: W1, username: 'alice', views: 120n, createdAt: new Date(1_700_000_000_000), url: `https://pump.fun/coin/${MINT}` },
      { id: 'b', wallet: W2, username: null, views: 30n, createdAt: null, url: `https://pump.fun/coin/${MINT}` },
    ]);
  });

  it('skips callouts with unknown views instead of treating them as zero', async () => {
    const { src } = make(() => ({ status: 200, body: [{ calloutId: 'a', userId: W1, viewCount: 5 }, { calloutId: 'b', userId: W2 }] }));
    const out = await src.listCallouts(MINT);
    expect(out.map((c) => c.id)).toEqual(['a']);
  });

  it('resolves a non-wallet userId through the profile route, once', async () => {
    let profileCalls = 0;
    const { src } = make((url) => {
      if (url.pathname.startsWith('/v1/users/')) {
        profileCalls++;
        return { status: 200, body: { address: W1, username: 'bob' } };
      }
      return { status: 200, body: { callouts: [{ calloutId: 'a', userId: 'uuid-1', viewCount: 9 }, { calloutId: 'b', userId: 'uuid-1', viewCount: 4 }] } };
    });
    const out = await src.listCallouts(MINT);
    expect(out.every((c) => c.wallet === W1)).toBe(true);
    expect(profileCalls).toBe(1);
  });

  it('leaves out a callout whose author has no resolvable wallet', async () => {
    const { src } = make((url) =>
      url.pathname.startsWith('/v1/users/') ? { status: 404 } : { status: 200, body: { callouts: [{ calloutId: 'a', userId: 'ghost', viewCount: 9 }] } },
    );
    expect(await src.listCallouts(MINT)).toEqual([]);
  });

  it('ignores callouts for other coins and duplicates', async () => {
    const { src } = make(() => ({ status: 200, body: { callouts: [
      { calloutId: 'a', userId: W1, coinMint: MINT, viewCount: 1 },
      { calloutId: 'a', userId: W1, coinMint: MINT, viewCount: 1 },
      { calloutId: 'x', userId: W2, coinMint: W2, viewCount: 1 },
    ] } }));
    expect((await src.listCallouts(MINT)).map((c) => c.id)).toEqual(['a']);
  });

  it('retries on 429 and 5xx', async () => {
    let n = 0;
    const { src } = make(() => (++n < 3 ? { status: n === 1 ? 429 : 503, headers: { 'retry-after': '1' } } : { status: 200, body: [] }));
    expect(await src.listCallouts(MINT)).toEqual([]);
    expect(n).toBe(3);
  });

  it('pauses the engine on a bad key or missing scope', async () => {
    await expect(make(() => ({ status: 401 })).src.listCallouts(MINT)).rejects.toBeInstanceOf(DataUnavailableError);
    await expect(make(() => ({ status: 403, body: { requiredScope: 'content.read' } })).src.listCallouts(MINT)).rejects.toThrow('content.read');
  });

  it('refuses a partial list when there are more pages than allowed', async () => {
    const { src } = make(() => ({ status: 200, body: { callouts: [{ calloutId: String(Math.random()), userId: W1, viewCount: 1 }], nextCursor: 'more' } }), { maxPages: 3 });
    await expect(src.listCallouts(MINT)).rejects.toThrow('PUMP_API_MAX_PAGES');
  });

  it('rejects an unexpected response shape', async () => {
    await expect(make(() => ({ status: 200, body: { something: 1 } })).src.listCallouts(MINT)).rejects.toBeInstanceOf(DataUnavailableError);
  });
});
