/** Rounds are fixed windows of wall-clock time. The id is the window index since the Unix epoch. */

export function roundIdAt(time: Date, roundMs: number): number {
  return Math.floor(time.getTime() / roundMs);
}

export function roundWindow(id: number, roundMs: number): { startsAt: Date; endsAt: Date } {
  return { startsAt: new Date(id * roundMs), endsAt: new Date((id + 1) * roundMs) };
}

/** The first round a callout first seen at `firstSeenAt` can be paid for: the next round that starts at or after it. */
export function earliestEligibleRound(firstSeenAt: Date, roundMs: number): number {
  return Math.ceil(firstSeenAt.getTime() / roundMs);
}
