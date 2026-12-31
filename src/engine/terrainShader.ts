import * as THREE from 'three';
import { DEFAULT_PS1_SNAP } from './ps1Materials.ts';

export interface TerrainConfig {
  size: number;
  segments?: number;
  mood: 'sepia' | 'storm';
  /** Center of the worn ritual circle / clearing */
  circleCenterX?: number;
  circleCenterZ?: number;
  circleRadius?: number;
  /** Amplitude of uneven ridges outside the flat center */
  ridgeAmp?: number;
  fogColor?: THREE.ColorRepresentation;
  fogDensity?: number;
  warmLightPos?: [number, number, number];
  warmLightColor?: THREE.ColorRepresentation;
  warmLightIntensity?: number;
}

/**
 * Deterministic analytical terrain height sampler so actors, stones, and Poisson clutter
 * always seat flush onto displaced terrain ridges with zero floating props.
 */
export function sampleTerrainHeight(x: number, z: number, config: TerrainConfig): number {
  const cx = config.circleCenterX ?? 0;
  const cz = config.circleCenterZ ?? -2.1;
  const radius = config.circleRadius ?? 4.6;
  const amp = config.ridgeAmp ?? 0.28;

  const dx = x - cx;
  const dz = z - cz;
  const dist = Math.hypot(dx, dz);

  // Subtle shallow trench along the ritual stone circle ring + flat center clearing
  const ringDip = -Math.exp(-Math.pow((dist - radius) / 0.85, 2)) * 0.055;
  const clearBlend = Math.min(1, Math.max(0, (dist - 1.65) / 2.5));

  // Also keep presenter hero intro corridor near (0, 0.25) relatively level
  const heroDist = Math.hypot(x, z - 0.25);
  const heroMask = Math.min(1, Math.max(0, (heroDist - 1.1) / 1.8));

  const n1 = Math.sin(x * 0.52 + 0.3) * Math.cos(z * 0.44 - 0.2);
  const n2 = Math.sin(x * 1.15 - z * 0.82) * 0.35;
  const ruts = config.mood === 'storm' ? Math.sin(x * 2.4) * Math.exp(-Math.pow((x - 0.8) / 1.4, 2)) * 0.04 : 0;

  return (n1 + n2) * amp * clearBlend * heroMask + ringDip + ruts;
}

const TERRAIN_VERT = /* glsl */ `
uniform vec2 uPs1Snap;
varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying float vFogDepth;

void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  vWorldNormal = normalize(mat3(modelMatrix) * normal);
  vec4 mv = viewMatrix * wp;
  vFogDepth = -mv.z;
  vec4 clip = projectionMatrix * mv;
  if (abs(clip.w) > 0.0001) {
    vec2 g = uPs1Snap * 0.5;
    clip.xy = floor(clip.xy / clip.w * g + 0.5) / g * clip.w;
  }
  gl_Position = clip;
}
`;

const TERRAIN_FRAG = /* glsl */ `
uniform vec3 uMudColor;
uniform vec3 uMossColor;
uniform vec3 uTrailColor;
uniform vec3 uStoneColor;
uniform vec3 uPuddleColor;
uniform vec3 uCircleCenter;
uniform float uCircleRadius;
uniform vec3 uSkyTint;
uniform vec3 uFogColor;
uniform float uFogDensity;
uniform float uWetness;
uniform vec3 uWarmLightPos;
uniform vec3 uWarmLightColor;
uniform float uWarmLightIntensity;
uniform float uTimeSec;

varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying float vFogDepth;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * vnoise(p);
    p *= 2.06;
    a *= 0.5;
  }
  return v;
}

void main() {
  // Quantize UV subtly for crisp PS1 texel grain without checkerboard tiling
  vec2 p = floor(vWorldPos.xz * 26.0) / 26.0;
  float nMacro = fbm(p * 0.42);
  float nDetail = fbm(p * 2.1 + vec2(3.7, -1.9));
  float nTurb = abs(fbm(p * 1.15) * 2.0 - 1.0);

  // Radial ritual trail mask around stone circle
  float dist = length(vWorldPos.xz - uCircleCenter.xz);
  float trailMask = exp(-pow((dist - uCircleRadius * 0.55) / 1.15, 2.0));
  float stoneMask = smoothstep(0.68, 0.86, nDetail + (1.0 - nTurb) * 0.25);
  float mossMask = smoothstep(0.42, 0.72, nMacro) * (1.0 - trailMask * 0.65);

  vec3 col = uMudColor;
  col = mix(col, uMossColor, mossMask * 0.72);
  col = mix(col, uTrailColor, trailMask * (0.45 + nDetail * 0.4));
  col = mix(col, uStoneColor, stoneMask * 0.55);

  // Procedural micro-bump darkening in mud crevices
  float bump = vnoise(p * 5.2);
  vec3 bumpN = normalize(vWorldNormal + vec3((bump - 0.5) * 0.26, 0.0, (nDetail - 0.5) * 0.26));

  // Wet puddle mask + Fresnel reflection sheen
  float puddleMask = smoothstep(0.58 - uWetness * 0.14, 0.72 - uWetness * 0.12, nMacro * 0.75 + (1.0 - nTurb) * 0.35);
  vec3 vDir = normalize(cameraPosition - vWorldPos);
  float fresnel = pow(1.0 - clamp(dot(bumpN, vDir), 0.0, 1.0), 3.0);

  // Subtle directional + cavity AO lighting
  vec3 lDir = normalize(vec3(0.45, 0.85, 0.52));
  float ndl = clamp(dot(bumpN, lDir), 0.25, 1.0);
  float ao = 1.0 - smoothstep(0.18, 0.55, 1.0 - bump) * 0.28;
  col *= ndl * ao;

  // Puddle tint & reflective Fresnel sky highlight
  if (puddleMask > 0.05) {
    float ripple = sin(dist * 12.0 - uTimeSec * 4.0) * 0.04;
    vec3 refl = uPuddleColor + uSkyTint * (0.28 + fresnel * 0.72 + ripple);
    col = mix(col, refl, puddleMask * (0.55 + uWetness * 0.35));
  }

  // Local warm campfire / amber trailer window bounce (tightly localized — preserves RE4 olive fog!)
  if (uWarmLightIntensity > 0.001) {
    vec3 toWarm = uWarmLightPos - vWorldPos;
    float d = length(toWarm);
    float falloff = smoothstep(3.8, 0.0, d);
    float atten = (falloff * falloff) / (1.0 + d * d * 1.15);
    float specBoost = 1.0 + puddleMask * 0.85;
    col += uWarmLightColor * (uWarmLightIntensity * atten * 0.34 * specBoost);
  }

  // Exponential squared fog
  float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * vFogDepth * vFogDepth);
  col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

  gl_FragColor = vec4(col, 1.0);
}
`;

/**
 * Creates a displaced terrain mesh with procedural fBM/turbulence texture splatting
 * (wet mud, moss, dirt trail, stone patches), micro-bump, and wet puddle Fresnel reflections.
 */
export function createDisplacedSplatTerrain(config: TerrainConfig): {
  mesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
  dispose: () => void;
} {
  const segs = config.segments ?? 36;
  const geo = new THREE.PlaneGeometry(config.size, config.size, segs, segs);
  geo.rotateX(-Math.PI * 0.5);

  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    pos.setY(i, sampleTerrainHeight(x, z, config));
  }
  geo.computeVertexNormals();

  const isStorm = config.mood === 'storm';
  const material = new THREE.ShaderMaterial({
    vertexShader: TERRAIN_VERT,
    fragmentShader: TERRAIN_FRAG,
    uniforms: {
      uPs1Snap: { value: new THREE.Vector2(DEFAULT_PS1_SNAP[0], DEFAULT_PS1_SNAP[1]) },
      uMudColor: { value: new THREE.Color(isStorm ? 0x22272c : 0x383326) },
      uMossColor: { value: new THREE.Color(isStorm ? 0x27352f : 0x454c31) },
      uTrailColor: { value: new THREE.Color(isStorm ? 0x3a3730 : 0x594d39) },
      uStoneColor: { value: new THREE.Color(isStorm ? 0x464e57 : 0x625f4e) },
      uPuddleColor: { value: new THREE.Color(isStorm ? 0x162230 : 0x2f332c) },
      uCircleCenter: { value: new THREE.Vector3(config.circleCenterX ?? 0, 0, config.circleCenterZ ?? -2.1) },
      uCircleRadius: { value: config.circleRadius ?? 4.6 },
      uSkyTint: { value: new THREE.Color(isStorm ? 0x6f90b8 : 0x9ea28a) },
      uFogColor: { value: new THREE.Color(config.fogColor ?? (isStorm ? 0x161f2b : 0x5c5d49)) },
      uFogDensity: { value: config.fogDensity ?? (isStorm ? 0.07 : 0.082) },
      uWetness: { value: isStorm ? 0.92 : 0.35 },
      uWarmLightPos: { value: new THREE.Vector3(...(config.warmLightPos ?? [1.0, 0.3, -2.35])) },
      uWarmLightColor: { value: new THREE.Color(config.warmLightColor ?? 0xff9b38) },
      uWarmLightIntensity: { value: config.warmLightIntensity ?? 0 },
      uTimeSec: { value: 0 },
    },
  });

  const mesh = new THREE.Mesh(geo, material);
  mesh.receiveShadow = true;
  mesh.name = `splat_terrain_${config.mood}`;

  return {
    mesh,
    material,
    dispose: () => {
      geo.dispose();
      material.dispose();
    },
  };
}
