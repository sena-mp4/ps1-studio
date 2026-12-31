import * as THREE from 'three';

export interface LoftRing {
  y: number;
  /** Half-width along X */
  rx: number;
  /** Half-depth along Z (front=+Z, back=-Z) */
  rz: number;
  /** Optional center X offset */
  ox?: number;
  /** Optional center Z offset */
  oz?: number;
  /** Optional front (+Z) multiplier for chest/brow/nose/knee shaping */
  frontScale?: number;
  /** Optional back (-Z) multiplier for glutes/calf/cranium shaping */
  backScale?: number;
  /** Optional cheek/jaw taper when > 0 (narrows X toward +Z front) */
  frontTaperX?: number;
}

/**
 * Generates an anatomical lofted BufferGeometry from ordered Y cross-section rings.
 * Ring vertex index 0 starts at +Z (front center) or wraps smoothly with clean UVs for pixel textures.
 * Top and bottom caps seal the mesh watertight without detached floating parts.
 */
export function buildLoftedGeometry(
  rings: LoftRing[],
  segments = 8,
  capBottom = true,
  capTop = true,
): THREE.BufferGeometry {
  if (rings.length < 2) {
    throw new Error('buildLoftedGeometry requires at least 2 cross-section rings.');
  }

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const cols = segments + 1;
  const minY = rings[0]!.y;
  const maxY = rings[rings.length - 1]!.y;
  const height = Math.max(0.0001, maxY - minY);

  for (let r = 0; r < rings.length; r++) {
    const ring = rings[r]!;
    const ox = ring.ox ?? 0;
    const oz = ring.oz ?? 0;
    const fScale = ring.frontScale ?? 1;
    const bScale = ring.backScale ?? 1;
    const fTaper = ring.frontTaperX ?? 0;
    const v = (ring.y - minY) / height;

    for (let s = 0; s <= segments; s++) {
      // u = 0.5 corresponds to exact front (+Z) center so face textures map cleanly!
      const u = s / segments;
      const angle = (u - 0.5) * Math.PI * 2;
      const sinA = Math.sin(angle);
      const cosA = Math.cos(angle);

      let x = sinA * ring.rx;
      if (cosA > 0 && fTaper !== 0) {
        x *= 1 - fTaper * cosA;
      }
      const z = cosA * ring.rz * (cosA >= 0 ? fScale : bScale);

      positions.push(ox + x, ring.y, oz + z);
      uvs.push(u, v);
    }
  }

  for (let r = 0; r < rings.length - 1; r++) {
    for (let s = 0; s < segments; s++) {
      const a = r * cols + s;
      const b = a + 1;
      const c = (r + 1) * cols + s;
      const d = c + 1;
      indices.push(a, b, d);
      indices.push(a, d, c);
    }
  }

  if (capBottom) {
    const first = rings[0]!;
    const centerIdx = positions.length / 3;
    positions.push(first.ox ?? 0, first.y, first.oz ?? 0);
    uvs.push(0.5, 0);
    for (let s = 0; s < segments; s++) {
      indices.push(centerIdx, s + 1, s);
    }
  }

  if (capTop) {
    const last = rings[rings.length - 1]!;
    const baseRow = (rings.length - 1) * cols;
    const centerIdx = positions.length / 3;
    positions.push(last.ox ?? 0, last.y, last.oz ?? 0);
    uvs.push(0.5, 1);
    for (let s = 0; s < segments; s++) {
      indices.push(centerIdx, baseRow + s, baseRow + s + 1);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Generates an anatomical sculpted PS1/PS2 head BufferGeometry with distinct female/male proportions.
 * Includes rounded cranium, cheekbones, subtle nose bridge protrusion, and tapered/squared jaw.
 */
export function buildSculptedHeadGeometry(variant: 'female' | 'male'): THREE.BufferGeometry {
  const isFem = variant === 'female';
  const rings: LoftRing[] = isFem
    ? [
        // Tapered delicate chin -> jawline -> cheekbones -> eye socket brow -> rounded cranium
        { y: -0.118, rx: 0.036, rz: 0.038, oz: 0.034, frontScale: 1.15, backScale: 0.72 },
        { y: -0.092, rx: 0.068, rz: 0.072, oz: 0.018, frontScale: 1.1, backScale: 0.85, frontTaperX: 0.22 },
        { y: -0.048, rx: 0.088, rz: 0.094, oz: 0.008, frontScale: 1.08, backScale: 0.94, frontTaperX: 0.14 },
        { y: -0.002, rx: 0.101, rz: 0.108, oz: 0.002, frontScale: 1.06, backScale: 1.0, frontTaperX: 0.06 },
        { y: 0.045, rx: 0.102, rz: 0.114, oz: -0.004, frontScale: 1.04, backScale: 1.06 },
        { y: 0.094, rx: 0.096, rz: 0.112, oz: -0.008, frontScale: 0.96, backScale: 1.08 },
        { y: 0.132, rx: 0.068, rz: 0.082, oz: -0.01, frontScale: 0.94, backScale: 1.02 },
        { y: 0.148, rx: 0.022, rz: 0.028, oz: -0.01 },
      ]
    : [
        // Stronger squared jawline -> brow ridge -> solid cranium (RE4 / SH2 style)
        { y: -0.122, rx: 0.056, rz: 0.052, oz: 0.032, frontScale: 1.12, backScale: 0.76 },
        { y: -0.088, rx: 0.086, rz: 0.086, oz: 0.016, frontScale: 1.08, backScale: 0.9, frontTaperX: 0.05 },
        { y: -0.04, rx: 0.098, rz: 0.102, oz: 0.006, frontScale: 1.06, backScale: 0.96, frontTaperX: 0.06 },
        { y: 0.008, rx: 0.108, rz: 0.114, oz: 0.002, frontScale: 1.08, backScale: 1.02 },
        { y: 0.052, rx: 0.108, rz: 0.118, oz: -0.003, frontScale: 1.12, backScale: 1.06 },
        { y: 0.098, rx: 0.1, rz: 0.114, oz: -0.008, frontScale: 0.96, backScale: 1.08 },
        { y: 0.136, rx: 0.072, rz: 0.085, oz: -0.01 },
        { y: 0.152, rx: 0.025, rz: 0.03, oz: -0.01 },
      ];

  const geo = buildLoftedGeometry(rings, 10, true, true);
  // Subtle sculpted nose bridge extrusion along front (+Z) center seam
  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    if (z > 0.07 && Math.abs(x) < 0.028 && y > -0.042 && y < 0.032) {
      const noseStrength = isFem ? 0.018 : 0.025;
      const t = 1 - Math.abs(y + 0.008) / 0.042;
      pos.setZ(i, z + Math.max(0, t) * noseStrength);
    }
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Generates a planar sculpted face plate overlay? No — maps front hemisphere UVs cleanly on head!
 * Adjusts UVs so face canvas texture (0..1) centers tightly across the front facial arc.
 */
export function remapHeadFaceUvs(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const pos = geo.getAttribute('position');
  const uv = geo.getAttribute('uv');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    if (z > 0.012) {
      const u = Math.max(0.02, Math.min(0.98, 0.5 + x / 0.215));
      const v = Math.max(0.02, Math.min(0.98, (y + 0.125) / 0.26));
      uv.setXY(i, u, v);
    } else {
      // Back & side pixels sample neutral edge skin tone (corner pixel)
      uv.setXY(i, 0.04, 0.92);
    }
  }
  uv.needsUpdate = true;
  return geo;
}
