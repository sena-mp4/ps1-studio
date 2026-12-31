export interface Point2D {
  x: number;
  z: number;
}

export type ExclusionZone =
  | { kind: 'circle'; x: number; z: number; radius: number }
  | { kind: 'rect'; minX: number; maxX: number; minZ: number; maxZ: number };

export interface PoissonDiskOptions {
  width: number;
  depth: number;
  minDist: number;
  seed?: number;
  maxAttempts?: number;
  maxSamples?: number;
  centerX?: number;
  centerZ?: number;
  exclusionZones?: ExclusionZone[];
}

/** Deterministic seeded Mulberry32 PRNG (pure, zero side effects). */
export function createSeededRng(seed = 1337): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Checks whether a 2D world point lies inside any exclusion zone. */
export function isPointExcluded(x: number, z: number, zones?: ExclusionZone[]): boolean {
  if (!zones || zones.length === 0) return false;
  for (const zone of zones) {
    if (zone.kind === 'circle') {
      const dx = x - zone.x;
      const dz = z - zone.z;
      if (dx * dx + dz * dz < zone.radius * zone.radius) return true;
    } else if (x >= zone.minX && x <= zone.maxX && z >= zone.minZ && z <= zone.maxZ) {
      return true;
    }
  }
  return false;
}

/**
 * Pure deterministic 2D Bridson Poisson-disk sampler over a centered rectangle.
 * Guarantees minimum Euclidean spacing `minDist` between every returned pair
 * and cleanly skips all configured `exclusionZones` (paths, clearings, camera corridors).
 */
export function samplePoissonDisk(options: PoissonDiskOptions): Point2D[] {
  const {
    width,
    depth,
    minDist,
    seed = 2026,
    maxAttempts = 24,
    maxSamples = 500,
    centerX = 0,
    centerZ = 0,
    exclusionZones = [],
  } = options;

  if (width <= 0 || depth <= 0 || minDist <= 0) return [];

  const rng = createSeededRng(seed);
  const cellSize = minDist / Math.SQRT2;
  const cols = Math.max(1, Math.ceil(width / cellSize));
  const rows = Math.max(1, Math.ceil(depth / cellSize));
  const grid = new Int32Array(cols * rows);
  grid.fill(-1);

  const minX = centerX - width * 0.5;
  const minZ = centerZ - depth * 0.5;
  const maxX = centerX + width * 0.5;
  const maxZ = centerZ + depth * 0.5;

  const samples: Point2D[] = [];
  const active: number[] = [];
  const minDistSq = minDist * minDist;

  const gridIdx = (x: number, z: number): number => {
    const gx = Math.floor((x - minX) / cellSize);
    const gz = Math.floor((z - minZ) / cellSize);
    if (gx < 0 || gx >= cols || gz < 0 || gz >= rows) return -1;
    return gz * cols + gx;
  };

  const canPlace = (x: number, z: number): boolean => {
    if (x < minX || x > maxX || z < minZ || z > maxZ) return false;
    const gx = Math.floor((x - minX) / cellSize);
    const gz = Math.floor((z - minZ) / cellSize);
    const x0 = Math.max(0, gx - 2);
    const x1 = Math.min(cols - 1, gx + 2);
    const z0 = Math.max(0, gz - 2);
    const z1 = Math.min(rows - 1, gz + 2);

    for (let zz = z0; zz <= z1; zz++) {
      for (let xx = x0; xx <= x1; xx++) {
        const sIdx = grid[zz * cols + xx]!;
        if (sIdx >= 0) {
          const other = samples[sIdx]!;
          const dx = x - other.x;
          const dz = z - other.z;
          if (dx * dx + dz * dz < minDistSq) return false;
        }
      }
    }
    return true;
  };

  // Pick a valid initial seed sample
  let seedFound = false;
  for (let tries = 0; tries < 60; tries++) {
    const sx = minX + rng() * width;
    const sz = minZ + rng() * depth;
    const idx = gridIdx(sx, sz);
    if (idx >= 0) {
      samples.push({ x: sx, z: sz });
      grid[idx] = 0;
      active.push(0);
      seedFound = true;
      break;
    }
  }
  if (!seedFound) return [];

  while (active.length > 0 && samples.length < maxSamples * 2) {
    const pick = Math.floor(rng() * active.length);
    const origin = samples[active[pick]!]!;
    let placed = false;

    for (let k = 0; k < maxAttempts; k++) {
      const angle = rng() * Math.PI * 2;
      const radius = minDist * (1 + rng());
      const nx = origin.x + Math.cos(angle) * radius;
      const nz = origin.z + Math.sin(angle) * radius;
      if (!canPlace(nx, nz)) continue;

      const idx = gridIdx(nx, nz);
      if (idx < 0) continue;
      const newIdx = samples.length;
      samples.push({ x: nx, z: nz });
      grid[idx] = newIdx;
      active.push(newIdx);
      placed = true;
      break;
    }

    if (!placed) {
      active.splice(pick, 1);
    }
  }

  // Filter exclusion zones AFTER Poisson expansion so excluded regions never stall propagation
  const filtered: Point2D[] = [];
  for (const pt of samples) {
    if (!isPointExcluded(pt.x, pt.z, exclusionZones)) {
      filtered.push(pt);
      if (filtered.length >= maxSamples) break;
    }
  }
  return filtered;
}
