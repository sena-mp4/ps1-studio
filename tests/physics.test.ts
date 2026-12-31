import { describe, expect, it } from 'vitest';
import {
  evaluateBuoyancy,
  evaluateSoftBodySquash,
  solveSemiRagdollPart,
  solveSpringDamper1D,
  solveSpringDamper3D,
  solveVerletCloth,
  solveVerletRope,
  type RagdollPartSpec,
} from '../src/core/physics.ts';

describe('deterministic Studio v3.0 physics engine', () => {
  it('computes deterministic spring-damper follow-through matching target with lag', () => {
    const stepFn = (t: number) => (t >= 1.0 ? 1.0 : 0.0);
    const a = solveSpringDamper1D(stepFn, 1.15, 10, 0.45);
    const b = solveSpringDamper1D(stepFn, 1.15, 10, 0.45);
    expect(a).toBe(b); // 100% pure function of t
    expect(a).toBeGreaterThan(0.5);
    expect(a).toBeLessThan(1.4);

    const v3 = solveSpringDamper3D((t) => [t, 0, -t], 2.0, 12, 0.5);
    expect(v3).toHaveLength(3);
    expect(Number.isFinite(v3[0])).toBe(true);
  });

  it('solves Verlet rope chains with pinned anchors and ground clamp', () => {
    const pts = solveVerletRope(
      { nodes: 8, segmentLength: 0.4, gravity: -9.8, groundY: 0.2 },
      () => [-1, 2, 0],
      () => [1, 2, 0],
      (t, i) => [Math.sin(t + i) * 2.0, 0, 0],
      1.5,
    );
    expect(pts).toHaveLength(8);
    expect(pts[0]![0]).toBeCloseTo(-1, 4);
    expect(pts[0]![1]).toBeCloseTo(2, 4);
    expect(pts[7]![0]).toBeCloseTo(1, 4);
    expect(pts[7]![1]).toBeCloseTo(2, 4);
    // Midpoint sags below anchors under gravity
    expect(pts[3]![1]).toBeLessThan(2.0);
    for (const p of pts) expect(p[1]).toBeGreaterThanOrEqual(0.2 - 1e-6);
  });

  it('solves cylindrical Verlet cloth skirts respecting collider push-out', () => {
    const cloth = solveVerletCloth(
      {
        cols: 12,
        rows: 5,
        restSpacingX: 0.05,
        restSpacingY: 0.06,
        cylindricalRadius: 0.14,
        flareOut: 0.06,
        colliderRadius: 0.12,
      },
      () => [0, 0, 1.0],
      (t, u) => [Math.sin(t + u * 4) * 1.2, 0, -0.5],
      0.8,
    );
    expect(cloth).toHaveLength(60);
    // Check bottom row stays outside collider radius
    for (let c = 0; c < 12; c++) {
      const p = cloth[4 * 12 + c]!;
      expect(Math.hypot(p[0], p[2])).toBeGreaterThanOrEqual(0.119);
    }
  });

  it('computes analytical buoyancy heave/pitch/roll & volume-preserving soft body', () => {
    const b0 = evaluateBuoyancy(0.2, -0.3, 1.2, 0.025, 2.5);
    const b1 = evaluateBuoyancy(0.2, -0.3, 1.2, 0.025, 2.5);
    expect(b0).toEqual(b1);
    expect(Math.abs(b0.pitchX)).toBeLessThanOrEqual(0.28);
    expect(Math.abs(b0.rollZ)).toBeLessThanOrEqual(0.28);

    const sb = evaluateSoftBodySquash(0.4, 0.12, 4.0);
    // Volume approximately preserved: sx * sy * sz ~= 1.0
    expect(sb.sx * sb.sy * sb.sz).toBeCloseTo(1.0, 4);
  });

  it('clamps deterministic semi-ragdoll collapse cleanly onto ground plane after bouncing', () => {
    const spec: RagdollPartSpec = {
      id: 'torso',
      initialPos: [0, 1.2, 0],
      initialRot: [0, 0, 0],
      impulse: [0.5, 0.4, -0.2],
      spin: [1.5, 0.2, -1.2],
      restRot: [0.3, 0.1, -0.4],
      restRadius: 0.3,
      seed: 17,
    };
    const start = solveSemiRagdollPart(spec, 0, 0);
    expect(start.pos).toEqual([0, 1.2, 0]);
    expect(start.bounces).toBe(0);

    const settled = solveSemiRagdollPart(spec, 2.2, 0);
    expect(settled.pos[1]).toBeGreaterThanOrEqual(0.3 - 1e-6);
    expect(settled.bounces).toBeGreaterThanOrEqual(1);
    expect(settled.pos[0]).toBeGreaterThan(0);
  });
});
