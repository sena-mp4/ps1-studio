import * as THREE from 'three';

export interface Ps1MaterialOptions {
  color?: THREE.ColorRepresentation;
  map?: THREE.Texture;
  emissive?: THREE.ColorRepresentation;
  emissiveIntensity?: number;
  side?: THREE.Side;
  vertexColors?: boolean;
  alphaTest?: number;
  transparent?: boolean;
  opacity?: number;
  /** Snap grid resolution in clip space (lower = stronger PS1 wobble). */
  snapResolution?: [number, number];
  /** Enable classic PS1 vertex snapping (default: true). */
  enableJitter?: boolean;
}

export interface Ps1CelMaterialOptions {
  color?: THREE.ColorRepresentation;
  shadowColor?: THREE.ColorRepresentation;
  map?: THREE.Texture;
  side?: THREE.Side;
  alphaTest?: number;
  transparent?: boolean;
  opacity?: number;
  /** Direction of dominant key light in world space (normalized internally). */
  lightDir?: [number, number, number];
  /** Crisp 2-band cel threshold (default 0.34). */
  celThreshold?: number;
  /** Softness width across cel terminator (default 0.04 for crisp PS1 edge). */
  celSoftness?: number;
  /** Analytical hemisphere bounce sky & ground tint. */
  bounceSkyColor?: THREE.ColorRepresentation;
  bounceGroundColor?: THREE.ColorRepresentation;
  bounceIntensity?: number;
  /** Optional campfire / emissive warm uplight position & intensity. */
  warmLightPos?: [number, number, number];
  warmLightColor?: THREE.ColorRepresentation;
  warmLightIntensity?: number;
  /** Fresnel edge-wear / rim bevel highlight intensity (default 0.14). */
  edgeWear?: number;
  edgeWearColor?: THREE.ColorRepresentation;
  /** Cavity AO factor darkening downward / inner faces (default 0.2). */
  cavityAo?: number;
  /** Wrap-lighting subsurface scatter color & strength (flames, petals, skin wrap). */
  sssColor?: THREE.ColorRepresentation;
  sssStrength?: number;
  /** Optional subtle emissive glow (lights, eyes, magic runes). */
  emissive?: THREE.ColorRepresentation;
  emissiveIntensity?: number;
  /** Fog integration matching active scene fog. */
  fogColor?: THREE.ColorRepresentation;
  fogDensity?: number;
  /** Snap grid resolution in clip space (default [135, 240]). */
  snapResolution?: [number, number];
  enableJitter?: boolean;
  /** Enable procedural subtle vertex/surface facet contrast. */
  facetBump?: number;
}

export interface Ps1OutlineOptions {
  color?: THREE.ColorRepresentation;
  /** World-space extrusion thickness along vertex normals (or fallback scale). */
  thickness?: number;
  snapResolution?: [number, number];
  enableJitter?: boolean;
}

export const DEFAULT_PS1_SNAP: [number, number] = [180, 320];

function injectPs1Snap(
  shader: THREE.WebGLProgramParametersWithUniforms,
  snapResolution: [number, number],
  outlineThickness = 0,
): void {
  shader.uniforms.uPs1Snap = {
    value: new THREE.Vector2(snapResolution[0], snapResolution[1]),
  };
  shader.uniforms.uOutlineThickness = { value: outlineThickness };

  shader.vertexShader = shader.vertexShader
    .replace(
      '#include <common>',
      `#include <common>
uniform vec2 uPs1Snap;
uniform float uOutlineThickness;`,
    )
    .replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
  if (uOutlineThickness > 0.0) {
    transformed += normalize(objectNormal) * uOutlineThickness;
  }`,
    )
    .replace(
      '#include <project_vertex>',
      `#include <project_vertex>
  vec4 ps1Clip = gl_Position;
  if (abs(ps1Clip.w) > 0.0001) {
    vec2 ps1Grid = uPs1Snap * 0.5;
    ps1Clip.xy = floor(ps1Clip.xy / ps1Clip.w * ps1Grid + 0.5) / ps1Grid * ps1Clip.w;
    gl_Position = ps1Clip;
  }`,
    );
}

/**
 * Creates a faceted PS1-style MeshLambertMaterial with clip-space vertex snapping.
 */
export function createPs1Material(options: Ps1MaterialOptions = {}): THREE.MeshLambertMaterial {
  const {
    color = 0xffffff,
    map,
    emissive = 0x000000,
    emissiveIntensity = 0,
    side = THREE.FrontSide,
    vertexColors = false,
    alphaTest = 0,
    transparent = false,
    opacity = 1,
    snapResolution = DEFAULT_PS1_SNAP,
    enableJitter = true,
  } = options;

  if (map) {
    map.magFilter = THREE.NearestFilter;
    map.minFilter = THREE.NearestFilter;
    map.generateMipmaps = false;
  }

  const matParams: THREE.MeshLambertMaterialParameters = {
    color,
    emissive,
    emissiveIntensity,
    flatShading: false,
    side,
    vertexColors,
    alphaTest,
    transparent,
    opacity,
  };
  if (map) matParams.map = map;

  const mat = new THREE.MeshLambertMaterial(matParams);

  if (enableJitter) {
    mat.onBeforeCompile = (shader) => {
      injectPs1Snap(shader, snapResolution, 0);
    };
    mat.customProgramCacheKey = () => `ps1-jitter-${snapResolution[0]}x${snapResolution[1]}`;
  }

  return mat;
}

const CEL_VERT = /* glsl */ `
uniform vec2 uPs1Snap;
uniform float uEnableJitter;

varying vec2 vUv;
varying vec3 vWorldNormal;
varying vec3 vWorldPos;
varying float vFogDepth;

void main() {
  vUv = uv;
  vec4 localPos = vec4(position, 1.0);
  vec3 localNormal = normal;
  #ifdef USE_INSTANCING
    localPos = instanceMatrix * localPos;
    localNormal = mat3(instanceMatrix) * localNormal;
  #endif
  vec4 worldPos = modelMatrix * localPos;
  vWorldPos = worldPos.xyz;
  vWorldNormal = normalize(mat3(modelMatrix) * localNormal);

  vec4 mvPosition = viewMatrix * worldPos;
  vFogDepth = -mvPosition.z;
  vec4 clip = projectionMatrix * mvPosition;
  if (uEnableJitter > 0.5 && abs(clip.w) > 0.0001) {
    vec2 grid = uPs1Snap * 0.5;
    clip.xy = floor(clip.xy / clip.w * grid + 0.5) / grid * clip.w;
  }
  gl_Position = clip;
}
`;

const CEL_FRAG = /* glsl */ `
uniform vec3 uColor;
uniform vec3 uShadowColor;
uniform sampler2D uMap;
uniform float uHasMap;
uniform float uAlphaTest;
uniform float uOpacity;

uniform vec3 uLightDir;
uniform float uCelThreshold;
uniform float uCelSoftness;

uniform vec3 uBounceSky;
uniform vec3 uBounceGround;
uniform float uBounceIntensity;

uniform vec3 uWarmLightPos;
uniform vec3 uWarmLightColor;
uniform float uWarmLightIntensity;

uniform float uEdgeWear;
uniform vec3 uEdgeWearColor;
uniform float uCavityAo;
uniform vec3 uSssColor;
uniform float uSssStrength;
uniform vec3 uEmissive;
uniform float uEmissiveIntensity;
uniform float uFacetBump;

uniform vec3 uFogColor;
uniform float uFogDensity;

varying vec2 vUv;
varying vec3 vWorldNormal;
varying vec3 vWorldPos;
varying float vFogDepth;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

void main() {
  vec4 baseSample = uHasMap > 0.5 ? texture2D(uMap, vUv) : vec4(1.0);
  if (uAlphaTest > 0.0 && baseSample.a < uAlphaTest) discard;

  vec3 n = normalize(vWorldNormal);
  vec3 v = normalize(cameraPosition - vWorldPos);
  vec3 l = normalize(uLightDir);

  // Clean 2-band PS1 cel shading with subtle procedural facet contrast
  float micro = uFacetBump > 0.0 ? (hash21(floor(vUv * 64.0)) - 0.5) * uFacetBump : 0.0;
  float ndl = dot(n, l) + micro;
  float band = smoothstep(uCelThreshold - uCelSoftness, uCelThreshold + uCelSoftness, ndl);

  vec3 litBase = baseSample.rgb * uColor;
  vec3 shBase = baseSample.rgb * uShadowColor;
  vec3 col = mix(shBase, litBase, band);

  // Simple cavity AO darkening downward-facing creases & ground contacts
  float ao = 1.0 - uCavityAo * clamp(-n.y * 0.65 + 0.35, 0.0, 1.0);
  col *= ao;

  // Analytical 2-hemisphere bounce fill (multiply by actual albedo litBase so black hair/dress stay rich black!)
  float hemiT = n.y * 0.5 + 0.5;
  vec3 bounce = mix(uBounceGround, uBounceSky, hemiT) * uBounceIntensity;
  col += litBase * bounce;

  // Local warm bounce light (campfire uplight / trailer window spill)
  if (uWarmLightIntensity > 0.001) {
    vec3 toWarm = uWarmLightPos - vWorldPos;
    float d = length(toWarm);
    float atten = 1.0 / (1.0 + d * d * 0.34);
    float wndl = clamp(dot(n, normalize(toWarm)) * 0.65 + 0.35, 0.0, 1.0);
    col += litBase * uWarmLightColor * (uWarmLightIntensity * atten * wndl);
  }

  // Lightweight Fresnel edge wear / bevel highlight (subtly tinted by material color)
  float fresnel = pow(1.0 - clamp(abs(dot(n, v)), 0.0, 1.0), 3.0);
  col += mix(uEdgeWearColor, litBase + uEdgeWearColor * 0.35, 0.45) * (fresnel * uEdgeWear);

  // Wrap-lighting subsurface scatter (glow on petals, campfire wrap, skin rim)
  if (uSssStrength > 0.001) {
    float wrap = clamp((-dot(n, l) + 0.65) * 0.85, 0.0, 1.0);
    float back = pow(clamp(dot(v, -l), 0.0, 1.0), 2.0);
    col += uSssColor * uSssStrength * (wrap * 0.45 + back * 0.85);
  }

  // Selective emissive lift before fog (drives Pre-CRT bloom!)
  col += uEmissive * uEmissiveIntensity;

  // Exponential squared scene fog
  float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * vFogDepth * vFogDepth);
  col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

  gl_FragColor = vec4(col, baseSample.a * uOpacity);
}
`;

/**
 * Engine v2.5 PS1 cel-shaded ShaderMaterial:
 * 2-band crisp cel ramp + cavity AO + Fresnel edge wear + wrap SSS + hemisphere/warm bounce + PS1 snap.
 */
export function createPs1CelMaterial(options: Ps1CelMaterialOptions = {}): THREE.ShaderMaterial {
  const {
    color = 0xffffff,
    shadowColor = 0x8d8994,
    map,
    side = THREE.FrontSide,
    alphaTest = 0,
    transparent = false,
    opacity = 1,
    lightDir = [0.55, 0.8, 0.6],
    celThreshold = 0.22,
    celSoftness = 0.055,
    bounceSkyColor = 0xa9b4a2,
    bounceGroundColor = 0x26211d,
    bounceIntensity = 0.14,
    warmLightPos = [1.0, 0.5, -2.0],
    warmLightColor = 0xff9d3b,
    warmLightIntensity = 0,
    edgeWear = 0.12,
    edgeWearColor = 0xc8ccd4,
    cavityAo = 0.18,
    sssColor = 0xffaa66,
    sssStrength = 0,
    emissive = 0x000000,
    emissiveIntensity = 0,
    fogColor = 0x5c5d49,
    fogDensity = 0.075,
    snapResolution = DEFAULT_PS1_SNAP,
    enableJitter = true,
    facetBump = 0,
  } = options;

  if (map) {
    map.magFilter = THREE.NearestFilter;
    map.minFilter = THREE.NearestFilter;
    map.generateMipmaps = false;
  }

  const ld = new THREE.Vector3(...lightDir).normalize();

  return new THREE.ShaderMaterial({
    vertexShader: CEL_VERT,
    fragmentShader: CEL_FRAG,
    side,
    transparent,
    uniforms: {
      uColor: { value: new THREE.Color(color) },
      uShadowColor: { value: new THREE.Color(shadowColor) },
      uMap: { value: map ?? null },
      uHasMap: { value: map ? 1.0 : 0.0 },
      uAlphaTest: { value: alphaTest },
      uOpacity: { value: opacity },
      uLightDir: { value: ld },
      uCelThreshold: { value: celThreshold },
      uCelSoftness: { value: celSoftness },
      uBounceSky: { value: new THREE.Color(bounceSkyColor) },
      uBounceGround: { value: new THREE.Color(bounceGroundColor) },
      uBounceIntensity: { value: bounceIntensity },
      uWarmLightPos: { value: new THREE.Vector3(...warmLightPos) },
      uWarmLightColor: { value: new THREE.Color(warmLightColor) },
      uWarmLightIntensity: { value: warmLightIntensity },
      uEdgeWear: { value: edgeWear },
      uEdgeWearColor: { value: new THREE.Color(edgeWearColor) },
      uCavityAo: { value: cavityAo },
      uSssColor: { value: new THREE.Color(sssColor) },
      uSssStrength: { value: sssStrength },
      uEmissive: { value: new THREE.Color(emissive) },
      uEmissiveIntensity: { value: emissiveIntensity },
      uFacetBump: { value: facetBump },
      uFogColor: { value: new THREE.Color(fogColor) },
      uFogDensity: { value: fogDensity },
      uPs1Snap: { value: new THREE.Vector2(snapResolution[0], snapResolution[1]) },
      uEnableJitter: { value: enableJitter ? 1.0 : 0.0 },
    },
  });
}

/**
 * Updates shared dynamic environment uniforms (warm fire pulse, fog, bounce) across cel materials.
 */
export function updateCelEnvironment(
  materials: THREE.ShaderMaterial[],
  env: {
    fogColor?: THREE.ColorRepresentation;
    fogDensity?: number;
    warmLightPos?: [number, number, number];
    warmLightColor?: THREE.ColorRepresentation;
    warmLightIntensity?: number;
    lightDir?: [number, number, number];
    bounceSkyColor?: THREE.ColorRepresentation;
    bounceGroundColor?: THREE.ColorRepresentation;
  },
): void {
  for (const m of materials) {
    if (env.fogColor !== undefined && m.uniforms.uFogColor) {
      (m.uniforms.uFogColor.value as THREE.Color).set(env.fogColor);
    }
    if (env.fogDensity !== undefined && m.uniforms.uFogDensity) {
      m.uniforms.uFogDensity.value = env.fogDensity;
    }
    if (env.warmLightPos && m.uniforms.uWarmLightPos) {
      (m.uniforms.uWarmLightPos.value as THREE.Vector3).set(...env.warmLightPos);
    }
    if (env.warmLightColor !== undefined && m.uniforms.uWarmLightColor) {
      (m.uniforms.uWarmLightColor.value as THREE.Color).set(env.warmLightColor);
    }
    if (env.warmLightIntensity !== undefined && m.uniforms.uWarmLightIntensity) {
      m.uniforms.uWarmLightIntensity.value = env.warmLightIntensity;
    }
    if (env.lightDir && m.uniforms.uLightDir) {
      (m.uniforms.uLightDir.value as THREE.Vector3).set(...env.lightDir).normalize();
    }
    if (env.bounceSkyColor !== undefined && m.uniforms.uBounceSky) {
      (m.uniforms.uBounceSky.value as THREE.Color).set(env.bounceSkyColor);
    }
    if (env.bounceGroundColor !== undefined && m.uniforms.uBounceGround) {
      (m.uniforms.uBounceGround.value as THREE.Color).set(env.bounceGroundColor);
    }
  }
}

const OUTLINE_VERT = /* glsl */ `
uniform vec2 uPs1Snap;
uniform float uOutlineThickness;
uniform float uEnableJitter;

void main() {
  vec3 pos = position;
  if (uOutlineThickness > 0.0) {
    float nLen = length(normal);
    if (nLen > 0.0001) {
      pos += (normal / nLen) * uOutlineThickness;
    }
  }
  vec4 clip = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
  if (uEnableJitter > 0.5 && abs(clip.w) > 0.0001) {
    vec2 grid = uPs1Snap * 0.5;
    clip.xy = floor(clip.xy / clip.w * grid + 0.5) / grid * clip.w;
  }
  gl_Position = clip;
}
`;

const OUTLINE_FRAG = /* glsl */ `
uniform vec3 uColor;
void main() {
  gl_FragColor = vec4(uColor, 1.0);
}
`;

/**
 * Creates an inverted-hull BackSide ink-black outline ShaderMaterial locked to the PS1 snap grid.
 */
export function createPs1OutlineMaterial(options: Ps1OutlineOptions = {}): THREE.ShaderMaterial {
  const {
    color = 0x09070b,
    thickness = 0.014,
    snapResolution = DEFAULT_PS1_SNAP,
    enableJitter = true,
  } = options;

  return new THREE.ShaderMaterial({
    vertexShader: OUTLINE_VERT,
    fragmentShader: OUTLINE_FRAG,
    side: THREE.BackSide,
    uniforms: {
      uColor: { value: new THREE.Color(color) },
      uOutlineThickness: { value: thickness },
      uPs1Snap: { value: new THREE.Vector2(snapResolution[0], snapResolution[1]) },
      uEnableJitter: { value: enableJitter ? 1.0 : 0.0 },
    },
  });
}

/**
 * Attaches a crisp inverted-hull BackSide ink outline child mesh to `target`.
 * Returns the outline mesh and its material so callers can dispose cleanly.
 */
export function attachInkOutline(
  target: THREE.Mesh,
  thickness = 0.016,
  snapResolution: [number, number] = DEFAULT_PS1_SNAP,
  color: THREE.ColorRepresentation = 0x09070b,
): { mesh: THREE.Mesh; material: THREE.ShaderMaterial } {
  const hasNormals = Boolean(target.geometry.getAttribute('normal'));
  if (!hasNormals) {
    target.geometry.computeVertexNormals();
  }
  const useNormalExtrude = hasNormals && !target.geometry.userData.nonSmoothOutline;
  const material = createPs1OutlineMaterial({
    color,
    thickness: useNormalExtrude ? thickness : 0,
    snapResolution,
    enableJitter: true,
  });
  const outlineMesh = new THREE.Mesh(target.geometry, material);
  outlineMesh.name = `${target.name || 'mesh'}_ink_outline`;
  outlineMesh.castShadow = false;
  outlineMesh.receiveShadow = false;
  outlineMesh.renderOrder = -1;
  if (!useNormalExtrude) {
    outlineMesh.scale.setScalar(1 + thickness * 4);
  }
  target.add(outlineMesh);
  return { mesh: outlineMesh, material };
}
