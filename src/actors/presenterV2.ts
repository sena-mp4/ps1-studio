import * as THREE from 'three';
import {
  attachInkOutline,
  createPs1CelMaterial,
  updateCelEnvironment,
} from '../engine/ps1Materials.ts';
import type { PoseName } from '../engine/timeline.ts';
import {
  computeWalkCycle,
  easeOvershoot,
  stepTimeFps,
  type PresenterAct,
  type PresenterExpression,
} from './acting.ts';
import { buildLoftedGeometry, remapHeadFaceUvs, type LoftRing } from './loftGeometry.ts';
import type { Ps1ActorRig } from './actorRig.ts';

interface PoseAngles {
  torsoX: number;
  torsoY: number;
  torsoZ: number;
  hipZ: number;
  headX: number;
  headZ: number;
  lShoulderX: number;
  lShoulderZ: number;
  lElbowX: number;
  rShoulderX: number;
  rShoulderZ: number;
  rElbowX: number;
}

/** Expressive feminine silhouettes (graceful outward open-palm paddle-hand gestures, natural hip sway). */
const POSES: Record<PoseName, PoseAngles> = {
  idle: {
    torsoX: 0.02,
    torsoY: -0.05,
    torsoZ: -0.03,
    hipZ: 0.055,
    headX: 0.015,
    headZ: 0.035,
    lShoulderX: 0.04,
    lShoulderZ: -0.26,
    lElbowX: -0.22,
    rShoulderX: -0.04,
    rShoulderZ: 0.28,
    rElbowX: -0.32,
  },
  explain: {
    torsoX: 0.03,
    torsoY: 0.04,
    torsoZ: -0.02,
    hipZ: 0.045,
    headX: -0.015,
    headZ: 0.035,
    lShoulderX: -0.28,
    lShoulderZ: -0.36,
    lElbowX: -0.64,
    rShoulderX: -0.44,
    rShoulderZ: 0.42,
    rElbowX: -0.78,
  },
  point: {
    torsoX: 0.04,
    torsoY: 0.16,
    torsoZ: -0.03,
    hipZ: 0.04,
    headX: -0.02,
    headZ: -0.035,
    lShoulderX: 0.04,
    lShoulderZ: -0.30,
    lElbowX: -0.28,
    rShoulderX: -1.08,
    rShoulderZ: 0.44,
    rElbowX: -0.18,
  },
  thinking: {
    torsoX: 0.06,
    torsoY: -0.06,
    torsoZ: 0.03,
    hipZ: -0.04,
    headX: 0.05,
    headZ: 0.08,
    lShoulderX: -0.14,
    lShoulderZ: -0.34,
    lElbowX: -0.72,
    rShoulderX: -0.82,
    rShoulderZ: 0.18,
    rElbowX: -1.28,
  },
  surprised: {
    torsoX: -0.06,
    torsoY: 0.0,
    torsoZ: 0.0,
    hipZ: 0.0,
    headX: -0.06,
    headZ: -0.02,
    lShoulderX: -0.48,
    lShoulderZ: -0.52,
    lElbowX: -0.82,
    rShoulderX: -0.48,
    rShoulderZ: 0.52,
    rElbowX: -0.82,
  },
  excited: {
    torsoX: 0.03,
    torsoY: 0.06,
    torsoZ: -0.03,
    hipZ: 0.05,
    headX: -0.04,
    headZ: 0.05,
    lShoulderX: -0.78,
    lShoulderZ: -0.56,
    lElbowX: -0.58,
    rShoulderX: -0.86,
    rShoulderZ: 0.56,
    rElbowX: -0.54,
  },
};

const EXPRESSION_LIST: PresenterExpression[] = [
  'calm',
  'suspicious',
  'frown',
  'wide-shock',
  'side-glance',
  'intense',
];

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Generates an asymmetric lofted feminine leg with diamond calf flare
 * (outer X bulges sharply just below knee, then tapers sharply to slender ankle).
 */
function buildDiamondLegGeometry(side: -1 | 1): THREE.BufferGeometry {
  const rings: Array<{ y: number; rx: number; rz: number; ox: number; oz: number; flareOut: number }> = [
    { y: -0.63, rx: 0.028, rz: 0.031, ox: 0.0, oz: 0.0, flareOut: 0.0 },       // Slender ankle
    { y: -0.52, rx: 0.038, rz: 0.042, ox: side * 0.008, oz: -0.006, flareOut: 0.01 },
    { y: -0.40, rx: 0.056, rz: 0.058, ox: side * 0.022, oz: -0.012, flareOut: 0.028 }, // Diamond calf peak!
    { y: -0.32, rx: 0.046, rz: 0.049, ox: side * 0.002, oz: 0.006, flareOut: 0.004 },  // Knee pinch
    { y: -0.18, rx: 0.058, rz: 0.062, ox: -side * 0.006, oz: 0.0, flareOut: 0.0 },     // Feminine thigh
    { y: -0.02, rx: 0.066, rz: 0.070, ox: -side * 0.008, oz: 0.0, flareOut: 0.0 },     // Upper thigh inside dress
  ];

  const segments = 8;
  const cols = segments + 1;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const minY = rings[0]!.y;
  const height = rings[rings.length - 1]!.y - minY;

  for (let r = 0; r < rings.length; r++) {
    const ring = rings[r]!;
    const v = (ring.y - minY) / height;
    for (let s = 0; s <= segments; s++) {
      const u = s / segments;
      const angle = (u - 0.5) * Math.PI * 2;
      const sinA = Math.sin(angle);
      const cosA = Math.cos(angle);
      // Push outer calf vertices outward sharply for the iconic Y2K diamond leg flare
      const isOuter = sinA * side > 0.25;
      const x = ring.ox + sinA * ring.rx + (isOuter ? side * ring.flareOut * Math.abs(sinA) : 0);
      const z = ring.oz + cosA * ring.rz;
      positions.push(x, ring.y, z);
      uvs.push(u, v);
    }
  }

  for (let r = 0; r < rings.length - 1; r++) {
    for (let s = 0; s < segments; s++) {
      const a = r * cols + s;
      const b = a + 1;
      const c = (r + 1) * cols + s;
      const d = c + 1;
      indices.push(a, b, d, a, d, c);
    }
  }

  const centerBot = positions.length / 3;
  positions.push(rings[0]!.ox, rings[0]!.y, rings[0]!.oz);
  uvs.push(0.5, 0);
  for (let s = 0; s < segments; s++) indices.push(centerBot, s + 1, s);

  const last = rings[rings.length - 1]!;
  const baseRow = (rings.length - 1) * cols;
  const centerTop = positions.length / 3;
  positions.push(last.ox, last.y, last.oz);
  uvs.push(0.5, 1);
  for (let s = 0; s < segments; s++) indices.push(centerTop, baseRow + s, baseRow + s + 1);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** 8-sided tapered feminine head with delicate pointed chin & soft angled cheekbones. */
function buildGothicFemaleHeadGeometry(): THREE.BufferGeometry {
  const rings: LoftRing[] = [
    { y: -0.132, rx: 0.028, rz: 0.032, oz: 0.034, frontScale: 1.18, backScale: 0.65 }, // Delicate pointed chin
    { y: -0.098, rx: 0.068, rz: 0.070, oz: 0.020, frontScale: 1.12, backScale: 0.85, frontTaperX: 0.28 },
    { y: -0.048, rx: 0.104, rz: 0.102, oz: 0.008, frontScale: 1.08, backScale: 0.94, frontTaperX: 0.14 }, // Soft cheekbones
    { y: 0.008, rx: 0.118, rz: 0.116, oz: 0.002, frontScale: 1.06, backScale: 1.02, frontTaperX: 0.04 },
    { y: 0.064, rx: 0.120, rz: 0.122, oz: -0.004, frontScale: 1.04, backScale: 1.08 }, // Rounded cranium
    { y: 0.112, rx: 0.106, rz: 0.114, oz: -0.008, frontScale: 0.98, backScale: 1.08 },
    { y: 0.148, rx: 0.066, rz: 0.076, oz: -0.010, frontScale: 0.92, backScale: 1.0 },
    { y: 0.162, rx: 0.020, rz: 0.024, oz: -0.012 },
  ];
  const geo = buildLoftedGeometry(rings, 8, true, true);
  // Subtle nose bridge peak centered along +Z seam
  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    if (z > 0.08 && Math.abs(x) < 0.024 && y > -0.045 && y < 0.025) {
      pos.setZ(i, z + 0.016);
    }
  }
  geo.computeVertexNormals();
  return remapHeadFaceUvs(geo);
}

/** Flat low-poly iconic paddle/mitten hand (4-finger blade + separate jutting thumb). */
function buildPaddleHand(
  side: -1 | 1,
  mat: THREE.Material,
  track: <T extends { dispose: () => void }>(item: T) => T,
  trackOutline: (m: THREE.Mesh, t?: number) => void,
): THREE.Group {
  const handGroup = new THREE.Group();
  const bladeGeo = track(new THREE.BoxGeometry(0.056, 0.088, 0.016));
  // Taper fingertips subtly
  const bp = bladeGeo.getAttribute('position');
  for (let i = 0; i < bp.count; i++) {
    if (bp.getY(i) < 0) {
      bp.setX(i, bp.getX(i) * 0.78);
    }
  }
  bladeGeo.computeVertexNormals();
  const blade = new THREE.Mesh(bladeGeo, mat);
  blade.position.y = -0.046;
  blade.castShadow = true;
  trackOutline(blade, 0.008);
  handGroup.add(blade);

  const thumbGeo = track(new THREE.BoxGeometry(0.018, 0.044, 0.014));
  const thumb = new THREE.Mesh(thumbGeo, mat);
  thumb.position.set(-side * 0.036, -0.026, 0.006);
  thumb.rotation.z = side * 0.58;
  thumb.castShadow = true;
  trackOutline(thumb, 0.007);
  handGroup.add(thumb);

  return handGroup;
}

export interface PresenterV2Rig extends Ps1ActorRig {
  setExpression(expression: PresenterExpression): void;
  setAct(act: PresenterAct, timeSec: number, progress?: number): void;
  setEnvironment(env: {
    fogColor?: THREE.ColorRepresentation;
    fogDensity?: number;
    warmLightPos?: [number, number, number];
    warmLightColor?: THREE.ColorRepresentation;
    warmLightIntensity?: number;
    bounceSkyColor?: THREE.ColorRepresentation;
    bounceGroundColor?: THREE.ColorRepresentation;
  }): void;
  readonly expressions: readonly PresenterExpression[];
  readonly metrics: { totalHeight: number; headRatio: number; headsTall: number };
}

/**
 * 1:1 Reverse-Engineered Gothic Y2K/PS1 FEMALE Presenter:
 * - Explicitly female stylized proportions (~5.3 heads tall, 1.65 units; head+hair ~19.4% of height)
 * - Sculpted 8-sided tapered-chin head + bob hair shell with straight bangs (left vertical notch!)
 *   and twin stacked sharp triangular lateral wing spikes on BOTH sides
 * - High halter-neck collar strap, bare narrow shoulders, sculpted 2-ring bust, narrow hourglass waist,
 *   bold angular hip flare & octagonal black mini-dress (#100f14 + #2a2830 bevel highlight)
 * - Flat low-poly paddle hands + asymmetric diamond-flare calves + heeled Mary-Jane block boots
 * - Clean cool-grey 2-band PS1 cel-shading (#b2afb5 lit / #85828a shadow), bold BackSide ink outlines (#08070a)
 * - 64x64 NearestFilter expressive face: almond cat eyes, stepped 3px lower outer lashes, freckles,
 *   blink/half-lidded/wide-shock eyelids, 6 live expressions, 4 crisp lip-sync mouths!
 */
export function createPresenterV2(): PresenterV2Rig {
  const group = new THREE.Group();
  group.name = 'presenter_v2_female';

  const disposables: Array<{ dispose: () => void }> = [];
  const celMaterials: THREE.ShaderMaterial[] = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };
  const trackCel = (m: THREE.ShaderMaterial): THREE.ShaderMaterial => {
    celMaterials.push(m);
    return track(m);
  };
  const outlineMesh = (mesh: THREE.Mesh, thickness = 0.012): void => {
    const o = attachInkOutline(mesh, thickness, [135, 240], 0x08070a);
    track(o.material);
  };

  // Crisp cool-grey pale cel skin (#b2afb5 lit / #85828a shadow — NEVER muddy brown!)
  const skinMat = trackCel(
    createPs1CelMaterial({
      color: 0xb8b5bc,
      shadowColor: 0x85828a,
      edgeWear: 0.14,
      edgeWearColor: 0xd8d5dc,
      cavityAo: 0.14,
      sssColor: 0xcfc4c8,
      sssStrength: 0.1,
      bounceSkyColor: 0xb8c0cc,
      bounceGroundColor: 0x26242c,
      bounceIntensity: 0.12,
    }),
  );

  // Octagonal black mini-dress (#100f14 with subtle dark-grey bevel highlights #2a2830)
  const dressMat = trackCel(
    createPs1CelMaterial({
      color: 0x222029,
      shadowColor: 0x0c0b10,
      edgeWear: 0.24,
      edgeWearColor: 0x43404e,
      cavityAo: 0.22,
      celThreshold: 0.18,
    }),
  );

  // Jet-black bob hair shell with wing spikes
  const hairMat = trackCel(
    createPs1CelMaterial({
      color: 0x16141c,
      shadowColor: 0x070609,
      edgeWear: 0.22,
      edgeWearColor: 0x3b3847,
      cavityAo: 0.16,
    }),
  );

  const bootMat = trackCel(
    createPs1CelMaterial({
      color: 0x18161d,
      shadowColor: 0x09080c,
      edgeWear: 0.26,
      edgeWearColor: 0x3e3b46,
    }),
  );

  // Ultra-clean 64x64 NearestFilter feminine gothic face canvas
  const faceCanvas = document.createElement('canvas');
  faceCanvas.width = 64;
  faceCanvas.height = 64;
  const fctx = faceCanvas.getContext('2d');
  if (!fctx) throw new Error('Failed to acquire 2D canvas for presenterV2 face');
  fctx.imageSmoothingEnabled = false;

  const faceTex = track(new THREE.CanvasTexture(faceCanvas));
  faceTex.magFilter = THREE.NearestFilter;
  faceTex.minFilter = THREE.NearestFilter;
  faceTex.generateMipmaps = false;
  faceTex.wrapS = THREE.ClampToEdgeWrapping;
  faceTex.wrapT = THREE.ClampToEdgeWrapping;
  faceTex.colorSpace = THREE.SRGBColorSpace;

  const faceMat = trackCel(
    createPs1CelMaterial({
      map: faceTex,
      color: 0xffffff,
      shadowColor: 0xbebbc3,
      edgeWear: 0.08,
      edgeWearColor: 0xe6e3eb,
      cavityAo: 0.08,
      sssColor: 0xd0c8cc,
      sssStrength: 0.08,
      celThreshold: 0.15,
    }),
  );

  let lastFaceKey = '';
  const drawFace = (
    mouthFrame: number,
    blinkMode: 0 | 1 | 2, // 0=open, 1=half-lid, 2=closed
    expr: PresenterExpression,
  ): void => {
    const key = `${mouthFrame}|${blinkMode}|${expr}`;
    if (key === lastFaceKey) return;
    lastFaceKey = key;

    // Clean cool-grey pale gothic skin base (#b2afb5)
    fctx.fillStyle = '#b2afb5';
    fctx.fillRect(0, 0, 64, 64);

    // Subtle temple & jawline cool-shadow shading (#85828a)
    fctx.fillStyle = '#9e9ba3';
    fctx.fillRect(0, 0, 64, 6);
    fctx.fillRect(0, 0, 4, 64);
    fctx.fillRect(60, 0, 4, 64);
    fctx.fillRect(10, 56, 44, 8);

    // Soft cool rose-mauve cheek blush
    fctx.fillStyle = '#a2929c';
    fctx.fillRect(10, 34, 9, 4);
    fctx.fillRect(45, 34, 9, 4);

    // Subtle feminine brows shifted per expression
    fctx.fillStyle = '#151218';
    if (expr === 'wide-shock') {
      fctx.fillRect(12, 16, 12, 2);
      fctx.fillRect(40, 16, 12, 2);
    } else if (expr === 'suspicious') {
      fctx.fillRect(12, 20, 12, 2);
      fctx.fillRect(40, 17, 11, 2);
    } else if (expr === 'frown' || expr === 'intense') {
      fctx.fillRect(12, 19, 6, 2);
      fctx.fillRect(18, 21, 7, 2);
      fctx.fillRect(46, 19, 6, 2);
      fctx.fillRect(39, 21, 7, 2);
    } else {
      fctx.fillRect(12, 19, 10, 2);
      fctx.fillRect(22, 20, 3, 1);
      fctx.fillRect(42, 19, 10, 2);
      fctx.fillRect(39, 20, 3, 1);
    }

    // Wide almond / cat-like black-rimmed eyes + stepped 3-pixel lower outer lashes
    const eyeShiftX = expr === 'side-glance' ? 2 : 0;
    const isClosed = blinkMode === 2;
    const isHalf = blinkMode === 1 || expr === 'suspicious' || expr === 'intense';

    if (isClosed) {
      fctx.fillStyle = '#0e0c12';
      fctx.fillRect(12, 28, 13, 2);
      fctx.fillRect(39, 28, 13, 2);
      // Tiny outer winged lash tips
      fctx.fillRect(10, 27, 2, 2);
      fctx.fillRect(52, 27, 2, 2);
    } else {
      const topY = isHalf ? 25 : expr === 'wide-shock' ? 21 : 23;
      const eyeH = isHalf ? 6 : expr === 'wide-shock' ? 11 : 8;

      // Crisp pale sclera
      fctx.fillStyle = '#e7e5ea';
      fctx.fillRect(13, topY + 1, 11, eyeH - 1);
      fctx.fillRect(40, topY + 1, 11, eyeH - 1);

      // Bold black upper cat-eye liner + upturned outer corner wing
      fctx.fillStyle = '#0a080d';
      fctx.fillRect(12, topY, 13, 2);
      fctx.fillRect(10, topY - 1, 3, 2);
      fctx.fillRect(39, topY, 13, 2);
      fctx.fillRect(51, topY - 1, 3, 2);

      // Dark slate-violet iris + black pupil
      const pupilH = Math.max(4, eyeH - 2);
      fctx.fillStyle = '#2d2938';
      fctx.fillRect(16 + eyeShiftX, topY + 1, 6, pupilH);
      fctx.fillRect(42 + eyeShiftX, topY + 1, 6, pupilH);
      fctx.fillStyle = '#0a080c';
      fctx.fillRect(18 + eyeShiftX, topY + 2, 3, Math.max(2, pupilH - 2));
      fctx.fillRect(44 + eyeShiftX, topY + 2, 3, Math.max(2, pupilH - 2));

      // Crisp twin white catchlights
      fctx.fillStyle = '#ffffff';
      fctx.fillRect(16 + eyeShiftX, topY + 2, 2, 2);
      fctx.fillRect(42 + eyeShiftX, topY + 2, 2, 2);

      // Signature stepped 3-pixel lower outer lashes!
      const botY = topY + eyeH;
      fctx.fillStyle = '#0d0b10';
      fctx.fillRect(12, botY, 3, 1);
      fctx.fillRect(11, botY + 1, 1, 1);
      fctx.fillRect(15, botY, 2, 1);

      fctx.fillRect(49, botY, 3, 1);
      fctx.fillRect(52, botY + 1, 1, 1);
      fctx.fillRect(47, botY, 2, 1);
    }

    // Tiny pixel nose-tip shadow
    fctx.fillStyle = '#85828a';
    fctx.fillRect(31, 37, 2, 2);
    fctx.fillStyle = '#716e76';
    fctx.fillRect(30, 39, 1, 1);
    fctx.fillRect(33, 39, 1, 1);

    // Delicate scattered pixel freckles across nose bridge & cheeks
    fctx.fillStyle = '#7e7a84';
    const freckles: Array<[number, number]> = [
      [15, 36], [19, 37], [22, 35], [27, 34], [36, 34],
      [41, 35], [44, 37], [48, 36], [17, 39], [46, 39],
    ];
    for (const [fx, fy] of freckles) fctx.fillRect(fx, fy, 1, 1);

    // 4 crisp lip-sync mouths tailored to expression
    if (mouthFrame === 0) {
      fctx.fillStyle = '#4e3b44';
      if (expr === 'frown' || expr === 'intense') {
        fctx.fillRect(26, 47, 12, 1);
        fctx.fillRect(25, 48, 2, 1);
        fctx.fillRect(37, 48, 2, 1);
      } else if (expr === 'wide-shock') {
        fctx.fillRect(29, 46, 6, 4);
        fctx.fillStyle = '#1b1116';
        fctx.fillRect(30, 47, 4, 2);
      } else {
        fctx.fillRect(26, 46, 12, 2);
        fctx.fillStyle = '#20141a';
        fctx.fillRect(27, 47, 10, 1);
      }
    } else if (mouthFrame === 1) {
      fctx.fillStyle = '#24141c';
      fctx.fillRect(27, 45, 10, 4);
      fctx.fillStyle = '#5c414d';
      fctx.fillRect(26, 44, 12, 1);
    } else if (mouthFrame === 2) {
      fctx.fillStyle = '#24141c';
      fctx.fillRect(25, 44, 14, 6);
      fctx.fillStyle = '#d8d5dc';
      fctx.fillRect(27, 45, 10, 1);
      fctx.fillStyle = '#62424f';
      fctx.fillRect(25, 43, 14, 1);
    } else {
      fctx.fillStyle = '#24141c';
      fctx.fillRect(24, 43, 16, 8);
      fctx.fillStyle = '#d8d5dc';
      fctx.fillRect(27, 44, 10, 2);
      fctx.fillStyle = '#754452';
      fctx.fillRect(27, 49, 10, 2);
    }

    faceTex.needsUpdate = true;
  };
  drawFace(0, 0, 'calm');

  // =========================================================================
  // 1:1 FEMALE SKELETON & LOFTED ANATOMY (exact height 1.65m, ~5.3 heads tall)
  // =========================================================================
  const bodyPivot = new THREE.Group();
  group.add(bodyPivot);

  const makeLeg = (side: -1 | 1): THREE.Group => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.088, 0.74, 0);

    // Sculpted bare pale thigh -> angular knee -> sharp outward diamond calf flare -> slender ankle
    const legGeo = track(buildDiamondLegGeometry(side));
    const leg = new THREE.Mesh(legGeo, skinMat);
    leg.castShadow = true;
    leg.receiveShadow = true;
    outlineMesh(leg, 0.011);
    hip.add(leg);

    // Chunky dark heeled Mary-Jane feminine block boot (flat at local y = -0.74 -> world y = 0!)
    // 1) Black octagonal front toe cap
    const toeCapGeo = track(
      buildLoftedGeometry(
        [
          { y: -0.74, rx: 0.044, rz: 0.064, oz: 0.056, frontScale: 1.06 },
          { y: -0.70, rx: 0.041, rz: 0.058, oz: 0.052, frontTaperX: 0.14 },
          { y: -0.665, rx: 0.036, rz: 0.042, oz: 0.044 },
        ],
        8,
      ),
    );
    const toeCap = new THREE.Mesh(toeCapGeo, bootMat);
    toeCap.castShadow = true;
    outlineMesh(toeCap, 0.008);
    hip.add(toeCap);

    // 2) Pale cool-grey top-of-foot skin peeking out between toe cap & ankle strap
    const instepGeo = track(new THREE.BoxGeometry(0.052, 0.034, 0.052));
    const instep = new THREE.Mesh(instepGeo, skinMat);
    instep.position.set(0, -0.678, 0.006);
    hip.add(instep);

    // 3) Dark Mary-Jane ankle strap band
    const strapGeo = track(
      buildLoftedGeometry(
        [
          { y: -0.655, rx: 0.039, rz: 0.042, oz: 0.0 },
          { y: -0.625, rx: 0.039, rz: 0.042, oz: 0.0 },
        ],
        8,
      ),
    );
    const strap = new THREE.Mesh(strapGeo, bootMat);
    outlineMesh(strap, 0.007);
    hip.add(strap);

    // 4) Distinct separated rear chunky block heel grounding cleanly at y = -0.74
    const heelGeo = track(new THREE.BoxGeometry(0.054, 0.095, 0.056));
    const heel = new THREE.Mesh(heelGeo, bootMat);
    heel.position.set(0, -0.692, -0.024);
    heel.castShadow = true;
    outlineMesh(heel, 0.008);
    hip.add(heel);

    // Thin black sole connecting toe cap forward edge
    const soleGeo = track(new THREE.BoxGeometry(0.072, 0.018, 0.072));
    const sole = new THREE.Mesh(soleGeo, bootMat);
    sole.position.set(0, -0.731, 0.05);
    hip.add(sole);

    return hip;
  };
  const leftLeg = makeLeg(-1);
  const rightLeg = makeLeg(1);
  bodyPivot.add(leftLeg, rightLeg);

  // Continuous Lofted Feminine Mini-Dress Skirt & Angular Hip Flare (8-sided octagonal cut!)
  const skirtGeo = track(
    buildLoftedGeometry(
      [
        { y: 0.65, rx: 0.168, rz: 0.118, backScale: 1.18 }, // Mid-thigh octagonal mini-dress hem
        { y: 0.77, rx: 0.172, rz: 0.116, backScale: 1.24, frontScale: 0.96 }, // Bold angular feminine hip flare
        { y: 0.88, rx: 0.136, rz: 0.094, backScale: 1.12 },
        { y: 0.96, rx: 0.096, rz: 0.072 }, // Narrow pinched hourglass waist ring 1
      ],
      8,
    ),
  );
  const skirt = new THREE.Mesh(skirtGeo, dressMat);
  skirt.castShadow = true;
  skirt.receiveShadow = true;
  outlineMesh(skirt, 0.012);
  bodyPivot.add(skirt);

  // Articulated Upper Body: narrow waist -> sculpted 2-ring bust -> bare sloped feminine shoulders
  const torsoPivot = new THREE.Group();
  torsoPivot.position.set(0, 0.95, 0);
  bodyPivot.add(torsoPivot);

  // Lower bodice (hourglass waist -> under-bust -> sculpted 2-ring bust!)
  const bodiceGeo = track(
    buildLoftedGeometry(
      [
        { y: -0.01, rx: 0.096, rz: 0.072 }, // Tight hourglass waist ring 2
        { y: 0.06, rx: 0.104, rz: 0.078, frontScale: 1.05 }, // Ribcage taper
        { y: 0.125, rx: 0.128, rz: 0.094, frontScale: 1.22, backScale: 0.94 }, // Bust lower ring (crisp underside)
        { y: 0.195, rx: 0.138, rz: 0.106, frontScale: 1.42, backScale: 0.96 }, // Bust apex ring
        { y: 0.245, rx: 0.120, rz: 0.084, frontScale: 1.10, backScale: 0.95 }, // Upper bodice bevel edge
      ],
      10,
    ),
  );
  const bodice = new THREE.Mesh(bodiceGeo, dressMat);
  bodice.castShadow = true;
  bodice.receiveShadow = true;
  outlineMesh(bodice, 0.012);
  torsoPivot.add(bodice);

  // Bare pale chest/collarbone & narrow sloped feminine shoulders above mini-dress
  const upperChestGeo = track(
    buildLoftedGeometry(
      [
        { y: 0.23, rx: 0.116, rz: 0.078 },
        { y: 0.285, rx: 0.134, rz: 0.072, frontScale: 0.96 }, // Bare narrow sloped feminine shoulders
        { y: 0.325, rx: 0.056, rz: 0.048 }, // Clavicle-neck join
      ],
      8,
    ),
  );
  const upperChest = new THREE.Mesh(upperChestGeo, skinMat);
  upperChest.castShadow = true;
  outlineMesh(upperChest, 0.010);
  torsoPivot.add(upperChest);

  // High halter-neck collar strap connecting black dress bodice smoothly up to slender neck
  const collarStrapGeo = track(
    buildLoftedGeometry(
      [
        { y: 0.345, rx: 0.042, rz: 0.041 },
        { y: 0.382, rx: 0.043, rz: 0.042 },
      ],
      8,
    ),
  );
  const collarStrap = new THREE.Mesh(collarStrapGeo, dressMat);
  outlineMesh(collarStrap, 0.009);
  torsoPivot.add(collarStrap);

  const halterFront = new THREE.Mesh(track(new THREE.BoxGeometry(0.036, 0.14, 0.022)), dressMat);
  halterFront.position.set(0, 0.29, 0.068);
  halterFront.rotation.x = -0.32;
  torsoPivot.add(halterFront);

  // Subtle sternum bevel seam highlight
  const sternumTrim = new THREE.Mesh(track(new THREE.BoxGeometry(0.012, 0.12, 0.012)), hairMat);
  sternumTrim.position.set(0, 0.17, 0.144);
  torsoPivot.add(sternumTrim);

  // Bare slender tapered feminine arms + angular elbows + flared forearms + flat paddle hands!
  const makeArm = (side: -1 | 1): { shoulder: THREE.Group; elbow: THREE.Group } => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.132, 0.278, 0);
    torsoPivot.add(shoulder);

    const upperGeo = track(
      buildLoftedGeometry(
        [
          { y: -0.21, rx: 0.024, rz: 0.026 },
          { y: -0.10, rx: 0.028, rz: 0.030 },
          { y: -0.01, rx: 0.034, rz: 0.036 },
          { y: 0.025, rx: 0.024, rz: 0.026, ox: -side * 0.008 },
        ],
        8,
      ),
    );
    const upper = new THREE.Mesh(upperGeo, skinMat);
    upper.castShadow = true;
    outlineMesh(upper, 0.009);
    shoulder.add(upper);

    const elbow = new THREE.Group();
    elbow.position.set(0, -0.20, 0);
    shoulder.add(elbow);

    // Slightly flared forearm classic PS1 silhouette
    const foreGeo = track(
      buildLoftedGeometry(
        [
          { y: -0.195, rx: 0.022, rz: 0.022 },
          { y: -0.10, rx: 0.031, rz: 0.032 },
          { y: 0.015, rx: 0.026, rz: 0.027 },
        ],
        8,
      ),
    );
    const fore = new THREE.Mesh(foreGeo, skinMat);
    fore.castShadow = true;
    outlineMesh(fore, 0.009);
    elbow.add(fore);

    const hand = buildPaddleHand(side, skinMat, track, outlineMesh);
    hand.position.y = -0.195;
    elbow.add(hand);

    return { shoulder, elbow };
  };
  const leftArm = makeArm(-1);
  const rightArm = makeArm(1);

  // Slender 6-sided feminine neck
  const neckGeo = track(
    buildLoftedGeometry(
      [
        { y: 0.315, rx: 0.037, rz: 0.036 },
        { y: 0.375, rx: 0.033, rz: 0.032 },
        { y: 0.435, rx: 0.036, rz: 0.035 },
      ],
      6,
    ),
  );
  const neck = new THREE.Mesh(neckGeo, skinMat);
  outlineMesh(neck, 0.009);
  torsoPivot.add(neck);

  // Sculpted 8-sided head (~19.4% of 1.65m total height!)
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.515, 0.012);
  torsoPivot.add(headPivot);

  const headGeo = track(buildGothicFemaleHeadGeometry());
  const headMesh = new THREE.Mesh(headGeo, faceMat);
  headMesh.castShadow = true;
  outlineMesh(headMesh, 0.013);
  headPivot.add(headMesh);

  // =========================================================================
  // SEPARATE JET-BLACK BOB HAIR SHELL:
  // - Rounded bob crown/back hugging nape
  // - Thick straight horizontal bangs with ONE narrow vertical notch left of center!
  // - Twin stacked sharp triangular wing spikes flaring outward on BOTH sides!
  // =========================================================================
  const hairShellGeo = track(
    buildLoftedGeometry(
      [
        { y: -0.075, rx: 0.132, rz: 0.105, oz: -0.042, frontScale: 0.35, backScale: 1.24 }, // Tapered bob nape
        { y: 0.015, rx: 0.140, rz: 0.132, oz: -0.025, frontScale: 0.72, backScale: 1.22 },
        { y: 0.095, rx: 0.136, rz: 0.138, oz: -0.014, frontScale: 1.0, backScale: 1.18 },
        { y: 0.148, rx: 0.102, rz: 0.112, oz: -0.012 },
        { y: 0.180, rx: 0.036, rz: 0.042, oz: -0.012 }, // Exact crown top ~1.65m!
      ],
      8,
    ),
  );
  const hairShell = new THREE.Mesh(hairShellGeo, hairMat);
  hairShell.castShadow = true;
  outlineMesh(hairShell, 0.013);
  headPivot.add(hairShell);

  // Thick straight horizontal bangs split by ONE narrow vertical notch slightly left of center!
  const bangsLeft = new THREE.Mesh(track(new THREE.BoxGeometry(0.084, 0.068, 0.034)), hairMat);
  bangsLeft.position.set(-0.068, 0.090, 0.098);
  bangsLeft.rotation.x = 0.06;
  outlineMesh(bangsLeft, 0.008);
  headPivot.add(bangsLeft);

  const bangsRight = new THREE.Mesh(track(new THREE.BoxGeometry(0.130, 0.068, 0.034)), hairMat);
  bangsRight.position.set(0.054, 0.090, 0.098);
  bangsRight.rotation.x = 0.06;
  outlineMesh(bangsRight, 0.008);
  headPivot.add(bangsRight);
  // Intentional narrow notch at x ≈ -0.020 reveals cool-grey pale forehead right above inner left brow!

  // Signature twin stacked sharp triangular wing spikes flaring outward on BOTH sides!
  const wingSpikeGeo = track(new THREE.ConeGeometry(0.042, 0.155, 4));
  const addWingSpike = (side: -1 | 1, y: number, z: number, outTilt: number, lenScale: number): void => {
    const spike = new THREE.Mesh(wingSpikeGeo, hairMat);
    spike.position.set(side * (0.145 + lenScale * 0.022), y, z);
    spike.rotation.set(0.12, side * 0.15, -side * outTilt);
    spike.scale.set(0.95, lenScale, 0.56);
    spike.castShadow = true;
    outlineMesh(spike, 0.009);
    headPivot.add(spike);
  };
  // Left side stacked wing spikes
  addWingSpike(-1, 0.026, 0.015, 1.32, 0.96);
  addWingSpike(-1, -0.052, 0.012, 1.54, 1.18);
  // Right side stacked wing spikes
  addWingSpike(1, 0.026, 0.015, 1.32, 0.96);
  addWingSpike(1, -0.052, 0.012, 1.54, 1.18);

  // Framing jaw side strands
  const sideStrandGeo = track(new THREE.BoxGeometry(0.044, 0.145, 0.052));
  for (const side of [-1, 1]) {
    const strand = new THREE.Mesh(sideStrandGeo, hairMat);
    strand.position.set(side * 0.118, -0.022, 0.046);
    strand.rotation.z = side * 0.12;
    outlineMesh(strand, 0.008);
    headPivot.add(strand);
  }

  let currentMouthFrame = 0;
  let currentExpr: PresenterExpression = 'calm';
  let currentTimeSec = 0;
  const worldLook = new THREE.Vector3();
  const invQuat = new THREE.Quaternion();

  const updateFace = (): void => {
    const blinkCycle = currentTimeSec % 3.4;
    const blinkMode: 0 | 1 | 2 =
      blinkCycle > 3.24 && blinkCycle < 3.33
        ? 2
        : blinkCycle > 3.19 && blinkCycle < 3.38
          ? 1
          : 0;
    drawFace(currentMouthFrame, blinkMode, currentExpr);
  };

  const resetLegs = (): void => {
    leftLeg.rotation.set(0, 0, 0);
    rightLeg.rotation.set(0, 0, 0);
  };

  const setPose = (pose: PoseName, blendProgress = 1, prevPose: PoseName = pose, timeSec = 0): void => {
    // Subtle 15fps stepped character motion against smooth 30fps camera!
    const tStep = stepTimeFps(timeSec, 15);
    currentTimeSec = timeSec;
    const from = POSES[prevPose] ?? POSES.idle;
    const to = POSES[pose] ?? POSES.idle;
    const b = easeOvershoot(Math.max(0, Math.min(1, blendProgress)), 1.15);

    resetLegs();
    bodyPivot.position.y = Math.sin(tStep * 2.15) * 0.008;
    bodyPivot.rotation.z = lerp(from.hipZ, to.hipZ, b) * 0.45 + Math.sin(tStep * 1.1) * 0.015;
    torsoPivot.rotation.set(
      lerp(from.torsoX, to.torsoX, b) + Math.sin(tStep * 1.35) * 0.012,
      lerp(from.torsoY, to.torsoY, b),
      lerp(from.torsoZ, to.torsoZ, b),
    );
    leftArm.shoulder.rotation.set(
      lerp(from.lShoulderX, to.lShoulderX, b),
      0,
      lerp(from.lShoulderZ, to.lShoulderZ, b) + Math.sin(tStep * 1.8) * 0.025,
    );
    leftArm.elbow.rotation.x = lerp(from.lElbowX, to.lElbowX, b);
    rightArm.shoulder.rotation.set(
      lerp(from.rShoulderX, to.rShoulderX, b),
      0,
      lerp(from.rShoulderZ, to.rShoulderZ, b) - Math.sin(tStep * 1.8 + 0.6) * 0.025,
    );
    rightArm.elbow.rotation.x = lerp(from.rElbowX, to.rElbowX, b);

    headPivot.rotation.x = lerp(from.headX, to.headX, b) + Math.sin(tStep * 1.15) * 0.014;
    headPivot.rotation.z = lerp(from.headZ, to.headZ, b);
    updateFace();
  };

  const setAct = (act: PresenterAct, timeSec: number, progress = 0): void => {
    const tStep = stepTimeFps(timeSec, 15);
    const p = Math.max(0, Math.min(1, progress));
    if (act === 'walkTo') {
      const wc = computeWalkCycle(tStep, 5.2, 0.34);
      leftLeg.rotation.x = wc.leftLegX;
      rightLeg.rotation.x = wc.rightLegX;
      leftArm.shoulder.rotation.x = wc.leftArmX;
      rightArm.shoulder.rotation.x = wc.rightArmX;
      bodyPivot.position.y = wc.hipBobY;
      bodyPivot.rotation.z = wc.hipSwayZ;
      torsoPivot.rotation.y += wc.torsoTwistY;
    } else if (act === 'leanIntoLens') {
      torsoPivot.rotation.x += 0.24 * Math.sin(p * Math.PI);
      headPivot.rotation.x -= 0.16 * Math.sin(p * Math.PI);
    } else if (act === 'raiseOpenPalm') {
      const e = easeOvershoot(Math.min(1, p * 1.4), 1.3);
      rightArm.shoulder.rotation.set(-0.88 * e, 0.12, 0.42);
      rightArm.elbow.rotation.x = -0.62;
      leftArm.shoulder.rotation.set(-0.18, 0, -0.34);
    } else if (act === 'pointAtProp') {
      rightArm.shoulder.rotation.set(-1.12, -0.14, 0.34);
      rightArm.elbow.rotation.x = -0.16;
      leftArm.shoulder.rotation.set(0.06, 0, -0.30);
      torsoPivot.rotation.y = 0.24;
    } else if (act === 'weightShift') {
      const sway = Math.sin(tStep * 1.8) * 0.06;
      bodyPivot.rotation.z = sway;
      torsoPivot.rotation.z = -sway * 0.7;
    } else if (act === 'turnOverShoulder') {
      torsoPivot.rotation.y = -0.58 * p;
      headPivot.rotation.y = 0.62 * p;
      headPivot.rotation.z = -0.06;
    }
  };

  const setExpression = (expression: PresenterExpression): void => {
    currentExpr = expression;
    updateFace();
  };

  const setMouthOpen = (amount: number): void => {
    const a = Math.max(0, Math.min(1, amount));
    currentMouthFrame = a > 0.7 ? 3 : a > 0.4 ? 2 : a > 0.14 ? 1 : 0;
    updateFace();
  };

  const lookAt = (target: THREE.Vector3): void => {
    worldLook.copy(target);
    group.getWorldQuaternion(invQuat);
    const localTarget = worldLook.sub(group.position).applyQuaternion(invQuat.invert());
    const yaw = Math.atan2(localTarget.x, Math.max(0.4, localTarget.z));
    headPivot.rotation.y = Math.max(-0.42, Math.min(0.42, yaw * 0.55));
  };

  const setEnvironment = (env: Parameters<typeof updateCelEnvironment>[1]): void => {
    updateCelEnvironment(celMaterials, env);
  };

  return {
    group,
    setPose,
    setMouthOpen,
    lookAt,
    setExpression,
    setAct,
    setEnvironment,
    expressions: EXPRESSION_LIST,
    metrics: {
      totalHeight: 1.65,
      headRatio: 0.32 / 1.65,
      headsTall: 1.65 / 0.311,
    },
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}
