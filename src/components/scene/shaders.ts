/** GLSL shared by every material so sky, haze and light agree across the whole valley. */
export const COMMON = /* glsl */ `
uniform float uTime;
uniform vec3 uSunDir;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x), mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { s += a * vnoise(p); p = p * 2.03 + 17.1; a *= 0.5; }
  return s;
}

// Night-blue zenith falling to a warm band where the sun has just set.
vec3 skyColor(vec3 d) {
  float h = clamp(d.y, -0.05, 1.0);
  vec3 zenith = vec3(0.010, 0.026, 0.058);
  vec3 horizon = vec3(0.040, 0.085, 0.150);
  vec3 c = mix(horizon, zenith, pow(smoothstep(0.0, 0.6, h), 0.55));
  float az = max(dot(normalize(vec3(d.x, 0.0, d.z)), normalize(vec3(uSunDir.x, 0.0, uSunDir.z))), 0.0);
  float low = max(h, 0.0);
  c += vec3(1.00, 0.44, 0.13) * pow(az, 44.0) * exp(-pow(low * 13.0, 1.2)) * 1.05;
  c += vec3(0.80, 0.26, 0.16) * pow(az, 10.0) * exp(-low * 8.0) * 0.07;
  return c;
}

vec3 applyHaze(vec3 col, vec3 world) {
  vec3 v = world - cameraPosition;
  float dist = length(v);
  vec3 dir = v / dist;
  float f = 1.0 - exp(-dist * 0.0026);
  float lowAir = exp(-max(world.y, 0.0) * 0.02);
  f = clamp(f * (0.42 + 0.6 * lowAir), 0.0, 1.0);
  vec3 haze = mix(vec3(0.030, 0.066, 0.118), skyColor(normalize(vec3(dir.x, 0.07, dir.z))), 0.38);
  return mix(col, haze, f);
}

vec3 toDisplay(vec3 c) {
  c = c / (1.0 + c * 0.35);
  return pow(max(c, 0.0), vec3(1.0 / 2.2));
}
const vec3 GREEN = vec3(0.286, 1.0, 0.208);
`;

export const TERRAIN_VERT = /* glsl */ `
attribute float aRiver;
varying vec3 vWorld;
varying vec3 vNormal;
varying float vRiver;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  vNormal = normalize(mat3(modelMatrix) * normal);
  vRiver = aRiver;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

export const TERRAIN_FRAG = /* glsl */ `
${COMMON}
varying vec3 vWorld;
varying vec3 vNormal;
varying float vRiver;
void main() {
  // Fine relief the mesh is too coarse to carry: tilt the normal by a noise gradient.
  float e = 0.6;
  float b0 = fbm(vWorld.xz * 0.16);
  vec2 grad = vec2(fbm((vWorld.xz + vec2(e, 0.0)) * 0.16) - b0, fbm((vWorld.xz + vec2(0.0, e)) * 0.16) - b0) / e;
  float relief = smoothstep(4.0, 30.0, vWorld.y) * 9.0 + 1.2;
  vec3 n = normalize(vNormal + vec3(-grad.x, 0.0, -grad.y) * relief);
  float slope = 1.0 - n.y;
  float patchy = fbm(vWorld.xz * 0.07);
  float grain = fbm(vWorld.xz * 0.9 + vWorld.y * 0.35);

  vec3 ground = mix(vec3(0.020, 0.040, 0.030), vec3(0.036, 0.062, 0.040), patchy);
  vec3 rock = mix(vec3(0.050, 0.058, 0.072), vec3(0.120, 0.128, 0.146), grain);
  float rocky = smoothstep(0.20, 0.46, slope + (patchy - 0.5) * 0.18);
  rocky = max(rocky, smoothstep(42.0, 78.0, vWorld.y));
  vec3 albedo = mix(ground, rock, rocky);
  float snow = smoothstep(72.0, 100.0, vWorld.y + (patchy - 0.5) * 26.0) * smoothstep(0.62, 0.34, slope);
  albedo = mix(albedo, vec3(0.58, 0.64, 0.76), snow);

  // Cool skylight from above, a low warm light from the horizon, and a faint moonlit fill.
  vec3 sun = normalize(vec3(uSunDir.x, 0.20, uSunDir.z));
  vec3 light = vec3(0.16, 0.25, 0.42) * (0.45 + 0.55 * n.y);
  light += vec3(1.00, 0.55, 0.30) * max(dot(n, sun), 0.0) * 0.55;
  light += vec3(0.30, 0.44, 0.68) * max(dot(n, normalize(vec3(-0.55, 0.75, 0.35))), 0.0) * 0.70;
  vec3 col = albedo * light;

  // The river lights its own banks.
  float glow = exp(-vRiver * 0.075);
  col += GREEN * glow * glow * (0.025 + albedo * 1.7) * (0.35 + 0.65 * n.y);

  gl_FragColor = vec4(toDisplay(applyHaze(col, vWorld)), 1.0);
}`;

export const RIVER_VERT = /* glsl */ `
varying vec2 vUv;
varying vec3 vWorld;
void main() {
  vUv = uv;
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

export const RIVER_FRAG = /* glsl */ `
${COMMON}
uniform float uFlow;
varying vec2 vUv;
varying vec3 vWorld;
void main() {
  float across = 1.0 - abs(vUv.x * 2.0 - 1.0);
  float along = vUv.y;
  float t = uTime * uFlow;

  // Long filaments of light carried downstream, at two scales.
  float sway = sin(along * 0.035 + t * 0.2) * 0.9;
  float a = fbm(vec2(vUv.x * 7.0 + sway, along * 0.055 + t * 1.5));
  float b = fbm(vec2(vUv.x * 19.0 - sway * 0.5, along * 0.16 + t * 2.4));
  float filaments = smoothstep(0.42, 0.86, a * 0.62 + b * 0.52);
  float pulse = 0.78 + 0.22 * sin(along * 0.04 + t * 1.1);

  float core = pow(across, 1.5);
  float energy = core * (0.30 + 1.55 * filaments) * pulse;
  vec3 light = GREEN * energy + vec3(0.80, 1.0, 0.72) * pow(core, 3.5) * filaments * 0.75;

  // Dark water along the banks, carrying a rippled reflection of the sky.
  vec3 view = normalize(vWorld - cameraPosition);
  vec2 ripple = vec2(vnoise(vWorld.xz * 0.9 + t * 0.6), vnoise(vWorld.zx * 0.9 - t * 0.5)) - 0.5;
  vec3 wn = normalize(vec3(ripple.x * 0.22, 1.0, ripple.y * 0.22));
  float fres = pow(1.0 - max(dot(-view, wn), 0.0), 4.0);
  vec3 water = vec3(0.004, 0.016, 0.024) + skyColor(reflect(view, wn)) * (0.12 + 0.7 * fres) + GREEN * 0.035;

  vec3 col = water + light * smoothstep(0.0, 0.42, across);
  gl_FragColor = vec4(toDisplay(applyHaze(col, vWorld)), 1.0);
}`;

/** Soft light spilling beyond the water. Additive, so it needs no bloom pass. */
export const HALO_FRAG = /* glsl */ `
${COMMON}
varying vec2 vUv;
varying vec3 vWorld;
void main() {
  float across = 1.0 - abs(vUv.x * 2.0 - 1.0);
  float dist = length(vWorld - cameraPosition);
  float fade = exp(-dist * 0.0022) * smoothstep(5.0, 45.0, dist);
  float breathe = 0.85 + 0.15 * sin(vUv.y * 0.03 + uTime * 0.25);
  float aura = pow(across, 2.4) * 0.42 * fade * breathe;
  gl_FragColor = vec4(GREEN * aura, 1.0);
}`;

export const TREE_VERT = /* glsl */ `
attribute float aGlow;
varying vec3 vWorld;
varying vec3 vNormal;
varying float vGlow;
varying float vTier;
void main() {
  vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  vNormal = normalize(mat3(modelMatrix * instanceMatrix) * normal);
  vGlow = aGlow;
  vTier = position.y;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

export const TREE_FRAG = /* glsl */ `
${COMMON}
varying vec3 vWorld;
varying vec3 vNormal;
varying float vGlow;
varying float vTier;
void main() {
  vec3 n = normalize(vNormal);
  float shade = fract(vTier * 0.72);
  vec3 albedo = mix(vec3(0.008, 0.020, 0.016), vec3(0.022, 0.050, 0.030), shade * 0.8 + hash21(floor(vWorld.xz * 0.3)) * 0.2);
  vec3 sun = normalize(vec3(uSunDir.x, 0.20, uSunDir.z));
  vec3 light = vec3(0.14, 0.22, 0.38) * (0.55 + 0.45 * n.y);
  light += vec3(1.00, 0.52, 0.26) * max(dot(n, sun), 0.0) * 0.8;
  vec3 col = albedo * light + GREEN * vGlow * vGlow * albedo * (0.5 + shade) * 1.1;
  gl_FragColor = vec4(toDisplay(applyHaze(col, vWorld)), 1.0);
}`;

export const SKY_VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0);
  gl_Position = p.xyww;
}`;

export const SKY_FRAG = /* glsl */ `
${COMMON}
varying vec3 vDir;
void main() {
  vec3 d = normalize(vDir);
  vec3 col = skyColor(d);

  // High cloud, lit from beneath near the sunset and nearly black elsewhere.
  float h = max(d.y, 0.0);
  vec2 uv = d.xz / (h + 0.22);
  float cloud = fbm(uv * vec2(0.9, 2.2) + vec2(uTime * 0.004, 0.0));
  cloud = smoothstep(0.50, 0.82, cloud) * smoothstep(0.02, 0.16, h) * smoothstep(0.75, 0.3, h);
  float az = max(dot(normalize(vec3(d.x, 0.0, d.z)), normalize(vec3(uSunDir.x, 0.0, uSunDir.z))), 0.0);
  vec3 lit = mix(vec3(0.020, 0.036, 0.066), vec3(0.95, 0.42, 0.22), pow(az, 4.0) * exp(-h * 4.0));
  col = mix(col, lit, cloud * 0.75);

  // A few faint stars high up.
  vec2 cell = floor(d.xz / (d.y + 0.4) * 190.0);
  float star = step(0.9965, hash21(cell)) * smoothstep(0.25, 0.6, d.y) * (1.0 - cloud);
  col += vec3(0.6, 0.7, 0.9) * star * 0.35;

  gl_FragColor = vec4(toDisplay(col), 1.0);
}`;

export const MIST_VERT = /* glsl */ `
varying vec2 vUv;
varying vec3 vWorld;
void main() {
  vUv = uv;
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

export const MIST_FRAG = /* glsl */ `
${COMMON}
uniform float uSeed;
varying vec2 vUv;
varying vec3 vWorld;
void main() {
  float drift = uTime * 0.012;
  float m = fbm(vec2(vUv.x * 3.2 + drift + uSeed, vUv.y * 1.6 + uSeed * 2.0));
  m = smoothstep(0.38, 0.85, m);
  float edge = smoothstep(0.0, 0.25, vUv.x) * smoothstep(1.0, 0.75, vUv.x) * smoothstep(0.0, 0.45, vUv.y) * smoothstep(1.0, 0.4, vUv.y);
  float dist = length(vWorld - cameraPosition);
  float near = smoothstep(24.0, 110.0, dist);
  vec3 col = toDisplay(skyColor(normalize(vec3(vWorld.x - cameraPosition.x, 6.0, vWorld.z - cameraPosition.z))) * 1.9 + vec3(0.02, 0.035, 0.05));
  gl_FragColor = vec4(col, m * edge * near * 0.42);
}`;

export const ROCK_VERT = /* glsl */ `
varying vec3 vWorld;
varying vec3 vNormal;
varying vec3 vLocal;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  vLocal = position;
  vNormal = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

export const ROCK_FRAG = /* glsl */ `
${COMMON}
uniform sampler2D uLogo;
uniform float uLogoGlow;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec3 vLocal;
void main() {
  vec3 n = normalize(vNormal);
  float grain = fbm(vLocal.xz * 5.0 + vLocal.y * 3.0);
  float strata = vnoise(vec2(vLocal.y * 14.0 + grain * 2.0, vLocal.x * 1.5));
  vec3 albedo = mix(vec3(0.030, 0.036, 0.046), vec3(0.105, 0.112, 0.130), grain * 0.7 + strata * 0.3);
  vec3 sun = normalize(vec3(uSunDir.x, 0.20, uSunDir.z));
  vec3 light = vec3(0.16, 0.25, 0.42) * (0.35 + 0.65 * n.y);
  light += vec3(1.00, 0.52, 0.26) * max(dot(n, sun), 0.0) * 0.9;
  // wet sheen toward the river side
  vec3 view = normalize(cameraPosition - vWorld);
  float sheen = pow(max(dot(reflect(-normalize(vec3(0.5, 0.25, -0.8)), n), view), 0.0), 18.0);
  vec3 col = albedo * light + GREEN * sheen * 0.10 + vec3(0.3, 0.4, 0.55) * sheen * 0.08;

  // The mark is carved into the top face: projected straight down in the rock's own space.
  vec2 uv = vLocal.xz * vec2(-1.55, 1.55) + 0.5;
  if (uv.x > 0.0 && uv.x < 1.0 && uv.y > 0.0 && uv.y < 1.0 && n.y > 0.15) {
    vec4 logo = texture2D(uLogo, uv);
    float ink = logo.a * smoothstep(0.5, 0.8, n.y);
    vec3 mark = mix(vec3(0.82, 0.86, 0.90), GREEN, logo.g > logo.r + 0.2 ? 1.0 : 0.0);
    col = mix(col, mark * (0.55 + uLogoGlow), ink * 0.92);
  }
  gl_FragColor = vec4(toDisplay(applyHaze(col, vWorld)), 1.0);
}`;
