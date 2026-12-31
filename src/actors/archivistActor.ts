import * as THREE from 'three';
import { attachInkOutline, createPs1Material } from '../engine/ps1Materials.ts';
import type { PoseName } from '../engine/timeline.ts';
import type { Ps1ActorRig } from './actorRig.ts';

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

/**
 * Constrained pose library designed for 9:16 vertical framing (zero torso or edge clipping).
 */
const POSES: Record<PoseName, PoseAngles> = {
  idle: {
    torsoX: 0.02,
    torsoY: 0,
    torsoZ: 0,
    headX: 0.02,
    headZ: 0,
    lShoulderX: 0.08,
    lShoulderZ: 0.14,
    lElbowX: -0.22,
    rShoulderX: 0.08,
    rShoulderZ: -0.14,
    rElbowX: -0.22,
  },
  explain: {
    torsoX: 0.05,
    torsoY: 0.08,
    torsoZ: 0,
    headX: -0.02,
    headZ: 0.04,
    lShoulderX: -0.46,
    lShoulderZ: 0.22,
    lElbowX: -0.68,
    rShoulderX: -0.72,
    rShoulderZ: -0.22,
    rElbowX: -0.82,
  },
  point: {
    torsoX: 0.04,
    torsoY: 0.18,
    torsoZ: -0.03,
    headX: -0.03,
    headZ: -0.04,
    lShoulderX: 0.12,
    lShoulderZ: 0.18,
    lElbowX: -0.32,
    rShoulderX: -1.18,
    rShoulderZ: -0.28,
    rElbowX: -0.22,
  },
  thinking: {
    torsoX: 0.06,
    torsoY: -0.06,
    torsoZ: 0.03,
    headX: 0.08,
    headZ: 0.09,
    lShoulderX: -0.24,
    lShoulderZ: 0.18,
    lElbowX: -0.92,
    rShoulderX: -0.92,
    rShoulderZ: 0.22,
    rElbowX: -1.48,
  },
  surprised: {
    torsoX: -0.06,
    torsoY: 0,
    torsoZ: 0,
    headX: -0.08,
    headZ: -0.02,
    lShoulderX: -0.58,
    lShoulderZ: 0.34,
    lElbowX: -0.98,
    rShoulderX: -0.58,
    rShoulderZ: -0.34,
    rElbowX: -0.98,
  },
  excited: {
    torsoX: 0.04,
    torsoY: 0.06,
    torsoZ: 0,
    headX: -0.05,
    headZ: 0.05,
    lShoulderX: -1.05,
    lShoulderZ: 0.32,
    lElbowX: -0.62,
    rShoulderX: -1.12,
    rShoulderZ: -0.32,
    rElbowX: -0.58,
  },
};

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Generates an angular faceted head geometry with a flat UV-mapped front face and tapered chin.
 */
function createAngularHeadGeometry(): THREE.BoxGeometry {
  const geo = new THREE.BoxGeometry(0.32, 0.35, 0.28, 2, 2, 1);
  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    // Taper lower jaw for sharp PS1/Y2K gothic silhouette
    if (y < -0.06) {
      x *= 0.72;
      if (z > 0) z *= 0.92;
      else z *= 0.78;
    }
    // Slight crown taper
    if (y > 0.12) {
      x *= 0.92;
      z *= 0.92;
    }
    // Subtle cheek taper at edges
    if (Math.abs(x) > 0.12 && z < 0) {
      z *= 0.9;
    }
    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Creates a tapered trouser leg segment with diamond-like PS1 knee facets.
 */
function createLegGeometry(topR: number, midR: number, botR: number, h: number): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(topR, botR, h, 4, 2);
  geo.rotateY(Math.PI * 0.25);
  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    if (Math.abs(y) < h * 0.12) {
      const scale = midR / ((topR + botR) * 0.5);
      pos.setX(i, pos.getX(i) * scale);
      pos.setZ(i, pos.getZ(i) * scale);
    }
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Creates the original Y2K / PS1 / RE4 gothic Archivist mascot implementing Ps1ActorRig.
 */
export function createArchivistActor(): Ps1ActorRig {
  const group = new THREE.Group();
  group.name = 'archivist_actor';

  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const addOutlinedMesh = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    thickness = 0.014,
    outlineColor = 0x08060a,
    castShadow = true,
  ): THREE.Mesh => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    if (thickness > 0) {
      const outline = attachInkOutline(mesh, thickness, [135, 240], outlineColor);
      track(outline.material);
    }
    return mesh;
  };

  // Cohesive high-contrast gothic palette (charcoal-black reads facets under key+rim light)
  const skinMat = track(createPs1Material({ color: 0xcfcacd, emissive: 0x2a252c, emissiveIntensity: 0.16 }));
  const jacketMat = track(createPs1Material({ color: 0x24202c, emissive: 0x0b0810, emissiveIntensity: 0.16 }));
  const jacketTrimMat = track(createPs1Material({ color: 0xa6a0a9, emissive: 0x1f1a22, emissiveIntensity: 0.12 }));
  const trouserMat = track(createPs1Material({ color: 0x1c1824, emissive: 0x08060c, emissiveIntensity: 0.12 }));
  const bootMat = track(createPs1Material({ color: 0x14111a, emissive: 0x060409, emissiveIntensity: 0.12 }));
  const soleMat = track(createPs1Material({ color: 0x7a747e }));
  const hairMat = track(createPs1Material({ color: 0x18141f, emissive: 0x08050d, emissiveIntensity: 0.14 }));
  const accentMat = track(createPs1Material({ color: 0xa02d46, emissive: 0x330812, emissiveIntensity: 0.22 }));

  // Expressive 64x64 procedural pixel-art face canvas
  const faceCanvas = document.createElement('canvas');
  faceCanvas.width = 64;
  faceCanvas.height = 64;
  const fctx = faceCanvas.getContext('2d');
  if (!fctx) throw new Error('Failed to acquire 2D canvas for Archivist face');
  fctx.imageSmoothingEnabled = false;

  const faceTex = track(new THREE.CanvasTexture(faceCanvas));
  faceTex.magFilter = THREE.NearestFilter;
  faceTex.minFilter = THREE.NearestFilter;
  faceTex.generateMipmaps = false;
  faceTex.wrapS = THREE.ClampToEdgeWrapping;
  faceTex.wrapT = THREE.ClampToEdgeWrapping;
  faceTex.colorSpace = THREE.SRGBColorSpace;

  const faceMat = track(createPs1Material({ map: faceTex, emissive: 0x1d1a20, emissiveIntensity: 0.22 }));

  let lastFaceKey = '';
  const drawFace = (mouthFrame: number, blinking: boolean, browTilt: number): void => {
    const key = `${mouthFrame}|${blinking ? 1 : 0}|${browTilt}`;
    if (key === lastFaceKey) return;
    lastFaceKey = key;

    // Pale light-grey skin base
    fctx.fillStyle = '#c9c6c8';
    fctx.fillRect(0, 0, 64, 64);

    // Subtle gothic forehead & jaw side shading
    fctx.fillStyle = '#b4afb4';
    fctx.fillRect(0, 0, 64, 8);
    fctx.fillRect(0, 0, 5, 64);
    fctx.fillRect(59, 0, 5, 64);
    fctx.fillRect(10, 56, 44, 8);

    // Under-eye cool shadow
    fctx.fillStyle = '#9f969e';
    fctx.fillRect(13, 33, 13, 3);
    fctx.fillRect(38, 33, 13, 3);

    // Eyebrows (subtle mood tilt)
    fctx.fillStyle = '#110f16';
    if (browTilt > 0) {
      // Surprised / raised
      fctx.fillRect(13, 17, 12, 2);
      fctx.fillRect(39, 17, 12, 2);
    } else if (browTilt < 0) {
      // Focused / angled
      fctx.fillRect(13, 19, 8, 2);
      fctx.fillRect(21, 21, 5, 2);
      fctx.fillRect(43, 19, 8, 2);
      fctx.fillRect(38, 21, 5, 2);
    } else {
      fctx.fillRect(13, 19, 12, 2);
      fctx.fillRect(39, 19, 12, 2);
    }

    // Eyes
    if (blinking) {
      fctx.fillStyle = '#110f16';
      fctx.fillRect(13, 28, 13, 3);
      fctx.fillRect(38, 28, 13, 3);
      fctx.fillStyle = '#736a73';
      fctx.fillRect(14, 31, 11, 1);
      fctx.fillRect(39, 31, 11, 1);
    } else {
      // Sclera
      fctx.fillStyle = '#ece9eb';
      fctx.fillRect(14, 24, 11, 9);
      fctx.fillRect(39, 24, 11, 9);
      // Heavy gothic upper lash
      fctx.fillStyle = '#0d0a10';
      fctx.fillRect(12, 23, 14, 3);
      fctx.fillRect(38, 23, 14, 3);
      fctx.fillRect(12, 25, 2, 2);
      fctx.fillRect(50, 25, 2, 2);
      // Sharp iris & pupil
      fctx.fillStyle = '#2d2433';
      fctx.fillRect(17, 25, 6, 7);
      fctx.fillRect(41, 25, 6, 7);
      fctx.fillStyle = '#0b080e';
      fctx.fillRect(19, 26, 3, 5);
      fctx.fillRect(43, 26, 3, 5);
      // Crisp catchlight
      fctx.fillStyle = '#ffffff';
      fctx.fillRect(18, 25, 2, 2);
      fctx.fillRect(42, 25, 2, 2);
      // Subtle lower lid
      fctx.fillStyle = '#5a5059';
      fctx.fillRect(15, 32, 9, 1);
      fctx.fillRect(40, 32, 9, 1);
    }

    // Tiny angular pixel nose
    fctx.fillStyle = '#9c949c';
    fctx.fillRect(31, 33, 2, 6);
    fctx.fillStyle = '#7e767f';
    fctx.fillRect(30, 39, 4, 1);

    // Delicate freckles on cheeks
    fctx.fillStyle = '#8b7f88';
    fctx.fillRect(14, 37, 1, 1);
    fctx.fillRect(18, 39, 1, 1);
    fctx.fillRect(12, 40, 1, 1);
    fctx.fillRect(49, 37, 1, 1);
    fctx.fillRect(45, 39, 1, 1);
    fctx.fillRect(51, 40, 1, 1);

    // 4 crisp lip-sync mouth shapes
    fctx.fillStyle = '#2a161d';
    if (mouthFrame === 0) {
      // Closed subtle smirk/neutral line
      fctx.fillRect(26, 46, 12, 2);
      fctx.fillStyle = '#8d7f86';
      fctx.fillRect(27, 48, 10, 1);
    } else if (mouthFrame === 1) {
      // Slight open
      fctx.fillRect(27, 45, 10, 4);
      fctx.fillStyle = '#6f2233';
      fctx.fillRect(28, 46, 8, 2);
    } else if (mouthFrame === 2) {
      // Medium open speaking
      fctx.fillRect(26, 44, 12, 6);
      fctx.fillStyle = '#7a2236';
      fctx.fillRect(27, 46, 10, 3);
      fctx.fillStyle = '#e8e2e6';
      fctx.fillRect(28, 45, 8, 1);
    } else {
      // Wide open accent syllable
      fctx.fillRect(25, 43, 14, 8);
      fctx.fillStyle = '#8a243b';
      fctx.fillRect(26, 46, 12, 4);
      fctx.fillStyle = '#e8e2e6';
      fctx.fillRect(27, 44, 10, 2);
    }

    faceTex.needsUpdate = true;
  };
  drawFace(0, false, 0);

  // Body hierarchy
  const bodyPivot = new THREE.Group();
  group.add(bodyPivot);

  // Legs & chunky PS1 boots (feet grounded cleanly at y = 0)
  const makeLeg = (xPos: number): THREE.Group => {
    const hip = new THREE.Group();
    hip.position.set(xPos, 0.78, 0);

    const thighGeo = track(createLegGeometry(0.11, 0.095, 0.072, 0.36));
    const thigh = addOutlinedMesh(thighGeo, trouserMat, 0.013);
    thigh.position.y = -0.18;
    hip.add(thigh);

    const kneeGeo = track(new THREE.OctahedronGeometry(0.056, 0));
    const knee = addOutlinedMesh(kneeGeo, jacketTrimMat, 0.008);
    knee.scale.set(1.0, 0.9, 0.75);
    knee.position.set(0, -0.35, 0.048);
    hip.add(knee);

    const shinGeo = track(createLegGeometry(0.074, 0.088, 0.076, 0.32));
    const shin = addOutlinedMesh(shinGeo, trouserMat, 0.013);
    shin.position.y = -0.5;
    hip.add(shin);

    // Chunky square PS1 boot
    const bootGeo = track(new THREE.BoxGeometry(0.15, 0.13, 0.24));
    const boot = addOutlinedMesh(bootGeo, bootMat, 0.012);
    boot.position.set(0, -0.71, 0.045);
    hip.add(boot);

    const soleGeo = track(new THREE.BoxGeometry(0.16, 0.036, 0.255));
    const sole = addOutlinedMesh(soleGeo, soleMat, 0.008);
    sole.position.set(0, -0.762, 0.048);
    hip.add(sole);

    return hip;
  };

  bodyPivot.add(makeLeg(-0.115));
  bodyPivot.add(makeLeg(0.115));

  // Pelvis / narrow stylized waist
  const pelvisGeo = track(new THREE.CylinderGeometry(0.145, 0.175, 0.14, 6));
  const pelvis = addOutlinedMesh(pelvisGeo, trouserMat, 0.013);
  pelvis.position.set(0, 0.81, 0);
  bodyPivot.add(pelvis);

  // Articulated Torso (high-collar short RE4/Y2K jacket)
  const torsoPivot = new THREE.Group();
  torsoPivot.position.set(0, 0.88, 0);
  bodyPivot.add(torsoPivot);

  const waistBeltGeo = track(new THREE.BoxGeometry(0.31, 0.055, 0.21));
  const waistBelt = addOutlinedMesh(waistBeltGeo, soleMat, 0.008);
  waistBelt.position.set(0, 0.02, 0);
  torsoPivot.add(waistBelt);

  const buckleGeo = track(new THREE.BoxGeometry(0.06, 0.06, 0.04));
  const buckle = addOutlinedMesh(buckleGeo, accentMat, 0.006);
  buckle.position.set(0, 0.02, 0.105);
  torsoPivot.add(buckle);

  const chestGeo = track(new THREE.CylinderGeometry(0.215, 0.155, 0.42, 6));
  const chest = addOutlinedMesh(chestGeo, jacketMat, 0.015);
  chest.scale.set(1.08, 1.0, 0.72);
  chest.position.set(0, 0.24, 0);
  torsoPivot.add(chest);

  // Pale-grey zipper & structured lapels
  const zipGeo = track(new THREE.BoxGeometry(0.032, 0.36, 0.035));
  const zip = addOutlinedMesh(zipGeo, jacketTrimMat, 0.004, 0x08060a, false);
  zip.position.set(0, 0.24, 0.145);
  torsoPivot.add(zip);

  const lapelGeo = track(new THREE.BoxGeometry(0.08, 0.18, 0.05));
  const leftLapel = addOutlinedMesh(lapelGeo, jacketTrimMat, 0.005, 0x08060a, false);
  leftLapel.position.set(-0.075, 0.35, 0.13);
  leftLapel.rotation.z = -0.32;
  torsoPivot.add(leftLapel);

  const rightLapel = addOutlinedMesh(lapelGeo, jacketTrimMat, 0.005, 0x08060a, false);
  rightLapel.position.set(0.075, 0.35, 0.13);
  rightLapel.rotation.z = 0.32;
  torsoPivot.add(rightLapel);

  // High structured collar framing neck
  const collarGeo = track(new THREE.CylinderGeometry(0.145, 0.165, 0.13, 6, 1, false, Math.PI * 0.22, Math.PI * 1.56));
  const collar = addOutlinedMesh(collarGeo, jacketMat, 0.011);
  collar.rotation.y = Math.PI;
  collar.position.set(0, 0.48, -0.01);
  torsoPivot.add(collar);

  const collarAccentGeo = track(new THREE.BoxGeometry(0.09, 0.035, 0.04));
  const collarPin = addOutlinedMesh(collarAccentGeo, accentMat, 0.005, 0x08060a, false);
  collarPin.position.set(-0.09, 0.44, 0.125);
  torsoPivot.add(collarPin);

  // Shoulder pads for crisp Y2K/RE4 silhouette
  const padGeo = track(new THREE.BoxGeometry(0.14, 0.075, 0.18));
  const lPad = addOutlinedMesh(padGeo, jacketMat, 0.011);
  lPad.position.set(-0.23, 0.42, 0);
  lPad.rotation.z = 0.16;
  torsoPivot.add(lPad);

  const rPad = addOutlinedMesh(padGeo, jacketMat, 0.011);
  rPad.position.set(0.23, 0.42, 0);
  rPad.rotation.z = -0.16;
  torsoPivot.add(rPad);

  // Articulated Arms (shoulders -> elbows -> tapered forearms -> pale flat hands)
  const makeArm = (side: -1 | 1): { shoulder: THREE.Group; elbow: THREE.Group } => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.255, 0.39, 0);
    torsoPivot.add(shoulder);

    const upperGeo = track(new THREE.CylinderGeometry(0.068, 0.056, 0.25, 5));
    const upper = addOutlinedMesh(upperGeo, jacketMat, 0.011);
    upper.position.y = -0.115;
    shoulder.add(upper);

    const elbow = new THREE.Group();
    elbow.position.set(0, -0.24, 0);
    shoulder.add(elbow);

    const foreGeo = track(new THREE.CylinderGeometry(0.056, 0.042, 0.23, 5));
    const fore = addOutlinedMesh(foreGeo, jacketMat, 0.011);
    fore.position.y = -0.11;
    elbow.add(fore);

    const cuffGeo = track(new THREE.CylinderGeometry(0.05, 0.048, 0.036, 5));
    const cuff = addOutlinedMesh(cuffGeo, jacketTrimMat, 0.006);
    cuff.position.y = -0.215;
    elbow.add(cuff);

    const handGeo = track(new THREE.BoxGeometry(0.068, 0.088, 0.044));
    const hand = addOutlinedMesh(handGeo, skinMat, 0.009);
    hand.position.y = -0.265;
    elbow.add(hand);

    return { shoulder, elbow };
  };

  const leftArm = makeArm(-1);
  const rightArm = makeArm(1);

  // Neck & Head Pivot
  const neckGeo = track(new THREE.CylinderGeometry(0.052, 0.062, 0.11, 5));
  const neck = addOutlinedMesh(neckGeo, skinMat, 0.009);
  neck.position.set(0, 0.5, 0);
  torsoPivot.add(neck);

  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.67, 0.01);
  torsoPivot.add(headPivot);

  const headGeo = track(createAngularHeadGeometry());
  const headMats = [skinMat, skinMat, hairMat, skinMat, faceMat, hairMat];
  const headMesh = addOutlinedMesh(headGeo, headMats as unknown as THREE.Material, 0.015);
  headPivot.add(headMesh);

  // Asymmetric spiky/angular jet-black hair cap & side locks
  const crownGeo = track(new THREE.BoxGeometry(0.355, 0.13, 0.32));
  const crown = addOutlinedMesh(crownGeo, hairMat, 0.014);
  crown.position.set(0, 0.145, -0.02);
  headPivot.add(crown);

  const backHairGeo = track(new THREE.BoxGeometry(0.34, 0.3, 0.14));
  const backHair = addOutlinedMesh(backHairGeo, hairMat, 0.014);
  backHair.position.set(0, 0.01, -0.115);
  headPivot.add(backHair);

  const spikeGeo = track(new THREE.ConeGeometry(0.072, 0.22, 4));
  const addHairSpike = (
    x: number,
    y: number,
    z: number,
    rx: number,
    ry: number,
    rz: number,
    sx = 1,
    sy = 1,
    sz = 1,
  ): void => {
    const spike = addOutlinedMesh(spikeGeo, hairMat, 0.01);
    spike.position.set(x, y, z);
    spike.rotation.set(rx, ry, rz);
    spike.scale.set(sx, sy, sz);
    headPivot.add(spike);
  };

  // Crown spikes
  addHairSpike(-0.11, 0.24, 0.02, 0.25, 0.2, 0.45, 1.0, 0.9, 0.8);
  addHairSpike(0.02, 0.26, 0.01, 0.12, 0.0, -0.18, 1.15, 0.95, 0.85);
  addHairSpike(0.14, 0.22, -0.01, 0.22, -0.3, -0.58, 0.95, 0.9, 0.78);

  // Asymmetric front bangs (framed above eyes so face stays crystal clear)
  addHairSpike(-0.09, 0.12, 0.148, 2.75, 0.12, 0.24, 0.95, 0.72, 0.48);
  addHairSpike(0.03, 0.135, 0.152, 2.82, 0.0, -0.32, 0.85, 0.65, 0.45);
  addHairSpike(0.12, 0.115, 0.144, 2.68, -0.1, -0.18, 0.92, 0.82, 0.46);

  // Swept side locks framing cheekbones
  addHairSpike(-0.175, -0.01, 0.06, 2.98, 0.15, 0.14, 0.78, 1.15, 0.58);
  addHairSpike(0.175, -0.02, 0.055, 2.96, -0.15, -0.16, 0.78, 1.22, 0.58);

  let currentMouthFrame = 0;
  let currentBrowTilt = 0;
  let currentTimeSec = 0;
  const worldLook = new THREE.Vector3();
  const invQuat = new THREE.Quaternion();

  const updateFaceCanvas = (): void => {
    // Deterministic blink cycle every ~3.4s for ~0.13s
    const blinkCycle = currentTimeSec % 3.4;
    const blinking = blinkCycle > 3.16 && blinkCycle < 3.29;
    drawFace(currentMouthFrame, blinking, currentBrowTilt);
  };

  const setPose = (pose: PoseName, blendProgress = 1, prevPose: PoseName = pose, timeSec = 0): void => {
    currentTimeSec = timeSec;
    const from = POSES[prevPose] ?? POSES.idle;
    const to = POSES[pose] ?? POSES.idle;
    const t = Math.max(0, Math.min(1, blendProgress));

    // Subtle deterministic breathing
    const breath = Math.sin(timeSec * 2.15) * 0.012;
    bodyPivot.position.y = breath;
    torsoPivot.rotation.set(
      lerp(from.torsoX, to.torsoX, t) + Math.sin(timeSec * 1.4) * 0.012,
      lerp(from.torsoY, to.torsoY, t),
      lerp(from.torsoZ, to.torsoZ, t),
    );

    leftArm.shoulder.rotation.set(
      lerp(from.lShoulderX, to.lShoulderX, t),
      0,
      lerp(from.lShoulderZ, to.lShoulderZ, t) + Math.sin(timeSec * 1.9) * 0.025,
    );
    leftArm.elbow.rotation.x = lerp(from.lElbowX, to.lElbowX, t);

    rightArm.shoulder.rotation.set(
      lerp(from.rShoulderX, to.rShoulderX, t),
      0,
      lerp(from.rShoulderZ, to.rShoulderZ, t) - Math.sin(timeSec * 1.9 + 0.6) * 0.025,
    );
    rightArm.elbow.rotation.x = lerp(from.rElbowX, to.rElbowX, t);

    headPivot.rotation.x = lerp(from.headX, to.headX, t) + Math.sin(timeSec * 1.2) * 0.015;
    headPivot.rotation.z = lerp(from.headZ, to.headZ, t);

    currentBrowTilt = pose === 'surprised' || pose === 'excited' ? 1 : pose === 'thinking' ? -1 : 0;
    updateFaceCanvas();
  };

  const setMouthOpen = (amount: number): void => {
    const a = Math.max(0, Math.min(1, amount));
    currentMouthFrame = a > 0.72 ? 3 : a > 0.42 ? 2 : a > 0.14 ? 1 : 0;
    updateFaceCanvas();
  };

  const lookAt = (target: THREE.Vector3): void => {
    worldLook.copy(target);
    group.getWorldQuaternion(invQuat);
    const localTarget = worldLook.sub(group.position).applyQuaternion(invQuat.invert());
    const yaw = Math.atan2(localTarget.x, Math.max(0.4, localTarget.z));
    headPivot.rotation.y = Math.max(-0.38, Math.min(0.38, yaw * 0.48));
  };

  const dispose = (): void => {
    for (const d of disposables) d.dispose();
  };

  return { group, setPose, setMouthOpen, lookAt, dispose };
}
