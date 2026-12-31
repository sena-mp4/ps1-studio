import * as THREE from 'three';

export interface Ps1MaterialOptions {
  color?: THREE.ColorRepresentation;
  map?: THREE.Texture;
  emissive?: THREE.ColorRepresentation;
  emissiveIntensity?: number;
  side?: THREE.Side;
  /** Snap grid resolution in clip space (lower = stronger PS1 wobble). */
  snapResolution?: [number, number];
  /** Enable classic PS1 vertex snapping (default: true). */
  enableJitter?: boolean;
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
    snapResolution = [120, 213],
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
  });

  if (enableJitter) {
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uPs1Snap = {
        value: new THREE.Vector2(snapResolution[0], snapResolution[1]),
      };
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
uniform vec2 uPs1Snap;`,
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
    };
    mat.customProgramCacheKey = () => `ps1-jitter-${snapResolution[0]}x${snapResolution[1]}`;
  }

  return mat;
}
