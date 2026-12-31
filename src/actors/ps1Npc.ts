import * as THREE from 'three';
import {
  createHairStrandTexture,
  createJacketFabricTexture,
  createSkinTexture,
} from '../engine/canvasTextures.ts';
import { createPs1Material } from '../engine/ps1Materials.ts';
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
  | 'aim'
  | 'smash'
  | 'sinkIntoSoil'
  | 'ghostEcho';

export interface Ps1NpcRig {
  readonly group: THREE.Group;
  readonly weaponMount: THREE.Group;
  setAction(action: NpcAction, timeSec: number, progress?: number): void;
  setOpacity(opacity: number): void;
  dispose(): void;
}

function makeNpcFaceTexture(variant: NpcVariant): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  const isPrisoner = variant === 'prisoner';
  ctx.fillStyle = isPrisoner ? '#d5c9be' : '#caa892';
  ctx.fillRect(0, 0, 64, 64);

  // Subtle jaw / brow shadow
  ctx.fillStyle = isPrisoner ? '#b9ada2' : '#ab8a75';
  ctx.fillRect(0, 0, 64, 8);
  ctx.fillRect(8, 52, 48, 12);

  // Ancient blue woad war-paint stripes on Prisoner & Gaul
  if (variant === 'prisoner' || variant === 'gaul-spearman') {
    ctx.fillStyle = '#2d588a';
    ctx.fillRect(8, 32, 16, 4);
    ctx.fillRect(40, 32, 16, 4);
    ctx.fillRect(10, 38, 12, 3);
    ctx.fillRect(42, 38, 12, 3);
  }

  // Deep brow & eyes (Half-Life / RE4 stern look)
  ctx.fillStyle = '#181414';
  ctx.fillRect(13, 18, 14, 3);
  ctx.fillRect(37, 18, 14, 3);
  ctx.fillStyle = '#e6e2dc';
  ctx.fillRect(16, 23, 8, 5);
  ctx.fillRect(40, 23, 8, 5);
  ctx.fillStyle = '#1e1a18';
  ctx.fillRect(18, 23, 4, 5);
  ctx.fillRect(42, 23, 4, 5);

  // Nose shadow
  ctx.fillStyle = '#997d6b';
  ctx.fillRect(30, 26, 4, 10);
  ctx.fillStyle = '#6f5648';
  ctx.fillRect(28, 36, 8, 2);

  // Firm mouth + subtle stubble
  if (variant === 'prisoner' || variant === 'commander' || variant === 'gaul-spearman') {
    ctx.fillStyle = 'rgba(55,45,38,0.35)';
    ctx.fillRect(14, 42, 36, 14);
  }
  ctx.fillStyle = '#4f302c';
  ctx.fillRect(24, 45, 16, 2);

  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const VARIANT_PALETTE: Record<
  NpcVariant,
  { tunic: string; seam: string; pants: string; boot: number; hair: string; woad?: boolean }
> = {
  prisoner: { tunic: '#6b6352', seam: '#494235', pants: '#3b372e', boot: 0x2a221a, hair: '#2c241d', woad: true },
  'gaul-spearman': { tunic: '#75422e', seam: '#4e2a1c', pants: '#4d4736', boot: 0x2d2118, hair: '#4a3322', woad: true },
  'medieval-knight': { tunic: '#6c7278', seam: '#474c52', pants: '#393e44', boot: 0x22252a, hair: '#2a2420' },
  'modern-agent': { tunic: '#2f3530', seam: '#1e221e', pants: '#232624', boot: 0x131413, hair: '#1d1c1b' },
  engineer: { tunic: '#586475', seam: '#3b434f', pants: '#2d323a', boot: 0x1c1c1e, hair: '#2b2420' },
  commander: { tunic: '#383d33', seam: '#232620', pants: '#262922', boot: 0x171815, hair: '#3e3d3a' },
};

/**
 * Reusable lofted PS1/PS2 masculine humanoid NPC (~1.78m, ~7.6 heads tall, NO thick cartoon outlines).
 */
export function createPs1Npc(variant: NpcVariant, ghostMode = false): Ps1NpcRig {
  const group = new THREE.Group();
  group.name = `npc_${variant}`;
  const pal = VARIANT_PALETTE[variant];

  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const tunicTex = track(createJacketFabricTexture(pal.tunic, pal.seam));
  const pantsTex = track(createJacketFabricTexture(pal.pants, '#18181a'));
  const skinTex = track(createSkinTexture(variant === 'prisoner' ? '#d4c8bc' : '#c8a68e', Boolean(pal.woad)));
  const hairTex = track(createHairStrandTexture(pal.hair, '#3c3630'));
  const faceTex = track(makeNpcFaceTexture(variant));

  const mats: THREE.MeshLambertMaterial[] = [];
  const makeMat = (opts: Parameters<typeof createPs1Material>[0]): THREE.MeshLambertMaterial => {
    const m = track(createPs1Material(opts));
    if (ghostMode) {
      m.transparent = true;
      m.opacity = 0.42;
      m.depthWrite = false;
    }
    mats.push(m);
    return m;
  };

  const tunicMat = makeMat({ map: tunicTex });
  const pantsMat = makeMat({ map: pantsTex });
  const skinMat = makeMat({ map: skinTex });
  const hairMat = makeMat({ map: hairTex });
  const faceMat = makeMat({ map: faceTex, emissive: 0x181310, emissiveIntensity: 0.1 });
  const bootMat = makeMat({ color: pal.boot });
  const metalMat = makeMat({ color: 0x7e858c });
  const woodMat = makeMat({ color: 0x4f3822 });

  const bodyPivot = new THREE.Group();
  group.add(bodyPivot);

  // Masculine sculpted legs (broader thighs, angular calves, sturdy boots grounded at y = 0)
  const makeLeg = (xPos: number): THREE.Group => {
    const hip = new THREE.Group();
    hip.position.set(xPos, 0.94, 0);

    const legGeo = track(
      buildLoftedGeometry(
        [
          { y: -0.82, rx: 0.068, rz: 0.072 }, // Ankle
          { y: -0.58, rx: 0.084, rz: 0.088, oz: -0.01, backScale: 1.15 }, // Calf
          { y: -0.4, rx: 0.078, rz: 0.082, oz: 0.01, frontScale: 1.14 },  // Knee
          { y: -0.18, rx: 0.098, rz: 0.1, oz: 0.0 }, // Solid thigh
          { y: 0.04, rx: 0.104, rz: 0.106 }, // Hip overlap
        ],
        8,
      ),
    );
    const leg = new THREE.Mesh(legGeo, pantsMat);
    leg.castShadow = !ghostMode;
    leg.receiveShadow = true;
    hip.add(leg);

    const bootGeo = track(
      buildLoftedGeometry(
        [
          { y: -0.94, rx: 0.074, rz: 0.132, oz: 0.046 },
          { y: -0.86, rx: 0.068, rz: 0.122, oz: 0.04 },
          { y: -0.76, rx: 0.066, rz: 0.074, oz: 0.0 },
        ],
        8,
      ),
    );
    const boot = new THREE.Mesh(bootGeo, bootMat);
    boot.castShadow = !ghostMode;
    hip.add(boot);

    return hip;
  };
  const leftLeg = makeLeg(-0.118);
  const rightLeg = makeLeg(0.118);
  bodyPivot.add(leftLeg, rightLeg);

  // Narrower masculine pelvis
  const pelvisGeo = track(
    buildLoftedGeometry(
      [
        { y: 0.86, rx: 0.16, rz: 0.11 },
        { y: 0.96, rx: 0.168, rz: 0.115 },
        { y: 1.04, rx: 0.158, rz: 0.108 },
      ],
      8,
    ),
  );
  bodyPivot.add(new THREE.Mesh(pelvisGeo, pantsMat));

  // Broad squared RE4/SH2 masculine torso
  const torsoPivot = new THREE.Group();
  torsoPivot.position.set(0, 1.02, 0);
  bodyPivot.add(torsoPivot);

  const torsoGeo = track(
    buildLoftedGeometry(
      [
        { y: -0.02, rx: 0.162, rz: 0.108 },
        { y: 0.16, rx: 0.188, rz: 0.122, frontScale: 1.08 },
        { y: 0.34, rx: 0.228, rz: 0.132, frontScale: 1.1 }, // Broad chest
        { y: 0.42, rx: 0.236, rz: 0.122 }, // Squared shoulders
        { y: 0.49, rx: 0.112, rz: 0.088 }, // Sloped trapezius meeting neck
      ],
      10,
    ),
  );
  const torso = new THREE.Mesh(torsoGeo, tunicMat);
  torso.castShadow = !ghostMode;
  torso.receiveShadow = true;
  torsoPivot.add(torso);

  // Optional medieval tunic tabard / agent vest silhouette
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
    torsoPivot.add(new THREE.Mesh(skirtGeo, tunicMat));
  }

  // Arms with rounded deltoid shoulder cap seated cleanly inside trapezius
  const makeArm = (side: -1 | 1): { shoulder: THREE.Group; elbow: THREE.Group } => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.218, 0.385, 0);
    torsoPivot.add(shoulder);

    const upperGeo = track(
      buildLoftedGeometry(
        [
          { y: -0.25, rx: 0.044, rz: 0.046 },
          { y: -0.12, rx: 0.054, rz: 0.056 },
          { y: -0.015, rx: 0.062, rz: 0.064 },
          { y: 0.032, rx: 0.044, rz: 0.046, ox: -side * 0.012 },
          { y: 0.056, rx: 0.022, rz: 0.024, ox: -side * 0.02 },
        ],
        8,
      ),
    );
    const upper = new THREE.Mesh(upperGeo, variant === 'prisoner' ? skinMat : tunicMat);
    upper.castShadow = !ghostMode;
    shoulder.add(upper);

    const elbow = new THREE.Group();
    elbow.position.set(0, -0.24, 0);
    shoulder.add(elbow);

    const foreGeo = track(
      buildLoftedGeometry(
        [
          { y: -0.23, rx: 0.038, rz: 0.04 },
          { y: -0.11, rx: 0.048, rz: 0.05 },
          { y: 0.02, rx: 0.05, rz: 0.052 },
        ],
        8,
      ),
    );
    const fore = new THREE.Mesh(foreGeo, variant === 'prisoner' ? skinMat : tunicMat);
    fore.castShadow = !ghostMode;
    elbow.add(fore);

    const hand = new THREE.Mesh(track(new THREE.BoxGeometry(0.062, 0.088, 0.042)), skinMat);
    hand.position.y = -0.265;
    elbow.add(hand);

    return { shoulder, elbow };
  };
  const leftArm = makeArm(-1);
  const rightArm = makeArm(1);

  // Weapon mount attached to right hand
  const weaponMount = new THREE.Group();
  weaponMount.position.set(0, -0.26, 0.04);
  rightArm.elbow.add(weaponMount);

  // Built-in era-appropriate weapon silhouette per variant
  if (variant === 'gaul-spearman') {
    const shaft = new THREE.Mesh(track(new THREE.CylinderGeometry(0.018, 0.02, 1.55, 5)), woodMat);
    shaft.rotation.x = Math.PI * 0.45;
    shaft.position.set(0, 0.25, 0.3);
    const tip = new THREE.Mesh(track(new THREE.ConeGeometry(0.042, 0.22, 4)), metalMat);
    tip.rotation.x = Math.PI * 0.45;
    tip.position.set(0, 0.38, 1.05);
    weaponMount.add(shaft, tip);
  } else if (variant === 'medieval-knight') {
    const blade = new THREE.Mesh(track(new THREE.BoxGeometry(0.035, 0.08, 0.92)), metalMat);
    blade.position.set(0, 0.08, 0.45);
    const guard = new THREE.Mesh(track(new THREE.BoxGeometry(0.22, 0.03, 0.035)), woodMat);
    guard.position.set(0, 0.08, 0.02);
    weaponMount.add(blade, guard);
  } else if (variant === 'modern-agent' || variant === 'commander') {
    const stock = new THREE.Mesh(track(new THREE.BoxGeometry(0.055, 0.12, 0.72)), bootMat);
    stock.position.set(0, 0.02, 0.26);
    const barrel = new THREE.Mesh(track(new THREE.CylinderGeometry(0.016, 0.016, 0.45, 5)), metalMat);
    barrel.rotation.x = Math.PI * 0.5;
    barrel.position.set(0, 0.05, 0.65);
    weaponMount.add(stock, barrel);
  }

  // Solid neck & squared masculine head
  const neckGeo = track(
    buildLoftedGeometry(
      [
        { y: 0.47, rx: 0.062, rz: 0.06 },
        { y: 0.55, rx: 0.055, rz: 0.054 },
      ],
      8,
    ),
  );
  torsoPivot.add(new THREE.Mesh(neckGeo, skinMat));

  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.64, 0.01);
  torsoPivot.add(headPivot);

  const headGeo = track(remapHeadFaceUvs(buildSculptedHeadGeometry('male')));
  const headMesh = new THREE.Mesh(headGeo, faceMat);
  headMesh.castShadow = !ghostMode;
  headPivot.add(headMesh);

  // Variant headwear / hair
  if (variant === 'medieval-knight') {
    const helm = new THREE.Mesh(
      track(
        buildLoftedGeometry(
          [
            { y: -0.02, rx: 0.118, rz: 0.125 },
            { y: 0.1, rx: 0.118, rz: 0.126 },
            { y: 0.17, rx: 0.05, rz: 0.06 },
          ],
          8,
        ),
      ),
      metalMat,
    );
    headPivot.add(helm);
  } else if (variant === 'modern-agent') {
    const hood = new THREE.Mesh(
      track(
        buildLoftedGeometry(
          [
            { y: -0.05, rx: 0.132, rz: 0.14, oz: -0.025, frontScale: 0.72 },
            { y: 0.12, rx: 0.128, rz: 0.138, oz: -0.015, frontScale: 0.96 },
            { y: 0.17, rx: 0.07, rz: 0.085, oz: -0.02 },
          ],
          8,
        ),
      ),
      tunicMat,
    );
    headPivot.add(hood);
  } else {
    const hairCap = new THREE.Mesh(
      track(
        buildLoftedGeometry(
          [
            { y: 0.02, rx: 0.114, rz: 0.122, oz: -0.018, frontScale: 0.68, backScale: 1.15 },
            { y: 0.12, rx: 0.114, rz: 0.124, oz: -0.01, frontScale: 0.95, backScale: 1.12 },
            { y: 0.168, rx: 0.062, rz: 0.078, oz: -0.01 },
          ],
          8,
        ),
      ),
      hairMat,
    );
    headPivot.add(hairCap);
  }

  const setOpacity = (opacity: number): void => {
    const o = Math.max(0, Math.min(1, opacity));
    for (const m of mats) {
      m.transparent = o < 0.99 || ghostMode;
      m.opacity = o;
      m.depthWrite = o > 0.92 && !ghostMode;
    }
  };

  const setAction = (action: NpcAction, timeSec: number, progress = 0): void => {
    bodyPivot.position.y = 0;
    torsoPivot.rotation.set(0, 0, 0);
    leftLeg.rotation.set(0, 0, 0);
    rightLeg.rotation.set(0, 0, 0);
    leftArm.shoulder.rotation.set(0.08, 0, 0.14);
    leftArm.elbow.rotation.set(-0.2, 0, 0);
    rightArm.shoulder.rotation.set(0.08, 0, -0.14);
    rightArm.elbow.rotation.set(-0.2, 0, 0);

    if (action === 'idle') {
      bodyPivot.position.y = Math.sin(timeSec * 1.9) * 0.008;
      headPivot.rotation.y = Math.sin(timeSec * 0.7) * 0.1;
    } else if (action === 'walk' || action === 'ghostEcho') {
      const cyc = Math.sin(timeSec * 5.2);
      leftLeg.rotation.x = cyc * 0.42;
      rightLeg.rotation.x = -cyc * 0.42;
      leftArm.shoulder.rotation.x = -cyc * 0.35;
      rightArm.shoulder.rotation.x = cyc * 0.35;
      bodyPivot.position.y = Math.abs(Math.cos(timeSec * 5.2)) * 0.035;
    } else if (action === 'sit') {
      bodyPivot.position.y = -0.34;
      leftLeg.rotation.x = -1.25;
      rightLeg.rotation.x = -1.25;
      torsoPivot.rotation.x = 0.28;
      leftArm.shoulder.rotation.set(-0.55, 0, 0.22);
      rightArm.shoulder.rotation.set(-0.55, 0, -0.22);
    } else if (action === 'aim') {
      torsoPivot.rotation.y = -0.2;
      rightArm.shoulder.rotation.set(-1.35, 0, -0.12);
      rightArm.elbow.rotation.set(-0.2, 0, 0);
      leftArm.shoulder.rotation.set(-1.25, 0, 0.42);
      leftArm.elbow.rotation.set(-0.45, 0, 0);
    } else if (action === 'smash') {
      const strike = Math.sin(progress * Math.PI * 2);
      torsoPivot.rotation.x = 0.28 + strike * 0.24;
      rightArm.shoulder.rotation.set(-1.8 + Math.max(0, strike) * 1.4, 0, -0.12);
      leftArm.shoulder.rotation.set(-1.6 + Math.max(0, strike) * 1.3, 0, 0.14);
    } else if (action === 'sinkIntoSoil') {
      const p = Math.max(0, Math.min(1, progress));
      bodyPivot.position.y = -p * 1.45;
      torsoPivot.rotation.x = p * 0.35;
      leftArm.shoulder.rotation.set(-0.4 - p * 0.9, 0, 0.25);
      rightArm.shoulder.rotation.set(-0.4 - p * 0.9, 0, -0.25);
      setOpacity(1 - p * 0.6);
    }
  };

  return {
    group,
    weaponMount,
    setAction,
    setOpacity,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}
