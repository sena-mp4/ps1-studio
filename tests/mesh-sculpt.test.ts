import { describe, expect, it } from 'vitest';
import {
  countTriangles,
  sculptAlongSpline,
  sculptFeminineHeadGeometry,
  sculptLoft,
  sculptMasculineHeadGeometry,
} from '../src/actors/meshSculpt.ts';

describe('Studio v3.0 smooth spline sculptor', () => {
  it('lofts high-resolution smooth geometry with normals and clean UVs', () => {
    const geo = sculptLoft(
      [
        { y: 0, rx: 0.1, rz: 0.1 },
        { y: 0.5, rx: 0.18, rz: 0.15, bulgeFront: 0.03 },
        { y: 1, rx: 0.08, rz: 0.08 },
      ],
      { radialSegments: 24, curveSubdivs: 2 },
    );
    expect(geo.getAttribute('normal')).toBeDefined();
    expect(geo.getAttribute('uv')).toBeDefined();
    expect(countTriangles(geo)).toBeGreaterThan(200);
    geo.dispose();
  });

  it('produces dense smooth feminine and masculine head topologies', () => {
    const fHead = sculptFeminineHeadGeometry(28);
    const mHead = sculptMasculineHeadGeometry(22);
    expect(countTriangles(fHead)).toBeGreaterThan(900);
    expect(countTriangles(mHead)).toBeGreaterThan(600);
    fHead.dispose();
    mHead.dispose();
  });

  it('lofts curved Bishop-frame spline tubes cleanly for hair locks and fingers', () => {
    const tube = sculptAlongSpline(
      [
        [0, 0, 0],
        [0.05, -0.1, 0.02],
        [0.14, -0.2, -0.02],
      ],
      [0.05, 0.04, 0.01],
      { radialSegments: 12, lengthSegments: 8 },
    );
    expect(tube.getAttribute('normal')).toBeDefined();
    expect(countTriangles(tube)).toBeGreaterThan(150);
    tube.dispose();
  });
});
