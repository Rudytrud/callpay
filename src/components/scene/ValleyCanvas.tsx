'use client';

import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { LOGO_SVG } from '../Logo';
import { scrollState } from './scrollState';
import {
  HALO_FRAG, MIST_FRAG, MIST_VERT, RIVER_FRAG, RIVER_VERT, ROCK_FRAG, ROCK_VERT, SKY_FRAG, SKY_VERT,
  TERRAIN_FRAG, TERRAIN_VERT, TREE_FRAG, TREE_VERT,
} from './shaders';
import { buildPine, buildRiver, buildRock, buildTerrain, heightAt, placeTrees, riverCurve, riverDistance } from './terrain';

type Quality = 'high' | 'low';

/** The camera's route: from the overlook, down to the water, then upstream along the bends. */
const ROUTE: [number, number, number][] = [
  [-38, 24.5, 128], [-14, 15, 78], [-6, 8.5, 22], [-22, 7.0, -36], [4, 6.6, -98],
  [-18, 7.0, -152], [2, 8.5, -214], [-10, 14, -284],
];
const routeCurve = new THREE.CatmullRomCurve3(ROUTE.map((p) => new THREE.Vector3(...p)), false, 'centripetal');

function lookTarget(position: THREE.Vector3, progress: number, out: THREE.Vector3) {
  const { t } = riverDistance(position.x, position.z);
  // From the overlook the eye runs far down the valley; on the water it follows the next bend.
  const reach = THREE.MathUtils.lerp(0.34, 0.15, THREE.MathUtils.smoothstep(progress, 0.02, 0.3));
  riverCurve.getPointAt(Math.min(0.999, t + reach), out);
  out.y = THREE.MathUtils.lerp(9, 2.2, THREE.MathUtils.smoothstep(progress, 0.0, 0.3)) + Math.max(0, progress - 0.7) * 30;
  return out;
}

function createWorld(quality: Quality) {
  const time = { value: 0 };
  const sun = { value: new THREE.Vector3(0.3, 0.05, -1).normalize() };
  const shared = { uTime: time, uSunDir: sun };
  const disposables: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(x: T) => (disposables.push(x), x);
  const group = new THREE.Group();

  // Sky
  const sky = new THREE.Mesh(
    keep(new THREE.SphereGeometry(1, 32, 16)),
    keep(new THREE.ShaderMaterial({ vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, uniforms: { ...shared }, side: THREE.BackSide, depthWrite: false })),
  );
  sky.frustumCulled = false;
  sky.renderOrder = -10;
  group.add(sky);

  // Valley
  const terrain = new THREE.Mesh(
    keep(buildTerrain(quality)),
    keep(new THREE.ShaderMaterial({ vertexShader: TERRAIN_VERT, fragmentShader: TERRAIN_FRAG, uniforms: { ...shared } })),
  );
  group.add(terrain);

  // River and the light it spills
  const flow = { value: quality === 'high' ? 1 : 0.85 };
  const river = new THREE.Mesh(
    keep(buildRiver(1.02, 0.04)),
    keep(new THREE.ShaderMaterial({ vertexShader: RIVER_VERT, fragmentShader: RIVER_FRAG, uniforms: { ...shared, uFlow: flow } })),
  );
  group.add(river);
  const halo = new THREE.Mesh(
    keep(buildRiver(2.9, 0.35, 260)),
    keep(new THREE.ShaderMaterial({
      vertexShader: RIVER_VERT, fragmentShader: HALO_FRAG, uniforms: { ...shared },
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true,
    })),
  );
  halo.renderOrder = 5;
  group.add(halo);

  // Pines, drawn in one call
  const placement = placeTrees(quality === 'high' ? 14000 : 4000, routeCurve.getSpacedPoints(60));
  const pine = keep(buildPine());
  pine.setAttribute('aGlow', new THREE.InstancedBufferAttribute(placement.glow.subarray(0, placement.count), 1));
  const trees = new THREE.InstancedMesh(
    pine,
    keep(new THREE.ShaderMaterial({ vertexShader: TREE_VERT, fragmentShader: TREE_FRAG, uniforms: { ...shared }, side: THREE.DoubleSide })),
    placement.count,
  );
  trees.instanceMatrix = new THREE.InstancedBufferAttribute(placement.matrices.subarray(0, placement.count * 16), 16);
  trees.frustumCulled = false;
  group.add(trees);

  // Foreground rocks at the overlook; the nearest one carries the mark.
  const start = routeCurve.getPointAt(0);
  const look = lookTarget(start, 0, new THREE.Vector3());
  const forward = look.clone().sub(start).setY(0).normalize();
  const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0));
  const logoTexture = keep(new THREE.Texture());
  const image = new Image();
  image.onload = () => { logoTexture.image = image; logoTexture.needsUpdate = true; };
  image.src = `data:image/svg+xml;utf8,${encodeURIComponent(LOGO_SVG)}`;
  const blank = keep(new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1));
  blank.needsUpdate = true;
  const logoGlow = { value: 0.2 };
  const rocks: { along: number; side: number; drop: number; scale: [number, number, number]; logo: boolean; tilt: number; seed: number }[] = [
    { along: 16, side: -1.6, drop: 6.9, scale: [2.5, 2.4, 2.4], logo: true, tilt: 0.66, seed: 2.3 },
    { along: 10, side: 6.5, drop: 6.6, scale: [5.2, 2.6, 4.2], logo: false, tilt: 0.1, seed: 7.9 },
    { along: 19, side: -13, drop: 6.4, scale: [6.5, 4.2, 5.4], logo: false, tilt: -0.1, seed: 4.4 },
  ];
  for (const r of rocks) {
    const mesh = new THREE.Mesh(
      keep(buildRock(r.seed)),
      keep(new THREE.ShaderMaterial({
        vertexShader: ROCK_VERT, fragmentShader: ROCK_FRAG,
        uniforms: { ...shared, uLogo: { value: r.logo ? logoTexture : blank }, uLogoGlow: logoGlow },
      })),
    );
    mesh.position.copy(start).addScaledVector(forward, r.along).addScaledVector(right, r.side);
    mesh.position.y = Math.max(start.y - r.drop, heightAt(mesh.position.x, mesh.position.z) + r.scale[1] * 0.2);
    mesh.scale.set(...r.scale);
    // Face the top of the rock partly toward the viewer.
    mesh.lookAt(mesh.position.clone().add(forward));
    mesh.rotateX(-r.tilt);
    group.add(mesh);
  }

  // Mist banks lying across the valley
  const mistGeo = keep(new THREE.PlaneGeometry(1, 1));
  const banks = quality === 'high' ? [-10, -70, -130, -200, -280, -370, -470] : [-40, -150, -300];
  banks.forEach((z, i) => {
    const mesh = new THREE.Mesh(
      mistGeo,
      keep(new THREE.ShaderMaterial({
        vertexShader: MIST_VERT, fragmentShader: MIST_FRAG, uniforms: { ...shared, uSeed: { value: i * 3.7 } },
        transparent: true, depthWrite: false, side: THREE.DoubleSide,
      })),
    );
    const { rx } = riverDistance(0, z);
    mesh.position.set(rx + (i % 2 ? 46 : -50), 15 + (i % 3) * 5, z);
    mesh.scale.set(330, 40 + (i % 3) * 12, 1);
    mesh.renderOrder = 6 + i;
    group.add(mesh);
  });

  return { group, sky, time, logoGlow, dispose: () => disposables.forEach((d) => d.dispose()) };
}

function Scene({ quality, reducedMotion, onReady }: { quality: Quality; reducedMotion: boolean; onReady: () => void }) {
  const world = useMemo(() => createWorld(quality), [quality]);
  const { camera } = useThree();
  const position = useRef(new THREE.Vector3());
  const target = useRef(new THREE.Vector3());
  const aim = useRef(new THREE.Vector3());
  const smoothed = useRef(-1);
  const announced = useRef(false);

  useEffect(() => () => world.dispose(), [world]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    if (!reducedMotion) world.time.value += dt;
    world.logoGlow.value = 0.2 + 0.08 * Math.sin(world.time.value * 0.8);

    // On small screens the camera stops at the last river bend instead of climbing out.
    const reach = quality === 'low' ? 0.82 : 1;
    const goal = THREE.MathUtils.clamp(scrollState.progress, 0, 1) * reach;
    smoothed.current = smoothed.current < 0 ? goal : THREE.MathUtils.damp(smoothed.current, goal, reducedMotion ? 30 : 3.2, dt);
    const p = smoothed.current;

    routeCurve.getPointAt(p, position.current);
    lookTarget(position.current, p, target.current);

    if (!reducedMotion) {
      // Breathing drift, plus a slight lean toward the pointer on desktop.
      const t = world.time.value;
      const calm = 1 - p * 0.5;
      position.current.x += Math.sin(t * 0.21) * 0.55 * calm + scrollState.pointerX * 0.9;
      position.current.y += Math.sin(t * 0.17 + 1.3) * 0.28 * calm - scrollState.pointerY * 0.4;
      target.current.x += scrollState.pointerX * 2.5;
    }
    const floor = heightAt(position.current.x, position.current.z) + 2.4;
    if (position.current.y < floor) position.current.y = floor;

    camera.position.copy(position.current);
    aim.current.copy(target.current);
    camera.lookAt(aim.current);
    world.sky.position.copy(camera.position);

    if (!announced.current) {
      announced.current = true;
      onReady();
    }
  });

  return <primitive object={world.group} />;
}

function webglAvailable(): boolean {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(canvas.getContext('webgl2') || canvas.getContext('webgl'));
  } catch {
    return false;
  }
}

/**
 * The live valley. Renders nothing when WebGL is missing, so the static landscape underneath
 * stays as the fallback. Stops drawing while the tab is hidden or the visitor has scrolled past.
 */
export default function ValleyCanvas({ active, onReady }: { active: boolean; onReady: () => void }) {
  const [supported, setSupported] = useState(false);
  const [quality, setQuality] = useState<Quality>('high');
  const [reducedMotion, setReducedMotion] = useState(false);
  const [visible, setVisible] = useState(true);
  const [dpr, setDpr] = useState(1.5);

  useEffect(() => {
    const small = window.matchMedia('(max-width: 820px), (pointer: coarse)').matches;
    const weak = (navigator.hardwareConcurrency ?? 8) <= 4;
    setQuality(small || weak ? 'low' : 'high');
    setDpr(Math.min(window.devicePixelRatio || 1, small ? 1.5 : 1.75));
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReducedMotion(motion.matches);
    const onMotion = () => setReducedMotion(motion.matches);
    motion.addEventListener('change', onMotion);
    const onVisibility = () => setVisible(!document.hidden);
    document.addEventListener('visibilitychange', onVisibility);
    const onPointer = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      scrollState.pointerX = (e.clientX / window.innerWidth) * 2 - 1;
      scrollState.pointerY = (e.clientY / window.innerHeight) * 2 - 1;
    };
    window.addEventListener('pointermove', onPointer, { passive: true });
    setSupported(webglAvailable());
    return () => {
      motion.removeEventListener('change', onMotion);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pointermove', onPointer);
    };
  }, []);

  if (!supported) return null;

  return (
    <Canvas
      className="!absolute inset-0"
      dpr={dpr}
      frameloop={active && visible ? 'always' : 'never'}
      gl={{ antialias: true, powerPreference: 'high-performance', alpha: false, stencil: false }}
      camera={{ fov: 40, near: 0.4, far: 2600, position: ROUTE[0] }}
      flat
      onCreated={({ gl }) => {
        gl.setClearColor('#07121E');
        // If the GPU drops the context, fall back to the still landscape instead of a blank canvas.
        gl.domElement.addEventListener('webglcontextlost', () => setSupported(false), { once: true });
      }}
      aria-hidden="true"
    >
      <AdaptiveResolution base={dpr} onChange={setDpr} />
      <Scene quality={quality} reducedMotion={reducedMotion} onReady={onReady} />
    </Canvas>
  );
}

/** Lowers the render resolution if the frame rate stays poor for a couple of seconds. */
function AdaptiveResolution({ base, onChange }: { base: number; onChange: (dpr: number) => void }) {
  const frames = useRef(0);
  const elapsed = useRef(0);
  const lowered = useRef(0);
  useFrame((_, delta) => {
    frames.current++;
    elapsed.current += delta;
    if (elapsed.current < 2) return;
    const fps = frames.current / elapsed.current;
    frames.current = 0;
    elapsed.current = 0;
    if (fps < 38 && lowered.current < 2 && base > 0.8) {
      lowered.current++;
      onChange(Math.max(0.75, base * 0.8));
    }
  });
  return null;
}
