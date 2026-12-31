import * as THREE from 'three';
import {
  attachInkOutline,
  createPs1CelMaterial,
  updateCelEnvironment,
} from '../engine/ps1Materials.ts';
import { computeWalkCycle, stepTimeFps } from './acting.ts';
import {
  buildLoftedGeometry,
  buildSculptedHeadGeometry,
  remapHeadFaceUvs,
} from './loftGeometry.ts';

export type NpcVariant =
  | 'prisoner'
  | 'gaul-spearman'
  | 'medieval-knight'
  | 'modern-agent'
  | 'engineer'
  | 'commander';

export type NpcAction =
  | 'idle'
  | 'walk'
  | 'sit'
  | 'sitByFire'
  | 'paceFire'
  | 'aim'
  | 'lungeStrike'
  | 'recoilBack'
  | 'smash'
  | 'handOverWater'
  | 'flipSwitch'
  | 'sinkIntoSoil'
  | 'ghostEcho';

export interface Ps1NpcRig {
  readonly group: THREE.Group;
  readonly weaponMount: THREE.Group;
  attachWeapon(weaponObj: THREE.Object3D): void;
  setAction(action: NpcAction, timeSec: number, progress?: number): void;
  setOpacity(opacity: number): void;
  setEnvironment(env: {
    fogColor?: THREE.ColorRepresentation;
    fogDensity?: number;
    warmLightPos?: [number, number, number];
    warmLightColor?: THREE.ColorRepresentation;
    warmLightIntensity?: number;
    bounceSkyColor?: THREE.ColorRepresentation;
    bounceGroundColor?: THREE.ColorRepresentation;
  }): void;
  dispose(): void;
}

const VARIANT_PALETTE: Record<
  NpcVariant,
  { tunic: number; tunicShadow: number; pants: number; boot: number; hair: number; skin: string; woad?: boolean; beard?: boolean }
> = {
  prisoner: { tunic: 0x6b6352, tunicShadow: 0x3b362d, pants: 0x39342b, boot: 0x221b15, hair: 0x261f19, skin: '#c8bfb8', woad: true, beard: true },
  'gaul-spearman': { tunic: 0x7d452e, tunicShadow: 0x452216, pants: 0x4d4736, boot: 0x251a12, hair: 0x4a3220, skin: '#c4a48e', woad: true, beard: true },
  'medieval-knight': { tunic: 0x6f757c, tunicShadow: 0x393e44, pants: 0x383d44, boot: 0x1e2024, hair: 0x28221e, skin: '#c4a691' },
  'modern-agent': { tunic: 0x343b34, tunicShadow: 0x1b1f1b, pants: 0x242825, boot: 0x111211, hair: 0x1a1918, skin: '#c1a18c' },
  engineer: { tunic: 0x566478, tunicShadow: 0x2c3440, pants: 0x2c3139, boot: 0x19191b, hair: 0x2c2420, skin: '#c4a48e' },
  commander: { tunic: 0x3c4237, tunicShadow: 0x1d211a, pants: 0x262922, boot: 0x141512, hair: 0x403e3b, skin: '#bfa18c', beard: true },
};

/**
 * Matching sculpted masculine PS1/PS2 NPC (~5.8 heads stylized, 1.78m tall):
 * Broader squared shoulders, structured chest, narrower hips, angular calves, sturdy boots,
 * stronger jaw & brow, blinking 64x64 pixel face, cel shading + subtle crisp ink outline,
 * and Sculta weapon mount!
 */
export function createPs1Npc(variant: NpcVariant, ghostMode = false): Ps1NpcRig {
  const group = new THREE.Group();
  group.name = `npc_${variant}`;
  const pal = VARIANT_PALETTE[variant];

  const disposables: Array<{ dispose: () => void }> = [];
  const celMats: THREE.ShaderMaterial[] = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const makeMat = (
    color: THREE.ColorRepresentation,
    shadowColor: THREE.ColorRepresentation,
    map?: THREE.Texture,
    edgeWear = 0.14,
  ): THREE.ShaderMaterial => {
    const m = track(
      createPs1CelMaterial({
        color,
        shadowColor,
        map,
        edgeWear,
        edgeWearColor: 0xbac0c8,
        cavityAo: 0.2,
        transparent: ghostMode,
        opacity: ghostMode ? 0.42 : 1,
      }),
    );
    celMats.push(m);
    return m;
  };

  // Blinking 64x64 masculine pixel face canvas
  const faceCanvas = document.createElement('canvas');
  faceCanvas.width = 64;
  faceCanvas.height = 64;
  const fctx = faceCanvas.getContext('2d')!;
  fctx.imageSmoothingEnabled = false;
  const faceTex = track(new THREE.CanvasTexture(faceCanvas));
  faceTex.magFilter = THREE.NearestFilter;
  faceTex.minFilter = THREE.NearestFilter;
  faceTex.generateMipmaps = false;
  faceTex.colorSpace = THREE.SRGBColorSpace;

  let lastBlink = -1;
  const drawFace = (blink: boolean): void => {
    const key = blink ? 1 : 0;
    if (key === lastBlink) return;
    lastBlink = key;

    fctx.fillStyle = pal.skin;
    fctx.fillRect(0, 0, 64, 64);

    // Subtle stern brow & jaw shadow
    fctx.fillStyle = 'rgba(20,16,18,0.16)';
    fctx.fillRect(0, 0, 64, 10);
    fctx.fillRect(6, 50, 52, 14);

    // Ancient blue woad stripes for Prisoner & Gaul
    if (pal.woad) {
      fctx.fillStyle = '#2d588a';
      fctx.fillRect(8, 32, 16, 4);
      fctx.fillRect(40, 32, 16, 4);
      fctx.fillRect(10, 38, 12, 3);
      fctx.fillRect(42, 38, 12, 3);
    }

    // Stronger masculine brows
    fctx.fillStyle = '#181312';
    fctx.fillRect(12, 18, 15, 4);
    fctx.fillRect(37, 18, 15, 4);

    if (blink) {
      fctx.fillStyle = '#161212';
      fctx.fillRect(15, 25, 10, 2);
      fctx.fillRect(39, 25, 10, 2);
    } else {
      fctx.fillStyle = '#e5e0d9';
      fctx.fillRect(15, 23, 9, 5);
      fctx.fillRect(40, 23, 9, 5);
      fctx.fillStyle = '#191614';
      fctx.fillRect(18, 23, 4, 5);
      fctx.fillRect(42, 23, 4, 5);
    }

    // Nose shadow
    fctx.fillStyle = 'rgba(70,48,40,0.38)';
    fctx.fillRect(30, 26, 4, 10);
    fctx.fillStyle = 'rgba(40,26,22,0.52)';
    fctx.fillRect(28, 36, 8, 2);

    if (pal.beard) {
      fctx.fillStyle = 'rgba(45,38,32,0.36)';
      fctx.fillRect(14, 42, 36, 15);
    }
    fctx.fillStyle = '#3d2420';
    fctx.fillRect(24, 45, 16, 2);
    faceTex.needsUpdate = true;
  };
  drawFace(false);

  const tunicMat = makeMat(pal.tunic, pal.tunicShadow);
  const pantsMat = makeMat(pal.pants, 0x161619);
  const skinMat = makeMat(pal.skin, 0x7d6c64);
  const hairMat = makeMat(pal.hair, 0x0b0a0c);
  const faceMat = makeMat(0xffffff, 0xbab4ae, faceTex, 0.08);
  const bootMat = makeMat(pal.boot, 0x09080a, undefined, 0.22);
  const metalMat = makeMat(0x889098, 0x3b4046, undefined, 0.34);

  const outlineMesh = (m: THREE.Mesh, t = 0.011): void => {
    if (ghostMode) return;
    const o = attachInkOutline(m, t, [135, 240], 0x0a080c);
    track(o.material);
  };

  const bodyPivot = new THREE.Group();
  group.add(bodyPivot);

  // Masculine angular calves & sturdy flat boots grounded at y = 0 (~1.78m total)
  const makeLeg = (xPos: number): THREE.Group => {
    const hip = new THREE.Group();
    hip.position.set(xPos, 0.90, 0);

    const legGeo = track(
      buildLoftedGeometry(
        [
          { y: -0.78, rx: 0.068, rz: 0.072 }, // Ankle
          { y: -0.54, rx: 0.086, rz: 0.090, oz: -0.01, backScale: 1.18 }, // Angular masculine calf
          { y: -0.37, rx: 0.078, rz: 0.084, oz: 0.012, frontScale: 1.16 }, // Knee
          { y: -0.16, rx: 0.098, rz: 0.102 },
          { y: 0.04, rx: 0.104, rz: 0.108 },
        ],
        8,
      ),
    );
    const leg = new THREE.Mesh(legGeo, pantsMat);
    leg.castShadow = !ghostMode;
    leg.receiveShadow = true;
    outlineMesh(leg, 0.011);
    hip.add(leg);

    const bootGeo = track(
      buildLoftedGeometry(
        [
          { y: -0.90, rx: 0.076, rz: 0.138, oz: 0.048 },
          { y: -0.82, rx: 0.070, rz: 0.128, oz: 0.042 },
          { y: -0.72, rx: 0.068, rz: 0.078, oz: 0.0 },
        ],
        8,
      ),
    );
    const boot = new THREE.Mesh(bootGeo, bootMat);
    boot.castShadow = !ghostMode;
    outlineMesh(boot, 0.01);
    hip.add(boot);

    return hip;
  };
  const leftLeg = makeLeg(-0.118);
  const rightLeg = makeLeg(0.118);
  bodyPivot.add(leftLeg, rightLeg);

  // Narrower structured masculine pelvis
  const pelvisGeo = track(
    buildLoftedGeometry(
      [
        { y: 0.82, rx: 0.156, rz: 0.108 },
        { y: 0.94, rx: 0.162, rz: 0.112 },
        { y: 1.02, rx: 0.152, rz: 0.105 },
      ],
      8,
    ),
  );
  const pelvis = new THREE.Mesh(pelvisGeo, pantsMat);
  outlineMesh(pelvis, 0.011);
  bodyPivot.add(pelvis);

  // Broad squared masculine torso
  const torsoPivot = new THREE.Group();
  torsoPivot.position.set(0, 1.0, 0);
  bodyPivot.add(torsoPivot);

  const torsoGeo = track(
    buildLoftedGeometry(
      [
        { y: -0.02, rx: 0.158, rz: 0.108 },
        { y: 0.15, rx: 0.188, rz: 0.124, frontScale: 1.08 },
        { y: 0.32, rx: 0.232, rz: 0.134, frontScale: 1.12 }, // Broad squared chest
        { y: 0.40, rx: 0.242, rz: 0.124 }, // Squared shoulders
        { y: 0.46, rx: 0.108, rz: 0.088 },
      ],
      8,
    ),
  );
  const torso = new THREE.Mesh(torsoGeo, tunicMat);
  torso.castShadow = !ghostMode;
  torso.receiveShadow = true;
  outlineMesh(torso, 0.012);
  torsoPivot.add(torso);

  if (variant === 'prisoner' || variant === 'gaul-spearman') {
    const skirtGeo = track(
      buildLoftedGeometry(
        [
          { y: -0.34, rx: 0.205, rz: 0.145 },
          { y: -0.1, rx: 0.178, rz: 0.124 },
          { y: 0.04, rx: 0.168, rz: 0.116 },
        ],
        8,
      ),
    );
    const skirt = new THREE.Mesh(skirtGeo, tunicMat);
    outlineMesh(skirt, 0.011);
    torsoPivot.add(skirt);
  }

  // Arms with rounded shoulder cap + flat gripping hand
  const makeArm = (side: -1 | 1): { shoulder: THREE.Group; elbow: THREE.Group } => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.228, 0.37, 0);
    torsoPivot.add(shoulder);

    const upperGeo = track(
      buildLoftedGeometry(
        [
          { y: -0.24, rx: 0.044, rz: 0.046 },
          { y: -0.11, rx: 0.056, rz: 0.058 },
          { y: -0.01, rx: 0.064, rz: 0.066 },
          { y: 0.04, rx: 0.036, rz: 0.038, ox: -side * 0.014 },
        ],
        8,
      ),
    );
    const upper = new THREE.Mesh(upperGeo, variant === 'prisoner' ? skinMat : tunicMat);
    upper.castShadow = !ghostMode;
    outlineMesh(upper, 0.01);
    shoulder.add(upper);

    const elbow = new THREE.Group();
    elbow.position.set(0, -0.23, 0);
    shoulder.add(elbow);

    const foreGeo = track(
      buildLoftedGeometry(
        [
          { y: -0.22, rx: 0.038, rz: 0.04 },
          { y: -0.10, rx: 0.048, rz: 0.05 },
          { y: 0.02, rx: 0.050, rz: 0.052 },
        ],
        8,
      ),
    );
    const fore = new THREE.Mesh(foreGeo, variant === 'prisoner' ? skinMat : tunicMat);
    fore.castShadow = !ghostMode;
    outlineMesh(fore, 0.01);
    elbow.add(fore);

    const hand = new THREE.Mesh(track(new THREE.BoxGeometry(0.062, 0.088, 0.042)), skinMat);
    hand.position.y = -0.255;
    outlineMesh(hand, 0.008);
    elbow.add(hand);

    return { shoulder, elbow };
  };
  const leftArm = makeArm(-1);
  const rightArm = makeArm(1);

  // Clean right-hand weapon mount for real Sculta .glb weapons!
  const weaponMount = new THREE.Group();
  weaponMount.position.set(0, -0.255, 0.045);
  rightArm.elbow.add(weaponMount);

  // Solid neck & sculpted masculine head (~5.8 heads stylized)
  const neckGeo = track(
    buildLoftedGeometry(
      [
        { y: 0.45, rx: 0.062, rz: 0.06 },
        { y: 0.53, rx: 0.054, rz: 0.054 },
      ],
      6,
    ),
  );
  const neck = new THREE.Mesh(neckGeo, skinMat);
  outlineMesh(neck, 0.009);
  torsoPivot.add(neck);

  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.625, 0.01);
  torsoPivot.add(headPivot);

  const headGeo = track(remapHeadFaceUvs(buildSculptedHeadGeometry('male')));
  headGeo.scale(1.12, 1.06, 1.12);
  const headMesh = new THREE.Mesh(headGeo, faceMat);
  headMesh.castShadow = !ghostMode;
  outlineMesh(headMesh, 0.012);
  headPivot.add(headMesh);

  // Variant headwear / hair
  if (variant === 'medieval-knight') {
    const helm = new THREE.Mesh(
      track(
        buildLoftedGeometry(
          [
            { y: -0.02, rx: 0.132, rz: 0.138 },
            { y: 0.105, rx: 0.134, rz: 0.140 },
            { y: 0.175, rx: 0.058, rz: 0.068 },
          ],
          8,
        ),
      ),
      metalMat,
    );
    outlineMesh(helm, 0.011);
    headPivot.add(helm);
  } else if (variant === 'modern-agent') {
    const hood = new THREE.Mesh(
      track(
        buildLoftedGeometry(
          [
            { y: -0.05, rx: 0.146, rz: 0.152, oz: -0.025, frontScale: 0.72 },
            { y: 0.12, rx: 0.142, rz: 0.150, oz: -0.015, frontScale: 0.96 },
            { y: 0.175, rx: 0.078, rz: 0.092, oz: -0.02 },
          ],
          8,
        ),
      ),
      tunicMat,
    );
    outlineMesh(hood, 0.011);
    headPivot.add(hood);
  } else {
    const hairCap = new THREE.Mesh(
      track(
        buildLoftedGeometry(
          [
            { y: 0.02, rx: 0.128, rz: 0.136, oz: -0.018, frontScale: 0.68, backScale: 1.15 },
            { y: 0.12, rx: 0.128, rz: 0.138, oz: -0.01, frontScale: 0.95, backScale: 1.12 },
            { y: 0.172, rx: 0.072, rz: 0.088, oz: -0.01 },
          ],
          8,
        ),
      ),
      hairMat,
    );
    outlineMesh(hairCap, 0.011);
    headPivot.add(hairCap);
  }

  const attachWeapon = (weaponObj: THREE.Object3D): void => {
    weaponMount.clear();
    weaponMount.add(weaponObj);
  };

  const setOpacity = (opacity: number): void => {
    const o = Math.max(0, Math.min(1, opacity));
    for (const m of celMats) {
      m.transparent = o < 0.99 || ghostMode;
      if (m.uniforms.uOpacity) m.uniforms.uOpacity.value = o;
      m.depthWrite = o > 0.92 && !ghostMode;
    }
  };

  const setAction = (action: NpcAction, timeSec: number, progress = 0): void => {
    const t = stepTimeFps(timeSec, 15);
    const blinkCycle = timeSec % 4.1;
    drawFace(blinkCycle > 3.92 && blinkCycle < 4.04);

    bodyPivot.position.y = 0;
    bodyPivot.rotation.set(0, 0, 0);
    torsoPivot.rotation.set(0, 0, 0);
    leftLeg.rotation.set(0, 0, 0);
    rightLeg.rotation.set(0, 0, 0);
    leftArm.shoulder.rotation.set(0.08, 0, 0.16);
    leftArm.elbow.rotation.set(-0.22, 0, 0);
    rightArm.shoulder.rotation.set(0.08, 0, -0.16);
    rightArm.elbow.rotation.set(-0.22, 0, 0);
    headPivot.rotation.set(0, Math.sin(t * 0.75) * 0.12, 0);

    if (action === 'idle') {
      bodyPivot.position.y = Math.sin(t * 1.9) * 0.01;
      torsoPivot.rotation.x = Math.sin(t * 1.1) * 0.03;
    } else if (action === 'walk' || action === 'ghostEcho' || action === 'paceFire') {
      const wc = computeWalkCycle(t, action === 'paceFire' ? 3.8 : 5.2, 0.42);
      leftLeg.rotation.x = wc.leftLegX;
      rightLeg.rotation.x = wc.rightLegX;
      leftArm.shoulder.rotation.x = wc.leftArmX;
      rightArm.shoulder.rotation.x = wc.rightArmX;
      bodyPivot.position.y = wc.hipBobY;
      torsoPivot.rotation.y = wc.torsoTwistY;
    } else if (action === 'sit' || action === 'sitByFire') {
      bodyPivot.position.y = -0.52;
      leftLeg.rotation.x = -1.35;
      rightLeg.rotation.x = -1.35;
      torsoPivot.rotation.x = 0.26 + Math.sin(t * 1.6) * 0.04;
      leftArm.shoulder.rotation.set(-0.58, 0.08, -0.24);
      rightArm.shoulder.rotation.set(-0.62, -0.08, 0.24);
      headPivot.rotation.x = 0.10 + Math.sin(t * 0.9) * 0.05;
    } else if (action === 'aim') {
      torsoPivot.rotation.set(0.06, -0.18, 0);
      rightArm.shoulder.rotation.set(-1.38, 0, 0.12);
      rightArm.elbow.rotation.set(-0.14, 0, 0);
      leftArm.shoulder.rotation.set(-1.26, 0, -0.36);
      leftArm.elbow.rotation.set(-0.38, 0, 0);
    } else if (action === 'lungeStrike') {
      const l = Math.sin(Math.min(1, progress) * Math.PI);
      torsoPivot.rotation.set(0.32 * l, -0.25 + l * 0.52, 0);
      leftLeg.rotation.x = -0.38 * l;
      rightLeg.rotation.x = 0.34 * l;
      rightArm.shoulder.rotation.set(-1.75 + l * 1.15, 0.18, -0.12);
      leftArm.shoulder.rotation.set(-0.75 + l * 0.4, 0, 0.28);
    } else if (action === 'recoilBack') {
      const r = Math.sin(Math.min(1, progress) * Math.PI);
      torsoPivot.rotation.x = -0.36 * r;
      bodyPivot.position.y = -0.06 * r;
      leftArm.shoulder.rotation.set(-0.85 * r, 0, 0.42);
      rightArm.shoulder.rotation.set(-0.75 * r, 0, -0.38);
    } else if (action === 'smash') {
      const strike = Math.sin(progress * Math.PI * 2);
      torsoPivot.rotation.x = 0.28 + strike * 0.26;
      rightArm.shoulder.rotation.set(-1.85 + Math.max(0, strike) * 1.45, 0, -0.12);
      leftArm.shoulder.rotation.set(-1.65 + Math.max(0, strike) * 1.35, 0, 0.14);
    } else if (action === 'handOverWater') {
      torsoPivot.rotation.x = 0.22;
      headPivot.rotation.x = 0.32;
      leftArm.shoulder.rotation.set(-0.92 + Math.sin(t * 2.8) * 0.12, 0.22, 0.18);
      rightArm.shoulder.rotation.set(-0.92 + Math.cos(t * 2.4) * 0.12, -0.22, -0.18);
    } else if (action === 'flipSwitch') {
      torsoPivot.rotation.x = 0.14;
      rightArm.shoulder.rotation.set(-0.95 - Math.sin(progress * Math.PI) * 0.22, 0, -0.12);
      rightArm.elbow.rotation.x = -0.62;
      leftArm.shoulder.rotation.set(-0.82, 0, 0.18);
    } else if (action === 'sinkIntoSoil') {
      const p = Math.max(0, Math.min(1, progress));
      bodyPivot.position.y = -p * 1.45;
      torsoPivot.rotation.x = p * 0.35;
      leftArm.shoulder.rotation.set(-0.4 - p * 0.9, 0, 0.25);
      rightArm.shoulder.rotation.set(-0.4 - p * 0.9, 0, -0.25);
      setOpacity(1 - p * 0.6);
    }
  };

  const setEnvironment = (env: Parameters<typeof updateCelEnvironment>[1]): void => {
    updateCelEnvironment(celMats, env);
  };

  return {
    group,
    weaponMount,
    attachWeapon,
    setAction,
    setOpacity,
    setEnvironment,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}
