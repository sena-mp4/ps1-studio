import { describe, expect, it } from 'vitest';
import {
  computeWalkCycle,
  easeAnticipate,
  easeOvershoot,
  stepTimeFps,
} from '../src/actors/acting.ts';
import {
  evaluateCameraShot,
  type CameraSubShot,
} from '../src/engine/cameraDirector.ts';

describe('camera director & acting curves', () => {
  const shots: CameraSubShot[] = [
    {
      id: 'intro',
      mode: 'dolly-in',
      from: 0,
      to: 0.6,
      start: { pos: [0, 1.4, 3.0], look: [0, 1.1, 0], fov: 46 },
      end: { pos: [0, 1.4, 2.0], look: [0, 1.1, 0], fov: 42 },
      sway: 0,
    },
    {
      id: 'impact-pov',
      mode: 'prop-pov',
      from: 0.6,
      to: 1.0,
      start: { pos: [0.6, 0.4, 0.8], look: [0, 0.9, -1], fov: 56, rollRad: -0.05 },
      impacts: [{ at: 0.7, duration: 0.15, amp: 0.1 }],
      sway: 0,
    },
  ];

  it('transitions across multi-subshot beats and applies snap-zoom on gold captions', () => {
    const s0 = evaluateCameraShot(shots, 0.0, 0, false);
    expect(s0.subshotId).toBe('intro');
    expect(s0.pos[2]).toBeCloseTo(3.0, 4);
    expect(s0.fov).toBeCloseTo(46, 4);

    const sGold = evaluateCameraShot(shots, 0.3, 1.0, true);
    const sNorm = evaluateCameraShot(shots, 0.3, 1.0, false);
    expect(sGold.fov).toBeLessThan(sNorm.fov);

    const sPov = evaluateCameraShot(shots, 0.75, 2.2, false);
    expect(sPov.subshotId).toBe('impact-pov');
    expect(sPov.mode).toBe('prop-pov');
    expect(sPov.rollRad).not.toBe(0);
  });

  it('provides anticipation, overshoot, stepped 15fps time, and symmetric walk cycle', () => {
    expect(easeAnticipate(0.125, 0.14)).toBeLessThan(0);
    expect(easeAnticipate(1.0)).toBeCloseTo(1, 5);
    expect(easeOvershoot(0.7, 1.45)).toBeGreaterThan(0.95);
    expect(stepTimeFps(0.19, 15)).toBeCloseTo(2 / 15, 5);

    const wc = computeWalkCycle(0.4);
    expect(wc.leftLegX).toBeCloseTo(-wc.rightLegX, 5);
    expect(wc.leftArmX).toBeCloseTo(-wc.rightArmX, 5);
  });
});
