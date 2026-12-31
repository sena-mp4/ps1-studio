import * as THREE from 'three';

export interface Ps1MaterialOptions {
  color?: THREE.ColorRepresentation;
  map?: THREE.Texture;
  emissive?: THREE.ColorRepresentation;
  emissiveIntensity?: number;
  side?: THREE.Side;
  vertexColors?: boolean;
  /** Snap grid resolution in clip space (lower = stronger PS1 wobble). */
  snapResolution?: [number, number];
  /** Enable classic PS1 vertex snapping (default: true). */
  enableJitter?: boolean;
}

export interface Ps1OutlineOptions {
  color?: THREE.ColorRepresentation;
  /** World-space extrusion thickness along vertex normals (or fallback scale). */
  thickness?: number;
  snapResolution?: [number, number];
  enableJitter?: boolean;
}

const DEFAULT_SNAP: [number, number] = [135, 240];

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
    snapResolution = DEFAULT_SNAP,
    enableJitter = true,
  } = options;

  if (map) {
    map.magFilter = THREE.NearestFilter;
    map.minFilter = THREE.NearestFilter;
    map.generateMipmaps = false;
  }

  const mat = new THREE.MeshLambertMaterial({
    color,
    map,
    emissive,
    emissiveIntensity,
    flatShading: true,
    side,
    vertexColors,
  });

  if (enableJitter) {
    mat.onBeforeCompile = (shader) => {
      injectPs1Snap(shader, snapResolution, 0);
    };
    mat.customProgramCacheKey = () => `ps1-jitter-${snapResolution[0]}x${snapResolution[1]}`;
  }

  return mat;
}

/**
 * Creates an inverted-hull BackSide ink-black outline material locked to the same PS1 snap grid.
 */
export function createPs1OutlineMaterial(options: Ps1OutlineOptions = {}): THREE.MeshBasicMaterial {
  const {
    color = 0x09070b,
    thickness = 0.014,
    snapResolution = DEFAULT_SNAP,
    enableJitter = true,
  } = options;

  const mat = new THREE.MeshBasicMaterial({
    color,
    side: THREE.BackSide,
  });

  if (enableJitter) {
    mat.onBeforeCompile = (shader) => {
      injectPs1Snap(shader, snapResolution, thickness);
    };
    mat.customProgramCacheKey = () =>
      `ps1-outline-${snapResolution[0]}x${snapResolution[1]}-${thickness.toFixed(4)}`;
  }

  return mat;
}

/**
 * Attaches a crisp inverted-hull BackSide ink outline child mesh to `target`.
 * Returns the outline mesh and its material so callers can dispose cleanly.
 */
export function attachInkOutline(
  target: THREE.Mesh,
  thickness = 0.016,
  snapResolution: [number, number] = DEFAULT_SNAP,
  color: THREE.ColorRepresentation = 0x09070b,
): { mesh: THREE.Mesh; material: THREE.MeshBasicMaterial } {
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
