import { describe, expect, it } from 'vitest';
import {
  isPointExcluded,
  samplePoissonDisk,
  type ExclusionZone,
} from '../src/core/poissonDisk.ts';

describe('pure Bridson Poisson-disk clutter sampler', () => {
  it('enforces minimum Euclidean spacing and deterministic seeding', () => {
    const opts = { width: 12, depth: 12, minDist: 1.0, seed: 4242, maxSamples: 80 };
    const runA = samplePoissonDisk(opts);
    const runB = samplePoissonDisk(opts);

    expect(runA.length).toBeGreaterThan(25);
    expect(runA).toEqual(runB);

    for (let i = 0; i < runA.length; i++) {
      for (let j = i + 1; j < runA.length; j++) {
        const d = Math.hypot(runA[i]!.x - runA[j]!.x, runA[i]!.z - runA[j]!.z);
        expect(d).toBeGreaterThanOrEqual(opts.minDist - 1e-6);
      }
    }
  });

  it('respects circle and corridor rect exclusion zones cleanly', () => {
    const zones: ExclusionZone[] = [
      { kind: 'circle', x: 0, z: 0, radius: 1.8 },
      { kind: 'rect', minX: -0.9, maxX: 0.9, minZ: 0.5, maxZ: 5.5 },
    ];
    const pts = samplePoissonDisk({
      width: 14,
      depth: 14,
      minDist: 0.75,
      seed: 109,
      maxSamples: 120,
      exclusionZones: zones,
    });

    expect(pts.length).toBeGreaterThan(20);
    for (const p of pts) {
      expect(isPointExcluded(p.x, p.z, zones)).toBe(false);
    }
  });
});
