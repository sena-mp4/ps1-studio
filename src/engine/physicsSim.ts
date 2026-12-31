import * as THREE from 'three';
import {
  evaluateBuoyancy,
  solveSemiRagdollPart,
  solveVerletCloth,
  solveVerletRope,
  type RagdollPartSpec,
  type VerletClothConfig,
  type VerletRopeConfig,
} from '../core/physics.ts';

export interface VerletClothBinding {
  readonly mesh: THREE.Mesh;
  update(
    timeSec: number,
    originVelocityFn?: (t: number) => [number, number, number],
    windFn?: (t: number, u: number, v: number) => [number, number, number],
  ): void;
  dispose(): void;
}

/**
 * Creates a smooth double-sided BufferGeometry mesh driven deterministically by Verlet cloth simulation.
 * Works for cylindrical skirts/mini-dresses, capes/cloaks, surcoats, and hanging storm tarps.
 */
export function createVerletClothMesh(
  cfg: VerletClothConfig,
  material: THREE.Material,
  name = 'verlet_cloth',
): VerletClothBinding {
  const { cols, rows } = cfg;
  const isCyl = Boolean(cfg.cylindricalRadius && cfg.cylindricalRadius > 0.001);
  // Extra wrap column when cylindrical so UVs seal cleanly without seam wrap artifacts
  const meshCols = isCyl ? cols + 1 : cols;
  const positions = new Float32Array(meshCols * rows * 3);
  const uvs = new Float32Array(meshCols * rows * 2);
  const indices: number[] = [];

  for (let r = 0; r < rows; r++) {
    const v = rows > 1 ? 1 - r / (rows - 1) : 1;
    for (let c = 0; c < meshCols; c++) {
      const idx = r * meshCols + c;
      uvs[idx * 2] = c / Math.max(1, meshCols - 1);
      uvs[idx * 2 + 1] = v;
    }
  }

  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < meshCols - 1; c++) {
      const a = r * meshCols + c;
      const b = a + 1;
      const d = (r + 1) * meshCols + c;
      const e = d + 1;
      indices.push(a, d, b);
      indices.push(b, d, e);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);

  const mesh = new THREE.Mesh(geo, material);
  mesh.name = name;
  mesh.castShadow = true;
  mesh.receiveShadow = true;

  const defaultVel = (): [number, number, number] => [0, 0, 0];
  const defaultWind = (t: number, u: number, v: number): [number, number, number] => [
    Math.sin(t * 2.3 + u * 4.5 + v * 1.8) * 1.25,
    0,
    Math.cos(t * 1.9 + u * 3.2) * 1.05,
  ];

  const update = (
    timeSec: number,
    originVelocityFn: (t: number) => [number, number, number] = defaultVel,
    windFn: (t: number, u: number, v: number) => [number, number, number] = defaultWind,
  ): void => {
    const pts = solveVerletCloth(cfg, originVelocityFn, windFn, timeSec);
    const attr = geo.getAttribute('position') as THREE.BufferAttribute;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < meshCols; c++) {
        const srcCol = isCyl ? c % cols : c;
        const p = pts[r * cols + srcCol]!;
        const dst = r * meshCols + c;
        attr.setXYZ(dst, p[0], p[1], p[2]);
      }
    }
    attr.needsUpdate = true;
    geo.computeVertexNormals();
  };

  // Seed initial geometry immediately at t=0
  update(0);

  return {
    mesh,
    update,
    dispose: () => {
      geo.dispose();
    },
  };
}

export interface VerletRopeBinding {
  readonly line: THREE.Mesh;
  update(timeSec: number): void;
  dispose(): void;
}

/**
 * Creates a thick, visible 3D Verlet rope/cable ribbon/tube updated deterministically every frame.
 * Ideal for overhead storm power cables, menhir ritual cords, and lantern chains.
 */
export function createVerletRopeMesh(
  cfg: VerletRopeConfig,
  thickness: number,
  material: THREE.Material,
  anchorStart: (t: number) => [number, number, number],
  anchorEnd: ((t: number) => [number, number, number]) | null,
  windFn: (t: number, nodeIdx: number) => [number, number, number],
  name = 'verlet_rope',
): VerletRopeBinding {
  const nodes = cfg.nodes;
  const radial = 5;
  const cols = radial + 1;
  const positions = new Float32Array(nodes * cols * 3);
  const indices: number[] = [];

  for (let i = 0; i < nodes - 1; i++) {
    for (let s = 0; s < radial; s++) {
      const a = i * cols + s;
      const b = a + 1;
      const c = (i + 1) * cols + s;
      const d = c + 1;
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setIndex(indices);

  const line = new THREE.Mesh(geo, material);
  line.name = name;
  line.castShadow = true;

  const pPrev = new THREE.Vector3();
  const pCurr = new THREE.Vector3();
  const pNext = new THREE.Vector3();
  const tangent = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const right = new THREE.Vector3();
  const ortho = new THREE.Vector3();

  const update = (timeSec: number): void => {
    const pts = solveVerletRope(cfg, anchorStart, anchorEnd, windFn, timeSec);
    const attr = geo.getAttribute('position') as THREE.BufferAttribute;

    for (let i = 0; i < nodes; i++) {
      const cur = pts[i]!;
      const prev = pts[Math.max(0, i - 1)]!;
      const next = pts[Math.min(nodes - 1, i + 1)]!;
      pPrev.set(prev[0], prev[1], prev[2]);
      pCurr.set(cur[0], cur[1], cur[2]);
      pNext.set(next[0], next[1], next[2]);

      tangent.subVectors(pNext, pPrev).normalize();
      if (Math.abs(tangent.dot(up)) > 0.96) {
        right.set(1, 0, 0).cross(tangent).normalize();
      } else {
        right.crossVectors(up, tangent).normalize();
      }
      ortho.crossVectors(tangent, right).normalize();

      for (let s = 0; s <= radial; s++) {
        const ang = (s / radial) * Math.PI * 2;
        const ox = Math.cos(ang) * thickness;
        const oy = Math.sin(ang) * thickness;
        attr.setXYZ(
          i * cols + s,
          pCurr.x + right.x * ox + ortho.x * oy,
          pCurr.y + right.y * ox + ortho.y * oy,
          pCurr.z + right.z * ox + ortho.z * oy,
        );
      }
    }
    attr.needsUpdate = true;
    geo.computeVertexNormals();
  };

  update(0);

  return {
    line,
    update,
    dispose: () => {
      geo.dispose();
    },
  };
}

/**
 * Applies smooth deterministic soft-body wave wobble / pulse deformation directly to a geometry.
 */
export function applySoftBodyWave(
  geo: THREE.BufferGeometry,
  basePositions: Float32Array,
  timeSec: number,
  amp = 0.032,
  freq = 4.2,
  spatialFreq = 3.6,
): void {
  const attr = geo.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < attr.count; i++) {
    const bx = basePositions[i * 3]!;
    const by = basePositions[i * 3 + 1]!;
    const bz = basePositions[i * 3 + 2]!;
    const w = Math.sin(by * spatialFreq + timeSec * freq) * amp;
    const w2 = Math.cos(bx * spatialFreq * 0.8 + timeSec * (freq * 0.82)) * amp * 0.55;
    attr.setXYZ(i, bx + w * 0.65, by + w2 * 0.5, bz + w * 0.65);
  }
  attr.needsUpdate = true;
  geo.computeVertexNormals();
}

/** Applies analytical multi-wave buoyancy heave/pitch/roll to any floating Object3D. */
export function applyBuoyancy(
  obj: THREE.Object3D,
  x: number,
  z: number,
  baseY: number,
  timeSec: number,
  waveAmp = 0.022,
  waveFreq = 2.4,
): void {
  const b = evaluateBuoyancy(x, z, timeSec, waveAmp, waveFreq);
  obj.position.set(x, baseY + b.heaveY, z);
  obj.rotation.x = b.pitchX;
  obj.rotation.z = b.rollZ;
}

/** Applies deterministic semi-ragdoll collapse pose to a detached limb/torso/prop mesh. */
export function applySemiRagdoll(
  obj: THREE.Object3D,
  spec: RagdollPartSpec,
  collapseElapsedSec: number,
  groundY = 0,
): void {
  const pose = solveSemiRagdollPart(spec, collapseElapsedSec, groundY);
  obj.position.set(pose.pos[0], pose.pos[1], pose.pos[2]);
  obj.rotation.set(pose.rot[0], pose.rot[1], pose.rot[2]);
}
