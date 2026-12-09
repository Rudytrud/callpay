/** Deterministic 2D simplex noise and fractal helpers used to build the valley on the CPU. */
const F2 = 0.5 * (Math.sqrt(3) - 1);
const G2 = (3 - Math.sqrt(3)) / 6;
const GRAD = [1, 1, -1, 1, 1, -1, -1, -1, 1, 0, -1, 0, 0, 1, 0, -1];

const perm = new Uint8Array(512);
{
  let seed = 83471;
  const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const p = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [p[i], p[j]] = [p[j], p[i]];
  }
  for (let i = 0; i < 512; i++) perm[i] = p[i & 255];
}

export function simplex(x: number, y: number): number {
  const s = (x + y) * F2;
  const i = Math.floor(x + s);
  const j = Math.floor(y + s);
  const t = (i + j) * G2;
  const x0 = x - (i - t);
  const y0 = y - (j - t);
  const i1 = x0 > y0 ? 1 : 0;
  const j1 = 1 - i1;
  const x1 = x0 - i1 + G2, y1 = y0 - j1 + G2;
  const x2 = x0 - 1 + 2 * G2, y2 = y0 - 1 + 2 * G2;
  const ii = i & 255, jj = j & 255;
  let n = 0;
  const corner = (cx: number, cy: number, gi: number) => {
    const tt = 0.5 - cx * cx - cy * cy;
    if (tt > 0) {
      const g = (gi & 7) * 2;
      n += tt * tt * tt * tt * (GRAD[g] * cx + GRAD[g + 1] * cy);
    }
  };
  corner(x0, y0, perm[ii + perm[jj]]);
  corner(x1, y1, perm[ii + i1 + perm[jj + j1]]);
  corner(x2, y2, perm[ii + 1 + perm[jj + 1]]);
  return 70 * n; // roughly -1..1
}

export function fbm(x: number, y: number, octaves = 4): number {
  let sum = 0, amp = 0.5, freq = 1;
  for (let o = 0; o < octaves; o++) {
    sum += amp * simplex(x * freq, y * freq);
    amp *= 0.5;
    freq *= 2.03;
  }
  return sum;
}

/** Sharp ridgelines, 0..1. */
export function ridged(x: number, y: number, octaves = 5): number {
  let sum = 0, amp = 0.5, freq = 1, prev = 1;
  for (let o = 0; o < octaves; o++) {
    let n = 1 - Math.abs(simplex(x * freq, y * freq));
    n *= n;
    sum += n * amp * prev;
    prev = n;
    amp *= 0.5;
    freq *= 2.07;
  }
  return Math.min(1, sum * 1.25);
}

export const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
