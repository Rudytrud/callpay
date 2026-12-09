import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { fbm, ridged, simplex, smooth } from './noise';

/** The river's course through the valley, as [x, z]. It runs away from the viewer toward -z. */
const COURSE: [number, number][] = [
  [34, 150], [27, 78], [10, 18], [-13, -40], [15, -98], [-9, -156], [12, -214],
  [-5, -276], [9, -344], [-1, -424], [5, -520], [0, -660],
];

export const riverCurve = new THREE.CatmullRomCurve3(COURSE.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'catmullrom', 0.5);

const SAMPLES = 700;
const samples = riverCurve.getSpacedPoints(SAMPLES);
export const RIVER_LENGTH = riverCurve.getLength();

/** Half the river's width: broad in the foreground, a bright thread in the distance. */
export function riverHalfWidth(t: number): number {
  return 11.5 - 8.7 * smooth(0.02, 0.5, t) + 1.2 * Math.sin(t * 40) * (1 - t) * 0.4;
}

/** Distance from a point to the river centreline, and how far along the river that is (0..1). */
export function riverDistance(x: number, z: number): { d: number; t: number; rx: number } {
  const guess = Math.round(((150 - z) / 810) * SAMPLES);
  const from = Math.max(0, guess - 90);
  const to = Math.min(SAMPLES, guess + 90);
  let best = Infinity, at = from;
  for (let i = from; i <= to; i++) {
    const dx = samples[i].x - x, dz = samples[i].z - z;
    const d2 = dx * dx + dz * dz;
    if (d2 < best) { best = d2; at = i; }
  }
  return { d: Math.sqrt(best), t: at / SAMPLES, rx: samples[at].x };
}

export const OVERLOOK = { x: -33, z: 114 };

/** Ground height at a point. Water level is 0. */
export function heightAt(x: number, z: number): number {
  const { d, t, rx } = riverDistance(x, z);
  const hw = riverHalfWidth(t);
  const bank = smooth(hw * 0.85, hw + 8, d);
  let h = -2.4 + bank * 3.4;

  const rise = smooth(hw + 14, 290, d);
  const peaks = ridged(x * 0.0040 + 3.1, z * 0.0040 - 1.7, 3) * 0.8 + (fbm(x * 0.0026 - 4, z * 0.0026 + 9, 2) + 0.5) * 0.25;
  const side = x > rx ? 1.22 : 0.95; // the right-hand range stands taller, as in the reference
  h += Math.pow(rise, 1.15) * (22 + 150 * peaks * peaks) * side;
  h += (fbm(x * 0.021, z * 0.021) + 0.25) * 9 * smooth(hw + 10, 80, d);
  // The overlook: a rocky knoll above the first bend, where the journey starts.
  const ox = x - OVERLOOK.x, oz = z - OVERLOOK.z;
  h += 16 * Math.exp(-(ox * ox + oz * oz) / (2 * 21 * 21));
  h += fbm(x * 0.09, z * 0.09, 3) * 1.4 * bank;
  h += simplex(x * 0.35, z * 0.35) * 0.22 * bank;
  return h;
}

export const WORLD = { minX: -400, maxX: 400, minZ: -660, maxZ: 150 };

export function buildTerrain(quality: 'high' | 'low'): THREE.BufferGeometry {
  const nx = quality === 'high' ? 360 : 170;
  const nz = quality === 'high' ? 380 : 180;
  const width = WORLD.maxX - WORLD.minX, depth = WORLD.maxZ - WORLD.minZ;
  const geo = new THREE.PlaneGeometry(width, depth, nx, nz);
  geo.rotateX(-Math.PI / 2);
  geo.translate((WORLD.minX + WORLD.maxX) / 2, 0, (WORLD.minZ + WORLD.maxZ) / 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const river = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    // Pull vertices toward the river so the valley floor gets most of the detail.
    const x0 = pos.getX(i);
    const x = Math.sign(x0) * Math.pow(Math.abs(x0) / 400, 1.3) * 400;
    const z = pos.getZ(i);
    const { d, t } = riverDistance(x, z);
    pos.setX(i, x);
    pos.setY(i, heightAt(x, z));
    river[i] = Math.max(0, d - riverHalfWidth(t));
  }
  geo.setAttribute('aRiver', new THREE.BufferAttribute(river, 1));
  geo.computeVertexNormals();
  return geo;
}

/** A ribbon that follows the river. uv.x runs bank to bank, uv.y is distance along the river in world units. */
export function buildRiver(widthScale: number, y: number, segments = 520): THREE.BufferGeometry {
  const positions: number[] = [], uvs: number[] = [], index: number[] = [];
  const up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const p = riverCurve.getPointAt(t);
    const side = new THREE.Vector3().crossVectors(riverCurve.getTangentAt(t), up).normalize();
    const hw = riverHalfWidth(t) * widthScale;
    positions.push(p.x - side.x * hw, y, p.z - side.z * hw, p.x + side.x * hw, y, p.z + side.z * hw);
    uvs.push(0, t * RIVER_LENGTH, 1, t * RIVER_LENGTH);
    if (i < segments) {
      const a = i * 2;
      index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(index);
  return geo;
}

/** One pine: three stacked, slightly irregular tiers. Instanced thousands of times. */
export function buildPine(): THREE.BufferGeometry {
  const tiers = [
    { r: 1.0, h: 1.5, y: 0.75 },
    { r: 0.78, h: 1.4, y: 1.55 },
    { r: 0.54, h: 1.3, y: 2.3 },
    { r: 0.3, h: 1.1, y: 3.0 },
  ].map(({ r, h, y }) => {
    const g = new THREE.ConeGeometry(r, h, 7, 1, true);
    g.translate(0, y, 0);
    return g;
  });
  const merged = mergeGeometries(tiers)!;
  tiers.forEach((g) => g.dispose());
  return merged;
}

export interface TreePlacement { matrices: Float32Array; glow: Float32Array; count: number }

/** Scatters pines on gentle slopes below the treeline, thinning with height. */
export function placeTrees(target: number, keepClear: THREE.Vector3[] = []): TreePlacement {
  const matrices = new Float32Array(target * 16);
  const glow = new Float32Array(target);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
  const axis = new THREE.Vector3(0, 1, 0);
  let seed = 9127;
  const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  let count = 0;
  for (let tries = 0; tries < target * 14 && count < target; tries++) {
    // Denser near the viewer's path, sparser far out.
    const z = WORLD.maxZ - Math.pow(rand(), 1.25) * (WORLD.maxZ - WORLD.minZ) * 0.9;
    const x = (rand() * 2 - 1) * (40 + rand() * 190);
    const { d, t } = riverDistance(x, z);
    if (d < riverHalfWidth(t) + 3.5) continue;
    if (keepClear.some((c) => (c.x - x) ** 2 + (c.z - z) ** 2 < 11 * 11)) continue;
    if ((x - OVERLOOK.x) ** 2 + (z - OVERLOOK.z) ** 2 < 30 * 30) continue;
    const h = heightAt(x, z);
    if (h < 0.6 || h > 70) continue;
    const slope = Math.hypot(heightAt(x + 1.5, z) - h, heightAt(x, z + 1.5) - h) / 1.5;
    if (slope > 0.95) continue;
    const grove = fbm(x * 0.018 + 20, z * 0.018 - 8, 3);
    if (grove < -0.2 + (h / 70) * 0.5) continue;
    const size = 0.75 + rand() * 0.75;
    p.set(x, h - 0.25, z);
    q.setFromAxisAngle(axis, rand() * Math.PI * 2);
    s.set(size * (0.85 + rand() * 0.3), size * (1.1 + rand() * 0.8), size * (0.85 + rand() * 0.3));
    m.compose(p, q, s);
    m.toArray(matrices, count * 16);
    glow[count] = Math.exp(-Math.max(0, d - riverHalfWidth(t)) * 0.07);
    count++;
  }
  return { matrices, glow, count };
}

/** A weathered boulder: a displaced, flattened sphere. */
export function buildRock(seed: number): THREE.BufferGeometry {
  const raw = new THREE.IcosahedronGeometry(1, 12);
  raw.deleteAttribute('normal');
  raw.deleteAttribute('uv');
  const geo = mergeVertices(raw);
  raw.dispose();
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const n = ridged(v.x * 0.9 + seed, v.y * 0.9 + v.z * 0.7 - seed, 3) * 0.2 + fbm(v.x * 2.2 + seed, v.z * 2.2 + v.y * 1.6, 3) * 0.08;
    v.multiplyScalar(0.8 + n);
    // A worn, nearly flat top, so a mark cut into it reads cleanly.
    const top = 0.5 + fbm(v.x * 2 + seed, v.z * 2, 2) * 0.03;
    pos.setXYZ(i, v.x, Math.min(v.y, top) * 0.62, v.z);
  }
  geo.computeVertexNormals();
  return geo;
}
