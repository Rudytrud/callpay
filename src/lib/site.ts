/** Public, non-secret settings. Safe to ship to the browser. */
const env = (value: string | undefined, fallback: string) => (value && value.trim() ? value.trim() : fallback);

export const site = {
  name: 'CallPay',
  ticker: env(process.env.NEXT_PUBLIC_TICKER, 'CALLPAY'),
  mint: env(process.env.NEXT_PUBLIC_TOKEN_MINT, ''),
  cluster: env(process.env.NEXT_PUBLIC_SOLANA_CLUSTER, 'devnet') as 'devnet' | 'mainnet-beta',
  minHolding: Number(env(process.env.NEXT_PUBLIC_MIN_HOLDING, '100000')),
  roundMinutes: Number(env(process.env.NEXT_PUBLIC_ROUND_MINUTES, '10')),
  callerBps: Number(env(process.env.NEXT_PUBLIC_CALLER_BPS, '9000')),
  maxSupplyBps: Number(env(process.env.NEXT_PUBLIC_MAX_SUPPLY_BPS, '500')),
  xUrl: env(process.env.NEXT_PUBLIC_X_URL, ''),
  telegramUrl: env(process.env.NEXT_PUBLIC_TELEGRAM_URL, ''),
  launchpadEnabled: process.env.NEXT_PUBLIC_LAUNCHPAD_ENABLED === 'true',
};

export const callerPercent = site.callerBps / 100;
export const opsPercent = 100 - callerPercent;
export const pumpUrl = site.mint ? `https://pump.fun/coin/${site.mint}` : 'https://pump.fun';

export function solscanTx(signature: string): string {
  return `https://solscan.io/tx/${signature}${site.cluster === 'devnet' ? '?cluster=devnet' : ''}`;
}
export function solscanAccount(address: string): string {
  return `https://solscan.io/account/${address}${site.cluster === 'devnet' ? '?cluster=devnet' : ''}`;
}
