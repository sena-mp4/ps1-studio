import * as THREE from 'three';
import { solveSpringDamper1D } from '../core/physics.ts';
import { createVerletClothMesh } from '../engine/physicsSim.ts';
import {
  attachInkOutline,
  createPs1CelMaterial,
  updateCelEnvironment,
} from '../engine/ps1Materials.ts';
import type { PoseName } from '../engine/timeline.ts';
import {
  computeWalkCycle,
  easeOvershoot,
  type PresenterAct,
  type PresenterExpression,
} from './acting.ts';
import {
  countTriangles,
  sculptAlongSpline,
  sculptEarGeometry,
  sculptFeminineHeadGeometry,
  sculptHandGroup,
  sculptLoft,
  type SculptRing,
} from './meshSculpt.ts';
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

const POSES: Record<PoseName, PoseAngles> = {
  idle: {
    torsoX: 0.02, torsoY: -0.05, torsoZ: -0.025, hipZ: 0.055,
    headX: 0.01, headZ: 0.035,
    lShoulderX: 0.04, lShoulderZ: -0.22, lElbowX: -0.24,
    rShoulderX: -0.04, rShoulderZ: 0.24, rElbowX: -0.32,
  },
  explain: {
    torsoX: 0.03, torsoY: 0.04, torsoZ: -0.02, hipZ: 0.048,
    headX: -0.015, headZ: 0.032,
    lShoulderX: -0.32, lShoulderZ: -0.34, lElbowX: -0.68,
    rShoulderX: -0.46, rShoulderZ: 0.4, rElbowX: -0.82,
  },
  point: {
    torsoX: 0.04, torsoY: 0.14, torsoZ: -0.025, hipZ: 0.042,
    headX: -0.018, headZ: -0.03,
    lShoulderX: 0.06, lShoulderZ: -0.26, lElbowX: -0.28,
    rShoulderX: -1.12, rShoulderZ: 0.42, rElbowX: -0.16,
  },
  thinking: {
    torsoX: 0.055, torsoY: -0.06, torsoZ: 0.028, hipZ: -0.04,
    headX: 0.045, headZ: 0.075,
    lShoulderX: -0.14, lShoulderZ: -0.32, lElbowX: -0.74,
    rShoulderX: -0.84, rShoulderZ: 0.18, rElbowX: -1.26,
  },
  surprised: {
    torsoX: -0.06, torsoY: 0.0, torsoZ: 0.0, hipZ: 0.0,
    headX: -0.055, headZ: -0.02,
    lShoulderX: -0.5, lShoulderZ: -0.5, lElbowX: -0.82,
    rShoulderX: -0.5, rShoulderZ: 0.5, rElbowX: -0.82,
  },
  excited: {
    torsoX: 0.03, torsoY: 0.06, torsoZ: -0.028, hipZ: 0.052,
    headX: -0.04, headZ: 0.045,
    lShoulderX: -0.76, lShoulderZ: -0.52, lElbowX: -0.6,
    rShoulderX: -0.84, rShoulderZ: 0.52, rElbowX: -0.56,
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
 * Crisp 256x256 painterly-pixel feminine gothic face canvas:
 * Luminous cool-grey skin (#bab7be), subtle blush/contour, delicate freckles across nose/cheeks,
 * large almond cat-eyes with eyeliner wings, crisp white sclera, obsidian iris + specular catchlight,
 * 3-stepped outer lower lashes, eyelid crease, expressive brows, 6 expressions & 4 lip-sync mouths.
 */
function paintFeminineFace256(
  ctx: CanvasRenderingContext2D,
  expr: PresenterExpression,
  mouthStage: 0 | 1 | 2 | 3,
  blink: boolean,
): void {
  const W = 256;
  const H = 256;
  ctx.clearRect(0, 0, W, H);

  // Luminous pale cool-grey base (NEVER muddy brown!)
  ctx.fillStyle = '#bab7be';
  ctx.fillRect(0, 0, W, H);

  // Soft painterly top-hair drop shadow across forehead
  const fhGrad = ctx.createLinearGradient(0, 0, 0, 82);
  fhGrad.addColorStop(0, '#8d8895');
  fhGrad.addColorStop(1, 'rgba(141, 136, 149, 0)');
  ctx.fillStyle = fhGrad;
  ctx.fillRect(0, 0, W, 82);

  // Soft cool-violet cheek & temple contour
  const cheekL = ctx.createRadialGradient(54, 158, 6, 54, 158, 42);
  cheekL.addColorStop(0, 'rgba(164, 130, 146, 0.34)');
  cheekL.addColorStop(1, 'rgba(164, 130, 146, 0)');
  ctx.fillStyle = cheekL;
  ctx.fillRect(10, 116, 88, 84);

  const cheekR = ctx.createRadialGradient(202, 158, 6, 202, 158, 42);
  cheekR.addColorStop(0, 'rgba(164, 130, 146, 0.34)');
  cheekR.addColorStop(1, 'rgba(164, 130, 146, 0)');
  ctx.fillStyle = cheekR;
  ctx.fillRect(158, 116, 88, 84);

  // Soft chin under-shadow
  const chinGrad = ctx.createRadialGradient(128, 232, 8, 128, 232, 56);
  chinGrad.addColorStop(0, 'rgba(116, 112, 124, 0.35)');
  chinGrad.addColorStop(1, 'rgba(116, 112, 124, 0)');
  ctx.fillStyle = chinGrad;
  ctx.fillRect(68, 190, 120, 66);

  // Delicate scattered freckles across nose bridge & cheeks
  ctx.fillStyle = 'rgba(122, 102, 108, 0.65)';
  const freckles: Array<[number, number, number]> = [
    [94, 148, 2], [102, 144, 2], [84, 154, 2], [110, 150, 1.5], [76, 148, 1.5],
    [162, 148, 2], [154, 144, 2], [172, 154, 2], [146, 150, 1.5], [180, 148, 1.5],
    [122, 146, 1.5], [134, 145, 1.5], [128, 150, 1.5],
  ];
  for (const [fx, fy, fr] of freckles) {
    ctx.fillRect(fx, fy, fr, fr);
  }

  // Subtle sculpted nose bridge highlight + soft tip shadow
  ctx.fillStyle = 'rgba(232, 230, 236, 0.45)';
  ctx.fillRect(125, 114, 6, 36);
  ctx.fillStyle = '#8b8594';
  ctx.beginPath();
  ctx.ellipse(128, 158, 9, 4, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#6c6674';
  ctx.fillRect(121, 158, 3, 2);
  ctx.fillRect(132, 158, 3, 2);

  // Expression-driven brow & iris offsets
  let browTiltL = 0;
  let browTiltR = 0;
  let browY = 86;
  let pupilX = 0;
  let eyeOpenScale = 1;
  if (expr === 'suspicious') {
    browTiltL = 6; browTiltR = -4; browY = 90; eyeOpenScale = 0.72;
  } else if (expr === 'frown') {
    browTiltL = 8; browTiltR = -8; browY = 91; eyeOpenScale = 0.85;
  } else if (expr === 'wide-shock') {
    browTiltL = -5; browTiltR = 5; browY = 76; eyeOpenScale = 1.18;
  } else if (expr === 'side-glance') {
    pupilX = 7; eyeOpenScale = 0.88;
  } else if (expr === 'intense') {
    browTiltL = 10; browTiltR = -10; browY = 93; eyeOpenScale = 0.78;
  }

  const drawEye = (cx: number, cy: number, side: -1 | 1): void => {
    const tilt = side < 0 ? browTiltL : browTiltR;

    // Delicate feminine eyebrow
    ctx.strokeStyle = '#18141c';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - 26, browY + (side < 0 ? -2 : tilt * 0.6));
    ctx.quadraticCurveTo(cx, browY - 8 + tilt * 0.25, cx + 26, browY + (side < 0 ? tilt * 0.6 : -2));
    ctx.stroke();

    if (blink) {
      // Closed graceful winged lash line
      ctx.strokeStyle = '#120e16';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(cx - 24, cy + 4);
      ctx.quadraticCurveTo(cx, cy + 12, cx + 24, cy + 4);
      ctx.stroke();
      return;
    }

    const eh = Math.round(20 * eyeOpenScale);
    // Soft eyelid crease
    ctx.strokeStyle = 'rgba(110, 102, 118, 0.75)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx - 20, cy - eh - 5);
    ctx.quadraticCurveTo(cx, cy - eh - 10, cx + 20, cy - eh - 5);
    ctx.stroke();

    // Crisp almond sclera
    ctx.save();
    ctx.fillStyle = '#eceaf0';
    ctx.beginPath();
    ctx.moveTo(cx - 24, cy + 2);
    ctx.quadraticCurveTo(cx, cy - eh, cx + 24, cy + 1);
    ctx.quadraticCurveTo(cx, cy + eh * 0.78, cx - 24, cy + 2);
    ctx.closePath();
    ctx.fill();
    ctx.clip();

    // Deep obsidian-slate iris + upper rim gradient
    const ix = cx + pupilX;
    const iy = cy + 1;
    const ir = 12.5;
    const irisGrad = ctx.createRadialGradient(ix, iy - 3, 2, ix, iy, ir);
    irisGrad.addColorStop(0, '#0f0c14');
    irisGrad.addColorStop(0.6, '#231c2e');
    irisGrad.addColorStop(1, '#4c3f5c');
    ctx.fillStyle = irisGrad;
    ctx.beginPath();
    ctx.arc(ix, iy, ir, 0, Math.PI * 2);
    ctx.fill();

    // Upper iris shadow under lashes
    ctx.fillStyle = 'rgba(12, 9, 16, 0.55)';
    ctx.fillRect(ix - ir, iy - ir, ir * 2, 7);

    // Signature crisp white specular catchlight dot + secondary tiny glint
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(ix - 4.5, iy - 4.5, 3.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(ix + 4.5, iy + 5.5, 1.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Winged gothic upper eyeliner + upper lash thickness
    ctx.strokeStyle = '#0e0a12';
    ctx.lineWidth = 5.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - 24, cy + 2);
    ctx.quadraticCurveTo(cx, cy - eh - 2, cx + 24, cy + 1);
    ctx.stroke();

    // Cat-eye outer wing flick
    ctx.beginPath();
    ctx.lineWidth = 4;
    if (side < 0) {
      ctx.moveTo(cx - 22, cy + 1);
      ctx.lineTo(cx - 32, cy - 6);
    } else {
      ctx.moveTo(cx + 22, cy + 1);
      ctx.lineTo(cx + 32, cy - 6);
    }
    ctx.stroke();

    // 3 stepped crisp outer lower lashes (signature Y2K/PS1 gothic detail!)
    ctx.fillStyle = '#120e16';
    for (let k = 0; k < 3; k++) {
      const lx = side < 0 ? cx - 18 + k * 5 : cx + 15 - k * 5;
      const ly = cy + Math.round(eh * 0.55) + 1;
      ctx.fillRect(lx, ly, 2.5, 4 + (2 - k));
    }
  };

  drawEye(84, 118, -1);
  drawEye(172, 118, 1);

  // Refined gothic plum-mauve lips supporting 4 natural lip-sync mouth shapes
  const my = 188;
  ctx.lineCap = 'round';
  if (mouthStage === 0) {
    // Closed poised neutral-subtle smile
    ctx.fillStyle = '#734f61';
    ctx.beginPath();
    ctx.moveTo(106, my);
    ctx.quadraticCurveTo(120, my - 6, 128, my - 3);
    ctx.quadraticCurveTo(136, my - 6, 150, my);
    ctx.quadraticCurveTo(128, my + 8, 106, my);
    ctx.fill();
    ctx.strokeStyle = '#2d1c26';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(105, my);
    ctx.quadraticCurveTo(128, my + (expr === 'frown' ? -2 : 2.5), 151, my);
    ctx.stroke();
    // Subtle lower lip gloss highlight
    ctx.fillStyle = 'rgba(232, 212, 222, 0.45)';
    ctx.fillRect(122, my + 3, 12, 2);
  } else {
    const openH = mouthStage === 1 ? 7 : mouthStage === 2 ? 12 : 17;
    const openW = mouthStage === 1 ? 18 : mouthStage === 2 ? 21 : 23;
    ctx.fillStyle = '#754e61';
    ctx.beginPath();
    ctx.ellipse(128, my + 2, openW + 3, openH + 4, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#21131b';
    ctx.beginPath();
    ctx.ellipse(128, my + 2, openW, openH, 0, 0, Math.PI * 2);
    ctx.fill();

    // Crisp hint of upper teeth + subtle rose tongue
    if (mouthStage >= 2) {
      ctx.fillStyle = '#dfd9de';
      ctx.fillRect(114, my - openH + 3, 28, 4);
      ctx.fillStyle = '#99586a';
      ctx.beginPath();
      ctx.ellipse(128, my + openH - 2, 11, 4, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

export interface PresenterV2Rig extends Ps1ActorRig {
  readonly triangleCount: number;
  setExpression(expr: PresenterExpression): void;
  setAct(act: PresenterAct, timeSec: number, progress?: number): void;
  setWalkVelocity(vx: number, vz: number): void;
  setEnvironment(env: {
    fogColor?: THREE.ColorRepresentation;
    fogDensity?: number;
    warmLightPos?: [number, number, number];
    warmLightColor?: THREE.ColorRepresentation;
    warmLightIntensity?: number;
    bounceSkyColor?: THREE.ColorRepresentation;
    bounceGroundColor?: THREE.ColorRepresentation;
  }): void;
}

/**
 * High-Craft 1:1 Gothic FEMALE Presenter v3 (~5.3 heads stylized, 1.65 units tall, 4,500–9,500 smooth tris).
 * Features:
 * - Sculpted smooth feminine head (28 radial segs), cheeks, upturned nose, lips, ears
 * - Multi-layer wing-spike bob hair with left-notched bangs & secondary-action spring pivots
 * - Halter-neck collar strap, bare sloped shoulders, contoured bust, pinched hourglass waist
 * - Mini-dress skirt driven by deterministic Verlet cloth simulation
 * - Articulated sculpted feminine hands (thumb + 4 tapered fingers)
 * - Signature stylized sculpted calf contours & heeled buckled gothic Mary-Jane shoes
 * - Crisp 256x256 painterly-pixel face canvas (6 expressions, 4 lip-sync mouths, blinking)
 * - Cool-grey luminous cel skin (#bab7be) + sleek thin ink outline (0.0085-0.0105)
 */
export function createPresenterV2(): PresenterV2Rig {
  const group = new THREE.Group();
  group.name = 'female_presenter_v3';

  const disposables: Array<{ dispose: () => void }> = [];
  const celMats: THREE.ShaderMaterial[] = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  // Shared materials (cool luminous pale skin, deep satin obsidian dress, glossy ink hair, sleek chrome buckle)
  const skinMat = track(
    createPs1CelMaterial({
      color: 0xbab7be,
      shadowColor: 0x8a8592,
      celThreshold: 0.16,
      celSoftness: 0.085,
      edgeWear: 0.14,
      edgeWearColor: 0xe6e4ec,
      cavityAo: 0.12,
      sssColor: 0xe6d4da,
      sssStrength: 0.14,
    }),
  );
  celMats.push(skinMat);

  const faceCanvas = document.createElement('canvas');
  faceCanvas.width = 256;
  faceCanvas.height = 256;
  const faceCtx = faceCanvas.getContext('2d')!;
  const faceTex = track(new THREE.CanvasTexture(faceCanvas));
  faceTex.magFilter = THREE.LinearFilter;
  faceTex.minFilter = THREE.LinearFilter;
  faceTex.colorSpace = THREE.SRGBColorSpace;
  paintFeminineFace256(faceCtx, 'calm', 0, false);
  faceTex.needsUpdate = true;

  const faceMat = track(
    createPs1CelMaterial({
      color: 0xffffff,
      shadowColor: 0xd0cbd8,
      map: faceTex,
      celThreshold: 0.04,
      celSoftness: 0.16,
      edgeWear: 0.06,
      cavityAo: 0.05,
    }),
  );
  celMats.push(faceMat);

  const hairMat = track(
    createPs1CelMaterial({
      color: 0x16141d,
      shadowColor: 0x09080c,
      celThreshold: 0.25,
      celSoftness: 0.06,
      edgeWear: 0.26,
      edgeWearColor: 0x565068,
      cavityAo: 0.16,
      side: THREE.DoubleSide,
    }),
  );
  celMats.push(hairMat);

  const dressMat = track(
    createPs1CelMaterial({
      color: 0x14131b,
      shadowColor: 0x09080d,
      celThreshold: 0.24,
      celSoftness: 0.065,
      edgeWear: 0.24,
      edgeWearColor: 0x454252,
      cavityAo: 0.18,
      side: THREE.DoubleSide,
    }),
  );
  celMats.push(dressMat);

  const shoeMat = track(
    createPs1CelMaterial({
      color: 0x0f0e14,
      shadowColor: 0x060508,
      celThreshold: 0.22,
      celSoftness: 0.05,
      edgeWear: 0.34,
      edgeWearColor: 0x6c687a,
    }),
  );
  celMats.push(shoeMat);

  const metalMat = track(
    createPs1CelMaterial({
      color: 0xc8cbd4,
      shadowColor: 0x686c76,
      edgeWear: 0.42,
      edgeWearColor: 0xffffff,
    }),
  );
  celMats.push(metalMat);

  const addOutlined = (
    parent: THREE.Object3D,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    thickness = 0.0088,
    name?: string,
  ): THREE.Mesh => {
    track(geo);
    const mesh = new THREE.Mesh(geo, mat);
    if (name) mesh.name = name;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    if (thickness > 0) {
      const outline = attachInkOutline(mesh, thickness, [180, 320], 0x0a080e);
      track(outline.material);
    }
    parent.add(mesh);
    return mesh;
  };

  // === HIERARCHY ===
  // Feet sit cleanly at y = 0. Hips at y = 0.80. Total height ~1.65 units (~5.3 heads).
  const rootPelvis = new THREE.Group();
  rootPelvis.position.y = 0.8;
  group.add(rootPelvis);

  // Lower pelvis / feminine hip core (opaque dark dress lining preventing any skin bleed)
  const hipGeo = sculptLoft(
    [
      { y: -0.14, rx: 0.138, rz: 0.114, bulgeBack: 0.016 },
      { y: -0.02, rx: 0.148, rz: 0.118, bulgeBack: 0.022 },
      { y: 0.08, rx: 0.11, rz: 0.092, bulgeBack: 0.008 },
    ],
    { radialSegments: 22, curveSubdivs: 2 },
  );
  addOutlined(rootPelvis, hipGeo, dressMat, 0.0062, 'hips');

  // === DETERMINISTIC VERLET CLOTH MINI-DRESS SKIRT (ample clearance >= +0.045 over thighs) ===
  const skirtCloth = createVerletClothMesh(
    {
      cols: 20,
      rows: 6,
      restSpacingX: 0.052,
      restSpacingY: 0.058,
      gravity: -8.6,
      damping: 0.89,
      constraintIters: 4,
      cylindricalRadius: 0.162,
      flareOut: 0.092,
      colliderRadius: 0.148,
    },
    dressMat,
    'presenter_verlet_skirt',
  );
  skirtCloth.mesh.position.y = 0.055;
  rootPelvis.add(skirtCloth.mesh);

  // === UPPER TORSO: Pinched hourglass waist -> smoothly contoured feminine bust -> bare shoulders ===
  const torsoPivot = new THREE.Group();
  torsoPivot.position.y = 0.08;
  rootPelvis.add(torsoPivot);

  // Fitted gothic mini-dress bodice (waist -> underbust -> bust curve)
  const bodiceRings: SculptRing[] = [
    { y: -0.02, rx: 0.102, rz: 0.084, bulgeBack: 0.008 },
    { y: 0.07, rx: 0.086, rz: 0.072, bulgeBack: 0.005 }, // Pinched hourglass waist!
    { y: 0.15, rx: 0.098, rz: 0.08, bulgeFront: 0.008 },  // Crisp underbust taper
    {
      y: 0.23,
      rx: 0.122,
      rz: 0.098,
      bulgeFront: 0.018,
      mod: (sinT, cosT) => {
        if (cosT < 0.1) return {};
        // Twin smooth sculpted bust contours + delicate center valley
        const left = Math.exp(-Math.pow((sinT + 0.44) / 0.32, 2));
        const right = Math.exp(-Math.pow((sinT - 0.44) / 0.32, 2));
        const valley = Math.exp(-Math.pow(sinT / 0.16, 2));
        return { dz: (left + right) * 0.036 * cosT - valley * 0.012 * cosT };
      },
    },
    { y: 0.305, rx: 0.118, rz: 0.086, bulgeFront: 0.006, pinchFront: 0.08 }, // Sweetheart neckline
  ];
  addOutlined(
    torsoPivot,
    sculptLoft(bodiceRings, { radialSegments: 26, curveSubdivs: 2 }),
    dressMat,
    0.0068,
    'bodice',
  );

  // Bare narrow sloped feminine shoulders, décolletage & clavicle contour
  const chestSkinRings: SculptRing[] = [
    { y: 0.29, rx: 0.112, rz: 0.08 },
    { y: 0.34, rx: 0.132, rz: 0.078, pinchBack: 0.04, bulgeFront: 0.004 },
    { y: 0.382, rx: 0.114, rz: 0.068 }, // Narrow sloped feminine shoulders
    { y: 0.415, rx: 0.056, rz: 0.054 }, // Collarbase transition
  ];
  addOutlined(
    torsoPivot,
    sculptLoft(chestSkinRings, { radialSegments: 24, curveSubdivs: 2 }),
    skinMat,
    0.0062,
    'shoulders',
  );

  // Halter-neck straps connecting sweetheart bodice up to choker collar
  for (const s of [-1, 1] as const) {
    const strapGeo = sculptAlongSpline(
      [
        [s * 0.072, 0.295, 0.068],
        [s * 0.062, 0.365, 0.062],
        [s * 0.042, 0.432, 0.038],
      ],
      [0.011, 0.01, 0.01],
      { radialSegments: 8, lengthSegments: 8, flattenZ: 0.55 },
    );
    addOutlined(torsoPivot, strapGeo, dressMat, 0.004);
  }

  // Slender sculpted neck
  const neckGeo = sculptLoft(
    [
      { y: 0.4, rx: 0.048, rz: 0.048 },
      { y: 0.46, rx: 0.04, rz: 0.041 },
      { y: 0.51, rx: 0.044, rz: 0.045 },
    ],
    { radialSegments: 20, curveSubdivs: 2 },
  );
  addOutlined(torsoPivot, neckGeo, skinMat, 0.008, 'neck');

  // Gothic choker collar + subtle silver clasp
  const chokerGeo = sculptLoft(
    [
      { y: 0.43, rx: 0.047, rz: 0.048 },
      { y: 0.456, rx: 0.045, rz: 0.046 },
    ],
    { radialSegments: 20, curveSubdivs: 1 },
  );
  addOutlined(torsoPivot, chokerGeo, dressMat, 0.004, 'choker');
  const clasp = addOutlined(
    torsoPivot,
    new THREE.TorusGeometry(0.012, 0.0032, 8, 14),
    metalMat,
    0.002,
    'choker_clasp',
  );
  clasp.position.set(0, 0.436, 0.052);

  // === SCULPTED FEMININE HEAD & MULTI-LAYER WING-SPIKE BOB HAIR ===
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.625, 0.004);
  torsoPivot.add(headPivot);

  const headGeo = sculptFeminineHeadGeometry(28);
  addOutlined(headPivot, headGeo, faceMat, 0.0068, 'presenter_head');

  // Subtle sculpted ear shells tucked neatly behind cheek hair
  for (const s of [-1, 1] as const) {
    const ear = addOutlined(headPivot, sculptEarGeometry(0.95), skinMat, 0);
    ear.position.set(s * 0.136, -0.005, -0.02);
    ear.rotation.y = s * -0.25;
  }

  // Unified sleek A-line gothic bob crown shell hugging the cranium seamlessly (zero detached chunks)
  const crownGeo = sculptLoft(
    [
      { y: -0.18, rx: 0.156, rz: 0.132, oz: -0.058 }, // Continuous nape skirt
      { y: -0.09, rx: 0.168, rz: 0.148, oz: -0.046 },
      { y: 0.02, rx: 0.17, rz: 0.156, oz: -0.028 },
      { y: 0.115, rx: 0.162, rz: 0.154, oz: -0.018 },
      { y: 0.172, rx: 0.128, rz: 0.126, oz: -0.016 },
      { y: 0.198, rx: 0.052, rz: 0.054, oz: -0.016 },
    ],
    { radialSegments: 28, curveSubdivs: 2 },
  );
  addOutlined(headPivot, crownGeo, hairMat, 0.0072, 'hair_crown');

  // Dense layered back bob hair locks curving gracefully into the nape
  for (let i = -3; i <= 3; i++) {
    const ang = (i / 3.2) * 1.15;
    const xBase = Math.sin(ang) * 0.14;
    const zBase = -Math.cos(ang) * 0.138 - 0.014;
    const backLock = sculptAlongSpline(
      [
        [xBase * 0.88, 0.115, zBase * 0.92],
        [xBase * 1.06, -0.03, zBase * 1.04],
        [xBase * 1.08, -0.155, zBase * 0.96],
        [xBase * 1.12, -0.21, zBase * 0.86],
      ],
      [0.054, 0.056, 0.042, 0.014],
      { radialSegments: 10, lengthSegments: 8, flattenZ: 0.36 },
    );
    addOutlined(headPivot, backLock, hairMat, 0.0042);
  }

  // Spring-pivoted STRAIGHT HORIZONTAL BANGS hugging forehead cleanly (zero sticking-up horn/gap)
  const bangsPivot = new THREE.Group();
  bangsPivot.position.set(0, 0.148, 0.086);
  headPivot.add(bangsPivot);

  const bangLeft = sculptAlongSpline(
    [
      [-0.128, -0.008, -0.02],
      [-0.088, -0.028, 0.044],
      [-0.068, -0.066, 0.062],
    ],
    [0.048, 0.048, 0.042],
    { radialSegments: 12, lengthSegments: 6, flattenZ: 0.28 },
  );
  addOutlined(bangsPivot, bangLeft, hairMat, 0.004, 'bangs_left');

  // Crisp narrow vertical notch left of center (x = -0.036 .. -0.018)
  const bangRight = sculptAlongSpline(
    [
      [0.062, -0.004, -0.004],
      [0.058, -0.026, 0.048],
      [0.056, -0.066, 0.066],
    ],
    [0.088, 0.082, 0.072],
    { radialSegments: 12, lengthSegments: 6, flattenZ: 0.28 },
  );
  addOutlined(bangsPivot, bangRight, hairMat, 0.004, 'bangs_right');

  // Sleek unified cheek-hugging A-line side curtains curving into crisp twin wing-tips (NO floppy dog ears!)
  const leftWingPivot = new THREE.Group();
  leftWingPivot.position.set(-0.118, 0.055, 0.012);
  headPivot.add(leftWingPivot);

  const rightWingPivot = new THREE.Group();
  rightWingPivot.position.set(0.118, 0.055, 0.012);
  headPivot.add(rightWingPivot);

  for (const s of [-1, 1] as const) {
    const wp = s < 0 ? leftWingPivot : rightWingPivot;
    // Continuous sleek temple-to-jaw bob lock flaring outward cleanly at jawline (~±0.212 total max width)
    const sideCurtain = sculptAlongSpline(
      [
        [s * -0.01, 0.095, -0.01],
        [s * 0.022, -0.025, 0.022],
        [s * 0.036, -0.145, 0.018],
        [s * 0.092, -0.205, -0.008],
      ],
      [0.054, 0.052, 0.036, 0.008],
      { radialSegments: 12, lengthSegments: 10, flattenZ: 0.28 },
    );
    addOutlined(wp, sideCurtain, hairMat, 0.0052, `hair_wing_low_${s < 0 ? 'L' : 'R'}`);

    // Secondary crisp swept feather tip seamlessly hugging behind the lower wing-tip
    const sideFeather = sculptAlongSpline(
      [
        [s * 0.0, 0.06, -0.048],
        [s * 0.032, -0.045, -0.034],
        [s * 0.058, -0.132, -0.038],
        [s * 0.098, -0.162, -0.048],
      ],
      [0.048, 0.044, 0.028, 0.007],
      { radialSegments: 10, lengthSegments: 8, flattenZ: 0.26 },
    );
    addOutlined(wp, sideFeather, hairMat, 0.0044, `hair_wing_high_${s < 0 ? 'L' : 'R'}`);
  }

  // === SLENDER SCULPTED ARMS & ARTICULATED HANDS (SEAMLESS SHOULDER JOINTS — ZERO RING SEAMS) ===
  const createArm = (side: -1 | 1) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.136, 0.352, 0.0);
    torsoPivot.add(shoulder);

    // Unoutlined smooth sphere tucked inside shoulder so zero dark puppet ring slices the skin!
    const shoulderCap = addOutlined(shoulder, new THREE.SphereGeometry(0.038, 16, 12), skinMat, 0);
    shoulderCap.position.set(side * -0.008, -0.006, 0);

    const upperGeo = sculptLoft(
      [
        { y: -0.24, rx: 0.026, rz: 0.027 },
        { y: -0.14, rx: 0.032, rz: 0.034 },
        { y: -0.04, rx: 0.037, rz: 0.038 },
        { y: 0.015, rx: 0.034, rz: 0.034 },
      ],
      { radialSegments: 16, curveSubdivs: 2 },
    );
    addOutlined(shoulder, upperGeo, skinMat, 0.0058);

    const elbow = new THREE.Group();
    elbow.position.set(0, -0.24, 0);
    shoulder.add(elbow);

    const elbowCap = addOutlined(elbow, new THREE.SphereGeometry(0.026, 12, 8), skinMat, 0);
    elbowCap.position.set(0, 0, 0);

    const foreGeo = sculptLoft(
      [
        { y: -0.23, rx: 0.02, rz: 0.021 }, // Delicate slender wrist
        { y: -0.13, rx: 0.028, rz: 0.029 },
        { y: -0.02, rx: 0.027, rz: 0.028 },
        { y: 0.01, rx: 0.025, rz: 0.026 },
      ],
      { radialSegments: 16, curveSubdivs: 2 },
    );
    addOutlined(elbow, foreGeo, skinMat, 0.0054);

    const hand = sculptHandGroup(side, skinMat, {
      slender: true,
      curl: 0.2,
      registerGeo: (g) => {
        track(g);
        return g;
      },
    });
    hand.position.set(0, -0.225, 0);
    // Collect hand meshes first so attaching outline children doesn't recurse during traverse
    const handMeshes: THREE.Mesh[] = [];
    hand.traverse((obj) => {
      if (obj instanceof THREE.Mesh) handMeshes.push(obj);
    });
    for (const obj of handMeshes) {
      const o = attachInkOutline(obj, 0.0018, [180, 320], 0x0a080e);
      track(o.material);
    }
    elbow.add(hand);

    return { shoulder, elbow };
  };

  const leftArm = createArm(-1);
  const rightArm = createArm(1);

  // === ICONIC SCULPTED FEMININE LEGS & HEELED GOTHIC MARY-JANE SHOES ===
  const createLeg = (side: -1 | 1) => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.068, -0.055, 0);
    rootPelvis.add(hip);

    // Pale thigh skin begins cleanly below dress rim (y=-0.135) so ZERO skin triangles ever pierce the skirt!
    const thighGeo = sculptLoft(
      [
        { y: -0.352, rx: 0.045, rz: 0.047, oz: 0.004 },
        { y: -0.26, rx: 0.053, rz: 0.056 },
        { y: -0.185, rx: 0.061, rz: 0.064 },
        { y: -0.135, rx: 0.065, rz: 0.067 },
      ],
      { radialSegments: 20, curveSubdivs: 2 },
    );
    addOutlined(hip, thighGeo, skinMat, 0.0045);

    const knee = new THREE.Group();
    knee.position.set(0, -0.35, 0);
    hip.add(knee);

    // Unoutlined knee blend cap eliminating puppet-joint ring seams
    const kneeCap = addOutlined(knee, new THREE.SphereGeometry(0.045, 16, 12), skinMat, 0);
    kneeCap.position.set(0, 0.004, 0.002);

    // Smooth tapered feminine calf contour -> slender ankle (zero spiky diamond flares!)
    const calfGeo = sculptLoft(
      [
        { y: -0.315, rx: 0.029, rz: 0.032 }, // Slender ankle
        { y: -0.225, rx: 0.041, rz: 0.044, ox: side * 0.004, oz: -0.005 },
        {
          y: -0.115,
          rx: 0.054,
          rz: 0.055,
          ox: side * 0.008,
          oz: -0.008,
          mod: (sinT) => {
            const outMatch = Math.max(0, side * sinT);
            return { dr: outMatch * outMatch * 0.006 };
          },
        },
        { y: -0.028, rx: 0.047, rz: 0.048, oz: 0.004 },
        { y: 0.018, rx: 0.045, rz: 0.046 },
      ],
      { radialSegments: 20, curveSubdivs: 2 },
    );
    addOutlined(knee, calfGeo, skinMat, 0.0045);

    // Detailed heeled gothic Mary-Jane shoe (anchored cleanly at y = 0!)
    const ankle = new THREE.Group();
    ankle.position.set(0, -0.315, 0);
    knee.add(ankle);

    // Exposed pale foot arch inside shoe
    const footSkinGeo = sculptLoft(
      [
        { y: -0.06, rx: 0.028, rz: 0.044, oz: 0.022 },
        { y: -0.025, rx: 0.029, rz: 0.038, oz: 0.01 },
        { y: 0.01, rx: 0.027, rz: 0.03 },
      ],
      { radialSegments: 14, curveSubdivs: 1 },
    );
    addOutlined(ankle, footSkinGeo, skinMat, 0.004);

    // Glossy black curved Mary-Jane toe box & contoured sole
    const shoeBodyGeo = sculptLoft(
      [
        { y: -0.072, rx: 0.038, rz: 0.098, oz: 0.044, pinchFront: 0.14 },
        { y: -0.042, rx: 0.039, rz: 0.095, oz: 0.042, pinchFront: 0.18 },
        { y: -0.022, rx: 0.032, rz: 0.056, oz: 0.078, pinchFront: 0.2 },
      ],
      { radialSegments: 16, curveSubdivs: 1 },
    );
    addOutlined(ankle, shoeBodyGeo, shoeMat, 0.0055, 'mary_jane_shoe');

    // Contoured subtle platform sole
    const soleGeo = sculptLoft(
      [
        { y: -0.08, rx: 0.04, rz: 0.062, oz: 0.072 },
        { y: -0.065, rx: 0.039, rz: 0.06, oz: 0.072 },
      ],
      { radialSegments: 14, curveSubdivs: 1 },
    );
    addOutlined(ankle, soleGeo, shoeMat, 0.003);

    // Separated gothic block heel
    const heelGeo = sculptLoft(
      [
        { y: -0.08, rx: 0.022, rz: 0.026, oz: -0.028 },
        { y: -0.035, rx: 0.027, rz: 0.031, oz: -0.028 },
      ],
      { radialSegments: 12, curveSubdivs: 1 },
    );
    addOutlined(ankle, heelGeo, shoeMat, 0.003);

    // Buckled Mary-Jane ankle strap + gleaming silver buckle
    const strap = addOutlined(
      ankle,
      new THREE.TorusGeometry(0.034, 0.006, 8, 16),
      shoeMat,
      0.0025,
    );
    strap.rotation.x = Math.PI * 0.5;
    strap.position.set(0, -0.012, 0.005);

    const buckle = addOutlined(
      ankle,
      new THREE.BoxGeometry(0.012, 0.014, 0.006),
      metalMat,
      0.001,
    );
    buckle.position.set(side * 0.036, -0.012, 0.012);

    return { hip, knee, ankle };
  };

  const leftLeg = createLeg(-1);
  const rightLeg = createLeg(1);

  const triangleCount = countTriangles(group);

  // State for crisp expression/mouth caching & spring secondary action
  let activeExpr: PresenterExpression = 'calm';
  let activeMouth = 0;
  let lastFaceKey = 'calm|0|0';
  let activeAct: PresenterAct = 'idle';
  let activeActTime = 0;
  let walkVelX = 0;
  let walkVelZ = 0;

  const updateFaceCanvas = (timeSec: number): void => {
    const cycle = timeSec % 4.35;
    const blink = cycle > 4.18 && cycle < 4.3;
    const stage: 0 | 1 | 2 | 3 =
      activeMouth > 0.68 ? 3 : activeMouth > 0.36 ? 2 : activeMouth > 0.1 ? 1 : 0;
    const key = `${activeExpr}|${stage}|${blink ? 1 : 0}`;
    if (key === lastFaceKey) return;
    lastFaceKey = key;
    paintFeminineFace256(faceCtx, activeExpr, stage, blink);
    faceTex.needsUpdate = true;
  };

  const setPose = (
    pose: PoseName,
    blendProgress = 1,
    prevPose?: PoseName,
    timeSec = 0,
  ): void => {
    const toP = POSES[pose] ?? POSES.idle;
    const fromP = prevPose ? POSES[prevPose] ?? toP : toP;
    const b = Math.max(0, Math.min(1, blendProgress));
    const t = easeOvershoot(b, 1.15);

    const breathe = Math.sin(timeSec * 2.1) * 0.018;
    let bodyY = 0.8 + breathe * 0.35;
    let hipZ = lerp(fromP.hipZ, toP.hipZ, t);
    let hipYaw = 0;
    let torsoX = lerp(fromP.torsoX, toP.torsoX, t) + breathe;
    let torsoY = lerp(fromP.torsoY, toP.torsoY, t);
    let torsoZ = lerp(fromP.torsoZ, toP.torsoZ, t);
    let headX = lerp(fromP.headX, toP.headX, t);
    let headZ = lerp(fromP.headZ, toP.headZ, t) + Math.sin(timeSec * 1.15) * 0.02;

    let lsX = lerp(fromP.lShoulderX, toP.lShoulderX, t);
    let lsZ = lerp(fromP.lShoulderZ, toP.lShoulderZ, t);
    let leX = lerp(fromP.lElbowX, toP.lElbowX, t);
    let rsX = lerp(fromP.rShoulderX, toP.rShoulderX, t);
    let rsZ = lerp(fromP.rShoulderZ, toP.rShoulderZ, t);
    let reX = lerp(fromP.rElbowX, toP.rElbowX, t);

    let llX = 0; let rlX = 0; let lkX = 0; let rkX = 0; let laX = 0; let raX = 0;

    if (activeAct === 'walkTo') {
      const wc = computeWalkCycle(activeActTime, 5.2, 0.34);
      llX = wc.leftLegX * 0.68; rlX = wc.rightLegX * 0.68;
      lkX = wc.leftKneeX * 0.8; rkX = wc.rightKneeX * 0.8;
      laX = wc.leftAnkleX; raX = wc.rightAnkleX;
      lsX = wc.leftArmX * 0.72; rsX = wc.rightArmX * 0.72;
      leX = -0.36; reX = -0.36;
      bodyY = 0.8 + wc.hipBobY;
      hipZ = wc.hipSwayZ * 0.7;
      hipYaw = wc.hipYawY;
      torsoY += wc.torsoTwistY;
    } else if (activeAct === 'leanIntoLens') {
      torsoX += 0.19;
      headX -= 0.14;
      rsX = -0.58; reX = -0.92;
      lsX = -0.45; leX = -0.82;
    } else if (activeAct === 'raiseOpenPalm') {
      rsX = -0.78; rsZ = 0.48; reX = -0.62;
    } else if (activeAct === 'pointAtProp') {
      rsX = -1.16; rsZ = 0.36; reX = -0.14; torsoY += 0.18;
    } else if (activeAct === 'weightShift') {
      hipZ = Math.sin(activeActTime * 1.4) * 0.085;
      torsoZ = -hipZ * 0.72;
    } else if (activeAct === 'turnOverShoulder') {
      torsoY = -0.55;
      headX = 0.02;
      headZ = 0.06;
    }

    rootPelvis.position.y = bodyY;
    rootPelvis.rotation.set(0, hipYaw, hipZ);
    torsoPivot.rotation.set(torsoX, torsoY, torsoZ);
    headPivot.rotation.set(headX, -hipYaw * 0.4, headZ);

    leftArm.shoulder.rotation.set(lsX, 0, lsZ);
    leftArm.elbow.rotation.set(leX, 0, 0);
    rightArm.shoulder.rotation.set(rsX, 0, rsZ);
    rightArm.elbow.rotation.set(reX, 0, 0);

    leftLeg.hip.rotation.set(llX, 0, -hipZ * 0.25 + 0.022);
    leftLeg.knee.rotation.set(lkX, 0, 0);
    leftLeg.ankle.rotation.set(laX, 0, 0);
    rightLeg.hip.rotation.set(rlX, 0, -hipZ * 0.25 - 0.022);
    rightLeg.knee.rotation.set(rkX, 0, 0);
    rightLeg.ankle.rotation.set(raX, 0, 0);

    // === SECONDARY ACTION: Spring-Damper follow-through on Hair Bangs & Wing Tips (subtle sleek motion) ===
    const hairTargetX = (activeAct === 'walkTo' ? Math.sin(activeActTime * 10.4) * 0.03 : 0) + Math.sin(timeSec * 2.1) * 0.01;
    const hairTargetZ = (activeAct === 'walkTo' ? Math.cos(activeActTime * 5.2) * 0.03 : 0) + Math.sin(timeSec * 1.55) * 0.018 - torsoZ * 0.45;
    const bangsLag = solveSpringDamper1D(() => hairTargetX, timeSec, 11.5, 0.42, 0.35, 1 / 48);
    const wingLagL = solveSpringDamper1D((t) => hairTargetZ + Math.sin(t * 2.6) * 0.022, timeSec, 10.2, 0.42, 0.35, 1 / 48);
    const wingLagR = solveSpringDamper1D((t) => hairTargetZ - Math.cos(t * 2.4) * 0.022, timeSec, 10.2, 0.42, 0.35, 1 / 48);

    bangsPivot.rotation.x = bangsLag * 0.7;
    leftWingPivot.rotation.z = wingLagL * 0.6;
    leftWingPivot.rotation.x = bangsLag * 0.4;
    rightWingPivot.rotation.z = wingLagR * 0.6;
    rightWingPivot.rotation.x = bangsLag * 0.4;

    // === VERLET CLOTH: Mini-Dress Skirt trails velocity + gentle wind ===
    const effVx = activeAct === 'walkTo' ? walkVelX : 0;
    const effVz = activeAct === 'walkTo' ? walkVelZ : 0;
    skirtCloth.update(
      timeSec,
      () => [effVx, 0, effVz],
      (t, u, v) => [
        Math.sin(t * 2.4 + u * 6.2) * (0.45 + v * 0.65),
        0,
        Math.cos(t * 1.9 + u * 5.4) * (0.45 + v * 0.65),
      ],
    );

    // Subtle expression shift on strong pose transitions if not explicitly locked
    if (pose === 'surprised' && activeExpr === 'calm') {
      activeExpr = 'wide-shock';
    }
    updateFaceCanvas(timeSec);
  };

  const setExpression = (expr: PresenterExpression): void => {
    if (EXPRESSION_LIST.includes(expr)) {
      activeExpr = expr;
    }
  };

  const setAct = (act: PresenterAct, timeSec: number, _progress = 0): void => {
    activeAct = act;
    activeActTime = timeSec;
  };

  const setWalkVelocity = (vx: number, vz: number): void => {
    walkVelX = vx;
    walkVelZ = vz;
  };

  const setMouthOpen = (amount: number): void => {
    activeMouth = Math.max(0, Math.min(1, amount));
  };

  const lookAt = (target: THREE.Vector3): void => {
    const local = group.worldToLocal(target.clone());
    const yaw = Math.atan2(local.x, Math.max(0.2, local.z));
    headPivot.rotation.y = Math.max(-0.55, Math.min(0.55, yaw * 0.6));
  };

  const setEnvironment = (env: Parameters<typeof updateCelEnvironment>[1]): void => {
    updateCelEnvironment(celMats, env);
  };

  return {
    group,
    triangleCount,
    setPose,
    setExpression,
    setAct,
    setWalkVelocity,
    setMouthOpen,
    lookAt,
    setEnvironment,
    dispose: () => {
      skirtCloth.dispose();
      for (const d of disposables) d.dispose();
    },
  };
}
