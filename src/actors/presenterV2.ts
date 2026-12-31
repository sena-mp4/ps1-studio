import * as THREE from 'three';
import {
  createHairStrandTexture,
  createJacketFabricTexture,
  createSkinTexture,
} from '../engine/canvasTextures.ts';
import { createPs1Material } from '../engine/ps1Materials.ts';
import type { PoseName } from '../engine/timeline.ts';
import type { Ps1ActorRig } from './actorRig.ts';
import {
  buildLoftedGeometry,
  buildSculptedHeadGeometry,
  remapHeadFaceUvs,
} from './loftGeometry.ts';

interface PoseAngles {
  torsoX: number;
  torsoY: number;
  torsoZ: number;
  headX: number;
  headZ: number;
  lShoulderX: number;
  lShoulderZ: number;
  lElbowX: number;
  rShoulderX: number;
  rShoulderZ: number;
  rElbowX: number;
}

/** Natural relaxed feminine pose library (zero torso or edge clipping). */
const POSES: Record<PoseName, PoseAngles> = {
  idle: {
    torsoX: 0.02,
    torsoY: -0.04,
    torsoZ: 0.0,
    headX: 0.02,
    headZ: 0.02,
    lShoulderX: 0.06,
    lShoulderZ: 0.18,
    lElbowX: -0.22,
    rShoulderX: 0.06,
    rShoulderZ: -0.18,
    rElbowX: -0.22,
  },
  explain: {
    torsoX: 0.03,
    torsoY: 0.05,
    torsoZ: 0.0,
    headX: -0.02,
    headZ: 0.03,
    lShoulderX: -0.28,
    lShoulderZ: 0.14,
    lElbowX: -0.58,
    rShoulderX: -0.42,
    rShoulderZ: -0.16,
    rElbowX: -0.68,
  },
  point: {
    torsoX: 0.04,
    torsoY: 0.16,
    torsoZ: -0.02,
    headX: -0.02,
    headZ: -0.03,
    lShoulderX: 0.1,
    lShoulderZ: 0.2,
    lElbowX: -0.32,
    rShoulderX: -1.14,
    rShoulderZ: -0.28,
    rElbowX: -0.2,
  },
  thinking: {
    torsoX: 0.05,
    torsoY: -0.06,
    torsoZ: 0.02,
    headX: 0.06,
    headZ: 0.08,
    lShoulderX: -0.22,
    lShoulderZ: 0.2,
    lElbowX: -0.92,
    rShoulderX: -0.88,
    rShoulderZ: 0.2,
    rElbowX: -1.42,
  },
  surprised: {
    torsoX: -0.05,
    torsoY: 0,
    torsoZ: 0,
    headX: -0.06,
    headZ: -0.02,
    lShoulderX: -0.52,
    lShoulderZ: 0.34,
    lElbowX: -0.95,
    rShoulderX: -0.52,
    rShoulderZ: -0.34,
    rElbowX: -0.95,
  },
  excited: {
    torsoX: 0.03,
    torsoY: 0.05,
    torsoZ: 0,
    headX: -0.04,
    headZ: 0.04,
    lShoulderX: -0.98,
    lShoulderZ: 0.32,
    lElbowX: -0.62,
    rShoulderX: -1.04,
    rShoulderZ: -0.32,
    rElbowX: -0.6,
  },
};

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Refined 1:1 Y2K/PS1/PS2 female documentary presenter (~1.68m, ~7.2 heads tall).
 * - Lofted anatomical cross-section topology (zero crude stacked boxes or spheres)
 * - NO thick cartoon black outlines (authentic raw faceted PS1/SH2/RE4 look)
 * - Gritty 128x128 pixel-art expressive face with blinking & 4 lip-sync mouths
 * - Layered spiky dark hair framing cheeks, silver pendant, wide Y2K trousers, chunky boots
 */
export function createPresenterV2(): Ps1ActorRig {
  const group = new THREE.Group();
  group.name = 'presenter_v2';

  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const jacketTex = track(createJacketFabricTexture('#232229', '#3a3846'));
  const trouserTex = track(createJacketFabricTexture('#1c1b22', '#2f2d38'));
  const skinTex = track(createSkinTexture('#d4b6a2', false));
  const hairTex = track(createHairStrandTexture('#16141b', '#332d3f'));

  const skinMat = track(
    createPs1Material({ map: skinTex, emissive: 0x221712, emissiveIntensity: 0.12 }),
  );
  const jacketMat = track(
    createPs1Material({ map: jacketTex, emissive: 0x0a090e, emissiveIntensity: 0.1 }),
  );
  const trouserMat = track(
    createPs1Material({ map: trouserTex, emissive: 0x08070b, emissiveIntensity: 0.08 }),
  );
  const bootMat = track(createPs1Material({ color: 0x151319 }));
  const silverMat = track(
    createPs1Material({ color: 0xbac0c9, emissive: 0x262933, emissiveIntensity: 0.25 }),
  );
  const hairMat = track(
    createPs1Material({ map: hairTex, emissive: 0x09070c, emissiveIntensity: 0.1 }),
  );

  // 128x128 crisp pixel-art face canvas (expressive eyes, brows, nose shadow, freckles, 4 lip-sync mouths)
  const faceCanvas = document.createElement('canvas');
  faceCanvas.width = 128;
  faceCanvas.height = 128;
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

  const faceMat = track(
    createPs1Material({ map: faceTex, emissive: 0x221916, emissiveIntensity: 0.14 }),
  );

  let lastFaceKey = '';
  const drawFace = (mouthFrame: number, blinking: boolean, browTilt: number): void => {
    const key = `${mouthFrame}|${blinking ? 1 : 0}|${browTilt}`;
    if (key === lastFaceKey) return;
    lastFaceKey = key;

    // Warm pale skin base
    fctx.fillStyle = '#d4b8a6';
    fctx.fillRect(0, 0, 128, 128);

    // Subtle facial plane shading (jawline, temples, under cheekbones)
    fctx.fillStyle = '#c1a290';
    fctx.fillRect(0, 0, 128, 16);
    fctx.fillRect(0, 0, 14, 128);
    fctx.fillRect(114, 0, 14, 128);
    fctx.fillRect(18, 108, 92, 20);
    // Cheek warmth
    fctx.fillStyle = '#c9978c';
    fctx.fillRect(24, 68, 18, 8);
    fctx.fillRect(86, 68, 18, 8);

    // Eyebrows (delicate arched dark brows)
    fctx.fillStyle = '#1b151a';
    if (browTilt > 0) {
      fctx.fillRect(28, 34, 24, 4);
      fctx.fillRect(76, 34, 24, 4);
    } else if (browTilt < 0) {
      fctx.fillRect(28, 38, 16, 4);
      fctx.fillRect(44, 41, 10, 4);
      fctx.fillRect(84, 38, 16, 4);
      fctx.fillRect(74, 41, 10, 4);
    } else {
      fctx.fillRect(28, 39, 18, 3);
      fctx.fillRect(46, 38, 8, 3);
      fctx.fillRect(82, 39, 18, 3);
      fctx.fillRect(74, 38, 8, 3);
    }

    // Eyes (SH2 / Y2K expressive documentary eyes)
    if (blinking) {
      fctx.fillStyle = '#171219';
      fctx.fillRect(28, 54, 24, 4);
      fctx.fillRect(76, 54, 24, 4);
      fctx.fillStyle = '#7c645e';
      fctx.fillRect(30, 58, 20, 2);
      fctx.fillRect(78, 58, 20, 2);
    } else {
      // Soft sclera
      fctx.fillStyle = '#e9e4e0';
      fctx.fillRect(30, 48, 20, 14);
      fctx.fillRect(78, 48, 20, 14);
      // Eyeliner & lashes
      fctx.fillStyle = '#141016';
      fctx.fillRect(26, 46, 26, 5);
      fctx.fillRect(76, 46, 26, 5);
      fctx.fillRect(25, 49, 3, 4);
      fctx.fillRect(100, 49, 3, 4);
      // Warm hazel-grey iris & pupil
      fctx.fillStyle = '#473e3a';
      fctx.fillRect(35, 50, 10, 11);
      fctx.fillRect(83, 50, 10, 11);
      fctx.fillStyle = '#141014';
      fctx.fillRect(38, 52, 5, 7);
      fctx.fillRect(86, 52, 5, 7);
      // Crisp catchlight
      fctx.fillStyle = '#ffffff';
      fctx.fillRect(36, 50, 3, 3);
      fctx.fillRect(84, 50, 3, 3);
      // Subtle lower lash line & under-eye shadow
      fctx.fillStyle = '#9a7e73';
      fctx.fillRect(30, 62, 20, 2);
      fctx.fillRect(78, 62, 20, 2);
    }

    // Subtle nose bridge highlight & underside shadow
    fctx.fillStyle = '#e0c7b7';
    fctx.fillRect(61, 52, 6, 20);
    fctx.fillStyle = '#a48172';
    fctx.fillRect(58, 72, 12, 3);
    fctx.fillStyle = '#8b6a5d';
    fctx.fillRect(58, 74, 3, 2);
    fctx.fillRect(67, 74, 3, 2);

    // Delicate cheek freckles
    fctx.fillStyle = '#9d7a6c';
    const freckles: Array<[number, number]> = [[28, 72], [34, 75], [24, 77], [98, 72], [92, 75], [102, 77]];
    for (const [fx, fy] of freckles) {
      fctx.fillRect(fx, fy, 2, 2);
    }

    // 4 crisp lip-sync mouths (natural dark rose lips)
    if (mouthFrame === 0) {
      fctx.fillStyle = '#965c5c';
      fctx.fillRect(50, 88, 28, 3);
      fctx.fillStyle = '#a86b68';
      fctx.fillRect(52, 91, 24, 3);
      fctx.fillStyle = '#3b1e24';
      fctx.fillRect(50, 90, 28, 1);
    } else if (mouthFrame === 1) {
      fctx.fillStyle = '#4f2027';
      fctx.fillRect(52, 86, 24, 8);
      fctx.fillStyle = '#9e5c5c';
      fctx.fillRect(51, 84, 26, 2);
      fctx.fillRect(52, 94, 24, 2);
    } else if (mouthFrame === 2) {
      fctx.fillStyle = '#481b23';
      fctx.fillRect(50, 85, 28, 12);
      fctx.fillStyle = '#dfd8d4';
      fctx.fillRect(54, 86, 20, 2);
      fctx.fillStyle = '#9e5c5c';
      fctx.fillRect(49, 83, 30, 2);
      fctx.fillRect(51, 97, 26, 2);
    } else {
      fctx.fillStyle = '#481b23';
      fctx.fillRect(48, 83, 32, 16);
      fctx.fillStyle = '#dfd8d4';
      fctx.fillRect(52, 85, 24, 3);
      fctx.fillStyle = '#a3565e';
      fctx.fillRect(52, 94, 24, 4);
      fctx.fillStyle = '#9e5c5c';
      fctx.fillRect(48, 81, 32, 2);
      fctx.fillRect(50, 99, 28, 2);
    }

    faceTex.needsUpdate = true;
  };
  drawFace(0, false, 0);

  // Body hierarchy grounded cleanly at y = 0 (~1.68m total)
  const bodyPivot = new THREE.Group();
  group.add(bodyPivot);

  // Sculpted wide Y2K trousers & diamond-faceted legs + structured chunky boots
  const makeLeg = (xPos: number): THREE.Group => {
    const hip = new THREE.Group();
    hip.position.set(xPos, 0.88, 0);

    // Thigh -> angular knee -> flared wide Y2K calf -> ankle cuff
    const legGeo = track(
      buildLoftedGeometry(
        [
          { y: -0.76, rx: 0.088, rz: 0.095, oz: 0.01 }, // Wide boot hem cuff
          { y: -0.62, rx: 0.092, rz: 0.096, oz: 0.0 },  // Lower Y2K flare
          { y: -0.48, rx: 0.078, rz: 0.086, oz: -0.014, backScale: 1.18 }, // Calf volume
          { y: -0.36, rx: 0.068, rz: 0.074, oz: 0.012, frontScale: 1.15 }, // Angular knee
          { y: -0.18, rx: 0.084, rz: 0.086, oz: 0.0, frontScale: 1.05 },   // Sculpted thigh
          { y: 0.04, rx: 0.092, rz: 0.095, oz: 0.0 },   // Hip socket overlap
        ],
        8,
      ),
    );
    const leg = new THREE.Mesh(legGeo, trouserMat);
    leg.castShadow = true;
    leg.receiveShadow = true;
    hip.add(leg);

    // Structured chunky PS1 boot (lofted instep + flat ground sole at y = -0.88)
    const bootGeo = track(
      buildLoftedGeometry(
        [
          { y: -0.88, rx: 0.066, rz: 0.118, oz: 0.045, frontScale: 1.08 },
          { y: -0.82, rx: 0.062, rz: 0.112, oz: 0.042, frontTaperX: 0.12 },
          { y: -0.75, rx: 0.056, rz: 0.072, oz: 0.008 },
          { y: -0.69, rx: 0.058, rz: 0.066, oz: 0.0 },
        ],
        8,
      ),
    );
    const boot = new THREE.Mesh(bootGeo, bootMat);
    boot.castShadow = true;
    boot.receiveShadow = true;
    hip.add(boot);

    return hip;
  };
  bodyPivot.add(makeLeg(-0.098));
  bodyPivot.add(makeLeg(0.098));

  // Sculpted feminine pelvis / hip flare (seamlessly overlaps thigh sockets & waist)
  const pelvisGeo = track(
    buildLoftedGeometry(
      [
        { y: 0.80, rx: 0.155, rz: 0.105, backScale: 1.15 },
        { y: 0.87, rx: 0.172, rz: 0.114, backScale: 1.24, frontScale: 0.96 }, // Hip flare
        { y: 0.95, rx: 0.146, rz: 0.098, backScale: 1.12 },
        { y: 1.01, rx: 0.122, rz: 0.088 }, // Narrow waist transition
      ],
      8,
    ),
  );
  const pelvis = new THREE.Mesh(pelvisGeo, trouserMat);
  pelvis.castShadow = true;
  pelvis.receiveShadow = true;
  bodyPivot.add(pelvis);

  // Articulated Upper Body (narrow waist -> contoured ribcage & bust -> graceful sloped shoulders)
  const torsoPivot = new THREE.Group();
  torsoPivot.position.set(0, 0.98, 0);
  bodyPivot.add(torsoPivot);

  const torsoGeo = track(
    buildLoftedGeometry(
      [
        { y: -0.02, rx: 0.124, rz: 0.088 }, // Cropped waist overlap
        { y: 0.08, rx: 0.128, rz: 0.094, frontScale: 1.06 }, // Lower ribcage
        { y: 0.19, rx: 0.156, rz: 0.112, frontScale: 1.26, backScale: 0.96 }, // Contoured bust
        { y: 0.29, rx: 0.168, rz: 0.102, frontScale: 1.12, backScale: 1.0 }, // Upper chest
        { y: 0.36, rx: 0.176, rz: 0.092, frontScale: 0.94 }, // Graceful sloped shoulders
        { y: 0.41, rx: 0.082, rz: 0.068 }, // Clavicle-to-neck transition
      ],
      10,
    ),
  );
  const torso = new THREE.Mesh(torsoGeo, jacketMat);
  torso.castShadow = true;
  torso.receiveShadow = true;
  torsoPivot.add(torso);

  // Structured open Y2K high collar framing neck
  const collarGeo = track(
    buildLoftedGeometry(
      [
        { y: 0.36, rx: 0.088, rz: 0.078, oz: -0.008 },
        { y: 0.44, rx: 0.098, rz: 0.086, oz: -0.012 },
      ],
      8,
      false,
      false,
    ),
  );
  const collarMat = track(
    createPs1Material({ color: 0x2a2832, side: THREE.DoubleSide }),
  );
  const collar = new THREE.Mesh(collarGeo, collarMat);
  torsoPivot.add(collar);

  // Delicate silver Y2K zipper / chain pendant accent contoured cleanly in front of bust
  const zipGeo = track(new THREE.BoxGeometry(0.015, 0.32, 0.012));
  const pendantGeo = track(new THREE.OctahedronGeometry(0.02, 0));
  const zipLine = new THREE.Mesh(zipGeo, silverMat);
  zipLine.position.set(0, 0.21, 0.146);
  zipLine.rotation.x = 0.09;
  torsoPivot.add(zipLine);
  const pendant = new THREE.Mesh(pendantGeo, silverMat);
  pendant.position.set(0, 0.295, 0.155);
  torsoPivot.add(pendant);

  // Delicate waist belt buckle
  const beltGeo = track(
    buildLoftedGeometry(
      [
        { y: -0.015, rx: 0.131, rz: 0.093 },
        { y: 0.025, rx: 0.132, rz: 0.095 },
      ],
      8,
      false,
      false,
    ),
  );
  const beltMat = track(createPs1Material({ color: 0x100e13 }));
  torsoPivot.add(new THREE.Mesh(beltGeo, beltMat));
  const buckle = new THREE.Mesh(track(new THREE.BoxGeometry(0.036, 0.032, 0.018)), silverMat);
  buckle.position.set(0, 0.005, 0.096);
  torsoPivot.add(buckle);

  // Articulated slender tapered arms with rounded deltoid caps & zero hip clipping
  const makeArm = (side: -1 | 1): { shoulder: THREE.Group; elbow: THREE.Group } => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.168, 0.335, 0);
    torsoPivot.add(shoulder);

    const upperGeo = track(
      buildLoftedGeometry(
        [
          { y: -0.23, rx: 0.036, rz: 0.039 },
          { y: -0.11, rx: 0.044, rz: 0.046 },
          { y: -0.01, rx: 0.05, rz: 0.052 },
          { y: 0.032, rx: 0.036, rz: 0.038, ox: -side * 0.01 },
          { y: 0.05, rx: 0.018, rz: 0.02, ox: -side * 0.016 },
        ],
        8,
      ),
    );
    const upper = new THREE.Mesh(upperGeo, jacketMat);
    upper.castShadow = true;
    shoulder.add(upper);

    const elbow = new THREE.Group();
    elbow.position.set(0, -0.22, 0);
    shoulder.add(elbow);

    const foreGeo = track(
      buildLoftedGeometry(
        [
          { y: -0.21, rx: 0.032, rz: 0.034 },
          { y: -0.1, rx: 0.04, rz: 0.042 },
          { y: 0.02, rx: 0.042, rz: 0.044 },
        ],
        8,
      ),
    );
    const fore = new THREE.Mesh(foreGeo, jacketMat);
    fore.castShadow = true;
    elbow.add(fore);

    // Stylized low-poly hand with subtle thumb silhouette
    const handGeo = track(
      buildLoftedGeometry(
        [
          { y: -0.088, rx: 0.022, rz: 0.015 },
          { y: -0.045, rx: 0.03, rz: 0.02 },
          { y: 0.0, rx: 0.026, rz: 0.018 },
        ],
        6,
      ),
    );
    const hand = new THREE.Mesh(handGeo, skinMat);
    hand.position.y = -0.205;
    elbow.add(hand);

    const thumb = new THREE.Mesh(track(new THREE.BoxGeometry(0.016, 0.032, 0.014)), skinMat);
    thumb.position.set(-side * 0.028, -0.23, 0.008);
    thumb.rotation.z = side * 0.5;
    elbow.add(thumb);

    return { shoulder, elbow };
  };
  const leftArm = makeArm(-1);
  const rightArm = makeArm(1);

  // Graceful lofted neck & sculpted feminine head
  const neckGeo = track(
    buildLoftedGeometry(
      [
        { y: 0.39, rx: 0.048, rz: 0.046 },
        { y: 0.45, rx: 0.041, rz: 0.04 },
        { y: 0.51, rx: 0.043, rz: 0.042 },
      ],
      8,
    ),
  );
  const neck = new THREE.Mesh(neckGeo, skinMat);
  torsoPivot.add(neck);

  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.585, 0.012);
  torsoPivot.add(headPivot);

  const headGeo = track(remapHeadFaceUvs(buildSculptedHeadGeometry('female')));
  const headMesh = new THREE.Mesh(headGeo, faceMat);
  headMesh.castShadow = true;
  headPivot.add(headMesh);

  // Layered spiky Y2K dark hair shell + framing cheek locks (NO bulky cube helmet)
  const hairCapGeo = track(
    buildLoftedGeometry(
      [
        { y: -0.02, rx: 0.112, rz: 0.105, oz: -0.032, frontScale: 0.58, backScale: 1.18 },
        { y: 0.05, rx: 0.118, rz: 0.12, oz: -0.02, frontScale: 0.85, backScale: 1.18 },
        { y: 0.115, rx: 0.114, rz: 0.126, oz: -0.012, frontScale: 1.0, backScale: 1.15 },
        { y: 0.158, rx: 0.078, rz: 0.095, oz: -0.012 },
        { y: 0.175, rx: 0.022, rz: 0.03, oz: -0.015 },
      ],
      10,
    ),
  );
  const hairCap = new THREE.Mesh(hairCapGeo, hairMat);
  headPivot.add(hairCap);

  // Angular tapered hair lock chunks framing face & back nape
  const lockGeo = track(new THREE.ConeGeometry(0.048, 0.19, 4));
  const addLock = (
    x: number,
    y: number,
    z: number,
    rx: number,
    ry: number,
    rz: number,
    sx = 1,
    sy = 1,
    sz = 0.65,
  ): void => {
    const m = new THREE.Mesh(lockGeo, hairMat);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    m.scale.set(sx, sy, sz);
    headPivot.add(m);
  };

  // Sleek layered crown wisps & back hair (authentic Y2K silhouette, never cartoonish)
  addLock(-0.075, 0.162, -0.03, -0.42, 0.25, 0.65, 0.92, 0.56, 0.62);
  addLock(0.025, 0.172, -0.025, -0.35, -0.1, -0.32, 0.96, 0.58, 0.62);
  addLock(0.088, 0.156, -0.04, -0.46, -0.22, -0.72, 0.85, 0.54, 0.6);
  addLock(-0.06, -0.04, -0.115, 2.9, 0.1, 0.22, 1.25, 1.25, 0.68);
  addLock(0.05, -0.05, -0.118, 2.92, -0.1, -0.18, 1.25, 1.32, 0.68);

  // Asymmetric bangs kept cleanly above brow line
  addLock(-0.055, 0.105, 0.108, 2.55, 0.2, 0.34, 0.88, 0.62, 0.45);
  addLock(0.028, 0.112, 0.114, 2.62, -0.1, -0.28, 0.85, 0.58, 0.45);
  addLock(0.078, 0.098, 0.102, 2.52, -0.2, -0.38, 0.78, 0.66, 0.45);

  // Long swept cheek-framing side locks
  addLock(-0.106, -0.025, 0.045, 2.98, 0.22, 0.14, 0.72, 1.22, 0.52);
  addLock(0.106, -0.03, 0.042, 2.96, -0.22, -0.16, 0.72, 1.28, 0.52);

  let currentMouthFrame = 0;
  let currentBrowTilt = 0;
  let currentTimeSec = 0;
  const worldLook = new THREE.Vector3();
  const invQuat = new THREE.Quaternion();

  const updateFace = (): void => {
    const blinkCycle = currentTimeSec % 3.6;
    const blinking = blinkCycle > 3.38 && blinkCycle < 3.5;
    drawFace(currentMouthFrame, blinking, currentBrowTilt);
  };

  const setPose = (pose: PoseName, blendProgress = 1, prevPose: PoseName = pose, timeSec = 0): void => {
    currentTimeSec = timeSec;
    const from = POSES[prevPose] ?? POSES.idle;
    const to = POSES[pose] ?? POSES.idle;
    const t = Math.max(0, Math.min(1, blendProgress));

    bodyPivot.position.y = Math.sin(timeSec * 2.05) * 0.008;
    torsoPivot.rotation.set(
      lerp(from.torsoX, to.torsoX, t) + Math.sin(timeSec * 1.2) * 0.01,
      lerp(from.torsoY, to.torsoY, t),
      lerp(from.torsoZ, to.torsoZ, t),
    );
    leftArm.shoulder.rotation.set(
      lerp(from.lShoulderX, to.lShoulderX, t),
      0,
      lerp(from.lShoulderZ, to.lShoulderZ, t) + Math.sin(timeSec * 1.7) * 0.02,
    );
    leftArm.elbow.rotation.x = lerp(from.lElbowX, to.lElbowX, t);

    rightArm.shoulder.rotation.set(
      lerp(from.rShoulderX, to.rShoulderX, t),
      0,
      lerp(from.rShoulderZ, to.rShoulderZ, t) - Math.sin(timeSec * 1.7 + 0.5) * 0.02,
    );
    rightArm.elbow.rotation.x = lerp(from.rElbowX, to.rElbowX, t);

    headPivot.rotation.x = lerp(from.headX, to.headX, t) + Math.sin(timeSec * 1.1) * 0.012;
    headPivot.rotation.z = lerp(from.headZ, to.headZ, t);

    currentBrowTilt = pose === 'surprised' || pose === 'excited' ? 1 : pose === 'thinking' ? -1 : 0;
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
    headPivot.rotation.y = Math.max(-0.36, Math.min(0.36, yaw * 0.45));
  };

  return {
    group,
    setPose,
    setMouthOpen,
    lookAt,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}
