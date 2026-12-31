import * as THREE from 'three';

export interface SculptRing {
  y: number;
  rx: number;
  rz: number;
  ox?: number;
  oz?: number;
  /** Pinches front (+Z) width or tapers chin/jaw */
  pinchFront?: number;
  /** Pinches back (-Z) width */
  pinchBack?: number;
  /** Local front bulge/recess (+Z forward) */
  bulgeFront?: number;
  /** Local back bulge/recess (-Z back) */
  bulgeBack?: number;
  /** Subtle squareness (0 = pure ellipse, 0.3 = subtle sculpted shoulder/jaw plane) */
  squareness?: number;
  /** Twist around Y axis in radians */
  twist?: number;
  /** Custom radial modifier per angle theta (0 = +Z front, +PI/2 = +X right) */
  mod?: (sinT: number, cosT: number, theta: number) => { dr?: number; dy?: number; dx?: number; dz?: number };
}

export interface SculptLoftOptions {
  radialSegments?: number;
  /** Number of Catmull-Rom longitudinal steps interpolated per ring span */
  curveSubdivs?: number;
  capTop?: boolean;
  capBottom?: boolean;
  /** 'cylindrical' continuous UVs or 'frontal' distortion-free head/face projection */
  uvMode?: 'cylindrical' | 'frontal' | 'planar-y';
  /** Keep sharp UV seam at back (-Z) by default */
  seamAtBack?: boolean;
}

function catmullRom(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

function sampleRingProp(rings: SculptRing[], idx: number, key: keyof SculptRing): number {
  const clamped = Math.max(0, Math.min(rings.length - 1, idx));
  const val = rings[clamped]![key];
  return typeof val === 'number' ? val : 0;
}

function interpolateRings(rings: SculptRing[], subdivs: number): Array<{
  y: number;
  rx: number;
  rz: number;
  ox: number;
  oz: number;
  pinchFront: number;
  pinchBack: number;
  bulgeFront: number;
  bulgeBack: number;
  squareness: number;
  twist: number;
  mod?: SculptRing['mod'];
  aIdx: number;
  bIdx: number;
  localT: number;
}> {
  if (subdivs <= 1 || rings.length < 2) {
    return rings.map((r, i) => ({
      y: r.y,
      rx: Math.max(0.0005, r.rx),
      rz: Math.max(0.0005, r.rz),
      ox: r.ox ?? 0,
      oz: r.oz ?? 0,
      pinchFront: r.pinchFront ?? 0,
      pinchBack: r.pinchBack ?? 0,
      bulgeFront: r.bulgeFront ?? 0,
      bulgeBack: r.bulgeBack ?? 0,
      squareness: r.squareness ?? 0,
      twist: r.twist ?? 0,
      mod: r.mod,
      aIdx: i,
      bIdx: i,
      localT: 0,
    }));
  }

  const out: ReturnType<typeof interpolateRings> = [];
  for (let i = 0; i < rings.length - 1; i++) {
    const steps = i === rings.length - 2 ? subdivs : subdivs;
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      const evalKey = (k: keyof SculptRing): number =>
        catmullRom(
          sampleRingProp(rings, i - 1, k),
          sampleRingProp(rings, i, k),
          sampleRingProp(rings, i + 1, k),
          sampleRingProp(rings, i + 2, k),
          t,
        );
      out.push({
        y: evalKey('y'),
        rx: Math.max(0.0005, evalKey('rx')),
        rz: Math.max(0.0005, evalKey('rz')),
        ox: evalKey('ox'),
        oz: evalKey('oz'),
        pinchFront: evalKey('pinchFront'),
        pinchBack: evalKey('pinchBack'),
        bulgeFront: evalKey('bulgeFront'),
        bulgeBack: evalKey('bulgeBack'),
        squareness: Math.max(0, Math.min(0.65, evalKey('squareness'))),
        twist: evalKey('twist'),
        aIdx: i,
        bIdx: i + 1,
        localT: t,
      });
    }
  }
  const last = rings[rings.length - 1]!;
  out.push({
    y: last.y,
    rx: Math.max(0.0005, last.rx),
    rz: Math.max(0.0005, last.rz),
    ox: last.ox ?? 0,
    oz: last.oz ?? 0,
    pinchFront: last.pinchFront ?? 0,
    pinchBack: last.pinchBack ?? 0,
    bulgeFront: last.bulgeFront ?? 0,
    bulgeBack: last.bulgeBack ?? 0,
    squareness: last.squareness ?? 0,
    twist: last.twist ?? 0,
    mod: last.mod,
    aIdx: rings.length - 1,
    bIdx: rings.length - 1,
    localT: 0,
  });
  return out;
}

/**
 * High-resolution Catmull-Rom spline cross-section lofter producing smooth normals
 * and clean UVs (20-28+ radial segments recommended for Studio v3.0 hero assets).
 */
export function sculptLoft(rings: SculptRing[], options: SculptLoftOptions = {}): THREE.BufferGeometry {
  const {
    radialSegments = 24,
    curveSubdivs = 2,
    capTop = true,
    capBottom = true,
    uvMode = 'cylindrical',
    seamAtBack = true,
  } = options;

  const sampled = interpolateRings(rings, curveSubdivs);
  const rows = sampled.length;
  const cols = radialSegments + 1;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const minY = sampled[0]!.y;
  const maxY = sampled[rows - 1]!.y;
  const spanY = Math.max(0.0001, maxY - minY);

  for (let r = 0; r < rows; r++) {
    const ring = sampled[r]!;
    const vNorm = (ring.y - minY) / spanY;
    const modA = rings[ring.aIdx]?.mod;
    const modB = rings[ring.bIdx]?.mod;

    for (let s = 0; s <= radialSegments; s++) {
      const u = s / radialSegments;
      const baseAngle = seamAtBack ? Math.PI + u * Math.PI * 2 : u * Math.PI * 2;
      const theta = baseAngle + ring.twist;
      const sinT = Math.sin(theta);
      const cosT = Math.cos(theta);

      // Optional subtle super-ellipse squaring for structured shoulders/jaws
      const sq = ring.squareness;
      let sx = sinT;
      let cz = cosT;
      if (sq > 0.001) {
        const exp = 1 - sq * 0.45;
        sx = Math.sign(sinT) * Math.pow(Math.abs(sinT), exp);
        cz = Math.sign(cosT) * Math.pow(Math.abs(cosT), exp);
      }

      let x = sx * ring.rx;
      let z = cz * ring.rz;
      let y = ring.y;

      // Front/back pinch & bulge sculpting
      if (cosT > 0) {
        x *= 1 - ring.pinchFront * cosT;
        z += ring.bulgeFront * cosT * cosT;
      } else {
        const bc = -cosT;
        x *= 1 - ring.pinchBack * bc;
        z -= ring.bulgeBack * bc * bc;
      }

      // Blend custom radial modifiers along spline
      if (modA || modB) {
        const ma = modA ? modA(sinT, cosT, theta) : {};
        const mb = modB ? modB(sinT, cosT, theta) : {};
        const lt = ring.localT;
        const dr = (ma.dr ?? 0) * (1 - lt) + (mb.dr ?? 0) * lt;
        const dy = (ma.dy ?? 0) * (1 - lt) + (mb.dy ?? 0) * lt;
        const dx = (ma.dx ?? 0) * (1 - lt) + (mb.dx ?? 0) * lt;
        const dz = (ma.dz ?? 0) * (1 - lt) + (mb.dz ?? 0) * lt;
        x += sinT * dr + dx;
        z += cosT * dr + dz;
        y += dy;
      }

      positions.push(x + ring.ox, y, z + ring.oz);

      if (uvMode === 'planar-y') {
        uvs.push(0.5 + x * 2, 0.5 + z * 2);
      } else {
        uvs.push(u, vNorm);
      }
    }
  }

  // CCW outward winding for rings ordered bottom -> top
  for (let r = 0; r < rows - 1; r++) {
    for (let s = 0; s < radialSegments; s++) {
      const a = r * cols + s;
      const b = a + 1;
      const c = (r + 1) * cols + s;
      const d = c + 1;
      indices.push(a, b, d);
      indices.push(a, d, c);
    }
  }

  if (capBottom && sampled[0]!.rx > 0.001) {
    const first = sampled[0]!;
    const centerIdx = positions.length / 3;
    positions.push(first.ox, first.y, first.oz);
    uvs.push(0.5, 0.02);
    for (let s = 0; s < radialSegments; s++) {
      indices.push(centerIdx, s + 1, s);
    }
  }

  if (capTop && sampled[rows - 1]!.rx > 0.001) {
    const last = sampled[rows - 1]!;
    const baseOffset = (rows - 1) * cols;
    const centerIdx = positions.length / 3;
    positions.push(last.ox, last.y, last.oz);
    uvs.push(0.5, 0.98);
    for (let s = 0; s < radialSegments; s++) {
      indices.push(centerIdx, baseOffset + s, baseOffset + s + 1);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  if (uvMode === 'frontal') {
    remapFrontalFaceUvs(geo);
  }
  return geo;
}

/**
 * Remaps UVs cleanly onto a frontal hemisphere face canvas (256x256 portrait friendly).
 * Front (+Z) maps distortion-free across [0.06..0.94] X and [0.05..0.95] Y;
 * back vertices fold to safe neutral skin margin pixels.
 */
export function remapFrontalFaceUvs(geo: THREE.BufferGeometry): void {
  geo.computeBoundingBox();
  const bb = geo.boundingBox!;
  const pos = geo.getAttribute('position');
  const uv = geo.getAttribute('uv');
  const halfW = Math.max(0.001, (bb.max.x - bb.min.x) * 0.5);
  const spanY = Math.max(0.001, bb.max.y - bb.min.y);
  const cx = (bb.min.x + bb.max.x) * 0.5;
  const cz = (bb.min.z + bb.max.z) * 0.5;

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) - cx;
    const y = pos.getY(i);
    const z = pos.getZ(i) - cz;
    const v = Math.max(0.04, Math.min(0.96, (y - bb.min.y) / spanY));
    if (z >= -0.025) {
      // Gentle cylindrical-planar blend prevents stretching on cheeks
      const uRaw = 0.5 + (x / halfW) * 0.44;
      uv.setXY(i, Math.max(0.04, Math.min(0.96, uRaw)), v);
    } else {
      // Safe neutral forehead/cheek skin tone edge for back of head under hair
      uv.setXY(i, 0.08, 0.88);
    }
  }
  uv.needsUpdate = true;
}

export interface SplineTubeOptions {
  radialSegments?: number;
  lengthSegments?: number;
  /** Optional oval cross-section flattening factor (1 = circular, <1 = ribbon/wing) */
  flattenZ?: number;
  flattenX?: number;
  capStart?: boolean;
  capEnd?: boolean;
}

/**
 * Parallel-transport (Bishop frame) Catmull-Rom 3D tube lofter for curved hair locks,
 * wing-spike bangs, tapered fingers, cloth trims, cables, and organic oak branches.
 */
export function sculptAlongSpline(
  points: Array<[number, number, number]>,
  radii: number[],
  options: SplineTubeOptions = {},
): THREE.BufferGeometry {
  const {
    radialSegments = 12,
    lengthSegments = Math.max(6, (points.length - 1) * 4),
    flattenX = 1,
    flattenZ = 1,
    capStart = true,
    capEnd = true,
  } = options;

  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
  const frames = curve.computeFrenetFrames(lengthSegments, false);
  const cols = radialSegments + 1;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const sampleRadius = (t: number): number => {
    if (radii.length === 1) return Math.max(0.0005, radii[0]!);
    const f = t * (radii.length - 1);
    const i = Math.min(radii.length - 2, Math.floor(f));
    const lt = f - i;
    return Math.max(0.0005, radii[i]! * (1 - lt) + radii[i + 1]! * lt);
  };

  const p = new THREE.Vector3();
  const n = new THREE.Vector3();
  const b = new THREE.Vector3();
  const vPos = new THREE.Vector3();

  for (let i = 0; i <= lengthSegments; i++) {
    const t = i / lengthSegments;
    curve.getPointAt(t, p);
    n.copy(frames.normals[i]!);
    b.copy(frames.binormals[i]!);
    const r = sampleRadius(t);

    for (let s = 0; s <= radialSegments; s++) {
      const u = s / radialSegments;
      const ang = u * Math.PI * 2;
      const cx = Math.cos(ang) * r * flattenX;
      const cy = Math.sin(ang) * r * flattenZ;
      vPos.copy(p).addScaledVector(n, cx).addScaledVector(b, cy);
      positions.push(vPos.x, vPos.y, vPos.z);
      uvs.push(u, t);
    }
  }

  // Outward-facing CCW winding for Bishop-frame tubes so lighting & BackSide outlines work properly
  for (let i = 0; i < lengthSegments; i++) {
    for (let s = 0; s < radialSegments; s++) {
      const a = i * cols + s;
      const bIdx = a + 1;
      const c = (i + 1) * cols + s;
      const d = c + 1;
      indices.push(a, d, c);
      indices.push(a, bIdx, d);
    }
  }

  if (capStart) {
    const p0 = curve.getPointAt(0);
    const cIdx = positions.length / 3;
    positions.push(p0.x, p0.y, p0.z);
    uvs.push(0.5, 0);
    for (let s = 0; s < radialSegments; s++) {
      indices.push(cIdx, s + 1, s);
    }
  }
  if (capEnd) {
    const p1 = curve.getPointAt(1);
    const base = lengthSegments * cols;
    const cIdx = positions.length / 3;
    positions.push(p1.x, p1.y, p1.z);
    uvs.push(0.5, 1);
    for (let s = 0; s < radialSegments; s++) {
      indices.push(cIdx, base + s, base + s + 1);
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
 * High-craft sculpted stylized feminine head (sleek cheeks, subtle brow/eye sockets,
 * delicate upturned nose bridge/tip, soft lips, tapered pointed chin, smooth cranium).
 */
export function sculptFeminineHeadGeometry(radialSegments = 28): THREE.BufferGeometry {
  const noseMod = (amount: number, lipBump = 0, socketDepth = 0, cheekBoost = 0) =>
    (sinT: number, cosT: number): { dr?: number; dz?: number } => {
      if (cosT < 0.05) return {};
      // Narrow delicate nose ridge along center front (|sinT| < 0.25)
      const noseBell = Math.exp(-Math.pow(sinT / 0.16, 2)) * Math.pow(Math.max(0, cosT), 3);
      // Soft orbital socket recess slightly outward from nose
      const eyeSocket =
        (Math.exp(-Math.pow((sinT - 0.36) / 0.16, 2)) +
          Math.exp(-Math.pow((sinT + 0.36) / 0.16, 2))) *
        Math.pow(Math.max(0, cosT), 2);
      // Soft apple-cheek contour
      const cheek =
        (Math.exp(-Math.pow((sinT - 0.56) / 0.22, 2)) +
          Math.exp(-Math.pow((sinT + 0.56) / 0.22, 2))) *
        Math.pow(Math.max(0, cosT), 1.4);
      // Gentle cupid-bow lip contour
      const lips = Math.exp(-Math.pow(sinT / 0.22, 2)) * Math.pow(Math.max(0, cosT), 3);

      return {
        dz: noseBell * amount + lips * lipBump - eyeSocket * socketDepth,
        dr: cheek * cheekBoost,
      };
    };

  const rings: SculptRing[] = [
    { y: -0.145, rx: 0.022, rz: 0.028, oz: 0.042, bulgeFront: 0.012 }, // Pointed delicate chin tip
    { y: -0.122, rx: 0.068, rz: 0.072, oz: 0.026, pinchFront: 0.38, bulgeFront: 0.014, mod: noseMod(0, 0.004, 0, 0) },
    { y: -0.09, rx: 0.105, rz: 0.102, oz: 0.01, pinchFront: 0.2, bulgeFront: 0.008, mod: noseMod(0, 0.012, 0, 0.006) }, // Soft lips
    { y: -0.055, rx: 0.132, rz: 0.122, oz: 0.0, pinchFront: 0.08, bulgeFront: 0.008, mod: noseMod(0.021, 0.004, 0, 0.013) }, // Upturned nose tip + cheeks
    { y: -0.018, rx: 0.146, rz: 0.134, oz: -0.004, mod: noseMod(0.016, 0, 0.008, 0.014) }, // Mid cheek / nose bridge
    { y: 0.024, rx: 0.15, rz: 0.14, oz: -0.006, mod: noseMod(0.008, 0, 0.013, 0.006) }, // Orbital sockets (large anime/Y2K eyes)
    { y: 0.068, rx: 0.148, rz: 0.142, oz: -0.008, bulgeFront: 0.008, bulgeBack: 0.012 }, // Smooth brow & forehead
    { y: 0.118, rx: 0.136, rz: 0.134, oz: -0.012, bulgeBack: 0.018 }, // Upper forehead
    { y: 0.156, rx: 0.102, rz: 0.104, oz: -0.016, bulgeBack: 0.014 }, // Crown curve
    { y: 0.178, rx: 0.048, rz: 0.052, oz: -0.018 },
  ];

  return sculptLoft(rings, {
    radialSegments,
    curveSubdivs: 2,
    capTop: true,
    capBottom: true,
    uvMode: 'frontal',
  });
}

/**
 * Sculpted stylized masculine head (stronger brow ridge, straight nose, pronounced cheeks, angular jaw).
 */
export function sculptMasculineHeadGeometry(radialSegments = 22): THREE.BufferGeometry {
  const mascMod = (nose: number, brow: number, socket: number) =>
    (sinT: number, cosT: number): { dz?: number } => {
      if (cosT < 0.05) return {};
      const nBell = Math.exp(-Math.pow(sinT / 0.17, 2)) * Math.pow(cosT, 3);
      const bRidge = Math.exp(-Math.pow(sinT / 0.52, 2)) * Math.pow(cosT, 2);
      const eye =
        (Math.exp(-Math.pow((sinT - 0.36) / 0.15, 2)) +
          Math.exp(-Math.pow((sinT + 0.36) / 0.15, 2))) *
        Math.pow(cosT, 2);
      return { dz: nBell * nose + bRidge * brow - eye * socket };
    };

  const rings: SculptRing[] = [
    { y: -0.145, rx: 0.046, rz: 0.048, oz: 0.036, squareness: 0.28 }, // Squared chin
    { y: -0.112, rx: 0.088, rz: 0.086, oz: 0.018, squareness: 0.24, pinchFront: 0.12 }, // Angular jaw
    { y: -0.072, rx: 0.112, rz: 0.106, oz: 0.004, squareness: 0.18, mod: mascMod(0.012, 0, 0) },
    { y: -0.032, rx: 0.122, rz: 0.116, oz: 0.0, squareness: 0.12, mod: mascMod(0.026, 0, 0) }, // Strong nose tip
    { y: 0.012, rx: 0.126, rz: 0.122, oz: -0.002, mod: mascMod(0.018, 0, 0.014) }, // Deep set eye sockets
    { y: 0.052, rx: 0.129, rz: 0.126, oz: -0.006, mod: mascMod(0.01, 0.015, 0) }, // Prominent brow ridge
    { y: 0.102, rx: 0.122, rz: 0.12, oz: -0.01, bulgeBack: 0.014 },
    { y: 0.145, rx: 0.095, rz: 0.096, oz: -0.012, bulgeBack: 0.014 },
    { y: 0.17, rx: 0.045, rz: 0.046, oz: -0.012 },
  ];

  return sculptLoft(rings, {
    radialSegments,
    curveSubdivs: 2,
    capTop: true,
    capBottom: true,
    uvMode: 'frontal',
  });
}

/** Delicate curved ear shell (no cube ears). */
export function sculptEarGeometry(scale = 1): THREE.BufferGeometry {
  const rings: SculptRing[] = [
    { y: -0.026 * scale, rx: 0.009 * scale, rz: 0.016 * scale },
    { y: -0.005 * scale, rx: 0.013 * scale, rz: 0.023 * scale, bulgeBack: 0.005 * scale },
    { y: 0.018 * scale, rx: 0.012 * scale, rz: 0.021 * scale, bulgeBack: 0.004 * scale },
    { y: 0.03 * scale, rx: 0.007 * scale, rz: 0.012 * scale },
  ];
  return sculptLoft(rings, { radialSegments: 10, curveSubdivs: 1, capTop: true, capBottom: true });
}

/**
 * Articulated sculpted hand (palm + opposable curved thumb + 4 tapered fingers).
 * Returns a THREE.Group oriented along -Y so wrist attaches cleanly at local (0,0,0).
 */
export function sculptHandGroup(
  side: -1 | 1,
  mat: THREE.Material,
  options: {
    slender?: boolean;
    curl?: number; // 0 = open graceful palm, 1 = gripping weapon
    registerGeo?: (g: THREE.BufferGeometry) => THREE.BufferGeometry;
  } = {},
): THREE.Group {
  const { slender = true, curl = 0.18, registerGeo = (g) => g } = options;
  const g = new THREE.Group();
  const s = slender ? 0.92 : 1.18;

  // Sculpted tapered palm
  const palmGeo = registerGeo(
    sculptLoft(
      [
        { y: 0.0, rx: 0.022 * s, rz: 0.015 * s },
        { y: -0.024 * s, rx: 0.031 * s, rz: 0.016 * s },
        { y: -0.056 * s, rx: 0.034 * s, rz: 0.014 * s },
        { y: -0.072 * s, rx: 0.028 * s, rz: 0.011 * s },
      ],
      { radialSegments: 12, curveSubdivs: 1 },
    ),
  );
  const palm = new THREE.Mesh(palmGeo, mat);
  palm.castShadow = true;
  g.add(palm);

  // Opposable curved thumb (on inner side toward body center)
  const thumbDir = -side;
  const thumbGeo = registerGeo(
    sculptAlongSpline(
      [
        [thumbDir * 0.022 * s, -0.026 * s, 0.008 * s],
        [thumbDir * 0.042 * s, -0.046 * s, 0.016 * s + curl * 0.014 * s],
        [thumbDir * 0.046 * s, -0.068 * s, 0.024 * s + curl * 0.024 * s],
      ],
      [0.0105 * s, 0.009 * s, 0.0065 * s],
      { radialSegments: 8, lengthSegments: 6 },
    ),
  );
  const thumb = new THREE.Mesh(thumbGeo, mat);
  g.add(thumb);

  // 4 tapered sculpted fingers
  const fingerDefs = [
    { x: thumbDir * 0.021, len: 0.054, r: 0.0074 }, // Index
    { x: thumbDir * 0.007, len: 0.061, r: 0.0078 }, // Middle
    { x: -thumbDir * 0.008, len: 0.056, r: 0.0074 }, // Ring
    { x: -thumbDir * 0.022, len: 0.044, r: 0.0062 }, // Pinky
  ];
  for (let i = 0; i < fingerDefs.length; i++) {
    const f = fingerDefs[i]!;
    const fx = f.x * s;
    const fl = f.len * s;
    const cAmt = curl + (i === 0 ? -0.06 : i * 0.05);
    const fCurl = Math.max(0, cAmt);
    const fGeo = registerGeo(
      sculptAlongSpline(
        [
          [fx, -0.066 * s, 0.0],
          [fx * 1.03, -0.066 * s - fl * 0.54, fl * 0.34 * fCurl],
          [fx * 0.98, -0.066 * s - fl * (1 - fCurl * 0.36), fl * 0.72 * fCurl],
        ],
        [f.r * s, f.r * 0.88 * s, f.r * 0.58 * s],
        { radialSegments: 7, lengthSegments: 5 },
      ),
    );
    const finger = new THREE.Mesh(fGeo, mat);
    g.add(finger);
  }

  return g;
}

/** Utility: counts exact triangles across a BufferGeometry or Object3D hierarchy. */
export function countTriangles(target: THREE.BufferGeometry | THREE.Object3D): number {
  if (target instanceof THREE.BufferGeometry) {
    if (target.index) return Math.floor(target.index.count / 3);
    const pos = target.getAttribute('position');
    return pos ? Math.floor(pos.count / 3) : 0;
  }
  let total = 0;
  target.traverse((obj) => {
    if (obj instanceof THREE.Mesh && !obj.name.endsWith('_ink_outline')) {
      total += countTriangles(obj.geometry);
    }
  });
  return total;
}
