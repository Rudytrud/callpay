const LAMPORTS_PER_SOL = 1_000_000_000n;

/** Formats lamports as SOL without going through floating point. */
export function formatSol(lamports: bigint | string, maxDecimals = 4): string {
  const value = typeof lamports === 'string' ? BigInt(lamports) : lamports;
  const whole = value / LAMPORTS_PER_SOL;
  const fraction = (value % LAMPORTS_PER_SOL).toString().padStart(9, '0').slice(0, maxDecimals).replace(/0+$/, '');
  return `${whole.toLocaleString('en-US')}${fraction ? `.${fraction}` : ''}`;
}

export function formatCount(value: bigint | number | string): string {
  return BigInt(value).toLocaleString('en-US');
}

export function shortAddress(address: string, size = 4): string {
  return address.length <= size * 2 + 1 ? address : `${address.slice(0, size)}…${address.slice(-size)}`;
}

export function formatPercentBps(bps: number): string {
  return `${(bps / 100).toFixed(bps % 100 === 0 ? 0 : 2)}%`;
}

export function formatDateTime(date: Date | string): string {
  return new Date(date).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'UTC', timeZoneName: 'short' });
}
