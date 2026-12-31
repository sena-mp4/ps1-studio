import * as THREE from 'three';
import { createVerletClothMesh, type VerletClothBinding } from '../engine/physicsSim.ts';
import {
  attachInkOutline,
  createPs1CelMaterial,
  updateCelEnvironment,
} from '../engine/ps1Materials.ts';
import { computeWalkCycle } from './acting.ts';
import {
  countTriangles,
  sculptAlongSpline,
  sculptEarGeometry,
  sculptHandGroup,
  sculptLoft,
  sculptMasculineHeadGeometry,
} from './meshSculpt.ts';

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
  | 'guardWeapon'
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
  readonly rightHandSocket: THREE.Group;
  readonly leftHandSocket: THREE.Group;
  readonly triangleCount: number;
  attachWeapon(weaponObj: THREE.Object3D): void;
  attachLeftWeapon(weaponObj: THREE.Object3D): void;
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
  {
    tunic: number;
    tunicShadow: number;
    pants: number;
    boot: number;
    hair: number;
    skin: string;
    woad?: boolean;
    beard?: boolean;
    cloakColor?: number;
  }
> = {
  prisoner: {
    tunic: 0x6f6653, tunicShadow: 0x3b362d, pants: 0x39342b, boot: 0x221b15,
    hair: 0x221c16, skin: '#c4b8b2', woad: true, beard: true,
  },
  'gaul-spearman': {
    tunic: 0x7d452e, tunicShadow: 0x452216, pants: 0x4d4736, boot: 0x251a12,
    hair: 0x4e321e, skin: '#c4a48e', woad: true, beard: true, cloakColor: 0x5c3624,
  },
  'medieval-knight': {
    tunic: 0x7c828a, tunicShadow: 0x393e44, pants: 0x383d44, boot: 0x1e2024,
    hair: 0x28221e, skin: '#c4a691', cloakColor: 0x46282a,
  },
  'modern-agent': {
    tunic: 0x363f36, tunicShadow: 0x1b1f1b, pants: 0x242825, boot: 0x111211,
    hair: 0x1a1918, skin: '#c1a18c',
  },
  engineer: {
    tunic: 0x51647a, tunicShadow: 0x283240, pants: 0x2c3139, boot: 0x19191b,
    hair: 0x2c2420, skin: '#c4a48e',
  },
  commander: {
    tunic: 0x3c4337, tunicShadow: 0x1d211a, pants: 0x262922, boot: 0x141512,
    hair: 0x403e3b, skin: '#bfa18c', beard: true,
  },
};

function paintMascFace256(
  ctx: CanvasRenderingContext2D,
  pal: { skin: string; woad?: boolean; beard?: boolean },
  blink: boolean,
): void {
  ctx.clearRect(0, 0, 256, 256);
  ctx.fillStyle = pal.skin;
  ctx.fillRect(0, 0, 256, 256);

  // Subtle brow/jaw contour shading
  const topShade = ctx.createLinearGradient(0, 0, 0, 74);
  topShade.addColorStop(0, 'rgba(24, 18, 22, 0.28)');
  topShade.addColorStop(1, 'rgba(24, 18, 22, 0)');
  ctx.fillStyle = topShade;
  ctx.fillRect(0, 0, 256, 74);

  // Swirling ancient blue woad stripes (Prisoner & Gaulish Spearman)
  if (pal.woad) {
    ctx.strokeStyle = '#2d5c94';
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(42, 146);
    ctx.quadraticCurveTo(68, 134, 94, 152);
    ctx.moveTo(214, 146);
    ctx.quadraticCurveTo(188, 134, 162, 152);
    ctx.moveTo(48, 166);
    ctx.lineTo(84, 174);
    ctx.moveTo(208, 166);
    ctx.lineTo(172, 174);
    ctx.stroke();
  }

  // Beard / weathered stubble
  if (pal.beard) {
    ctx.fillStyle = 'rgba(34, 26, 22, 0.78)';
    ctx.beginPath();
    ctx.ellipse(128, 214, 70, 44, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Stern masculine brows
  ctx.fillStyle = '#181312';
  ctx.fillRect(54, 88, 52, 11);
  ctx.fillRect(150, 88, 52, 11);

  if (blink) {
    ctx.fillStyle = '#161212';
    ctx.fillRect(62, 116, 38, 6);
    ctx.fillRect(156, 116, 38, 6);
  } else {
    ctx.fillStyle = '#ebe6e0';
    ctx.fillRect(62, 108, 36, 18);
    ctx.fillRect(158, 108, 36, 18);
    ctx.fillStyle = '#1e1816';
    ctx.fillRect(74, 108, 16, 18);
    ctx.fillRect(168, 108, 16, 18);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(76, 110, 5, 5);
    ctx.fillRect(170, 110, 5, 5);
  }

  // Strong nose shadow
  ctx.fillStyle = 'rgba(62, 48, 44, 0.42)';
  ctx.fillRect(120, 118, 16, 36);
  ctx.fillRect(114, 152, 28, 8);

  // Set firm mouth line
  ctx.fillStyle = '#2d2020';
  ctx.fillRect(102, 188, 52, 7);
}

/**
 * High-Craft Sculpted Masculine PS1/PS2 NPC v3 (~5.9 heads tall, 1.78 units, 2,500–5,500 smooth tris).
 * Real sculpted heads, 3D layered hair/helmets/hoods, Verlet cloth cloaks/surcoats,
 * 256x256 expressive faces, and articulated weapon-gripping hands.
 */
export function createPs1Npc(variant: NpcVariant, ghostMode = false): Ps1NpcRig {
  const group = new THREE.Group();
  group.name = `npc_v3_${variant}`;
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
    edgeWear = 0.16,
    side: THREE.Side = THREE.FrontSide,
  ): THREE.ShaderMaterial => {
    const m = track(
      createPs1CelMaterial({
        color,
        shadowColor,
        map,
        side,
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

  const faceCanvas = document.createElement('canvas');
  faceCanvas.width = 256;
  faceCanvas.height = 256;
  const fctx = faceCanvas.getContext('2d')!;
  const faceTex = track(new THREE.CanvasTexture(faceCanvas));
  faceTex.magFilter = THREE.LinearFilter;
  faceTex.minFilter = THREE.LinearFilter;
  faceTex.colorSpace = THREE.SRGBColorSpace;
  paintMascFace256(fctx, pal, false);
  faceTex.needsUpdate = true;

  const skinMat = makeMat(0xc4b0a2, 0x8a7568);
  const faceMat = makeMat(0xffffff, 0xd4cbc6, faceTex, 0.08);
  const tunicMat = makeMat(pal.tunic, pal.tunicShadow, undefined, 0.2, THREE.DoubleSide);
  const pantsMat = makeMat(pal.pants, 0x16171a, undefined, 0.14);
  const bootMat = makeMat(pal.boot, 0x0b0b0c, undefined, 0.24);
  const hairMat = makeMat(pal.hair, 0x0d0b0c, undefined, 0.22);
  const metalMat = makeMat(0x88929d, 0x3b4046, undefined, 0.38);
  const leatherMat = makeMat(0x3a2618, 0x1d120a, undefined, 0.2);

  const addOutlined = (
    parent: THREE.Object3D,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    thickness = 0.0095,
  ): THREE.Mesh => {
    track(geo);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = !ghostMode;
    mesh.receiveShadow = !ghostMode;
    if (!ghostMode && thickness > 0) {
      const o = attachInkOutline(mesh, thickness, [180, 320], 0x09070b);
      track(o.material);
    }
    parent.add(mesh);
    return mesh;
  };

  // Pelvis at y = 0.88 (total height ~1.78m)
  const pelvis = new THREE.Group();
  pelvis.position.y = 0.88;
  group.add(pelvis);

  const hipGeo = sculptLoft(
    [
      { y: -0.09, rx: 0.14, rz: 0.11, squareness: 0.14 },
      { y: 0.02, rx: 0.155, rz: 0.118, squareness: 0.16 },
      { y: 0.1, rx: 0.146, rz: 0.112, squareness: 0.14 },
    ],
    { radialSegments: 18, curveSubdivs: 1 },
  );
  addOutlined(pelvis, hipGeo, pantsMat);

  // Leather belt & tactical buckle
  const belt = addOutlined(
    pelvis,
    new THREE.TorusGeometry(0.148, 0.018, 8, 20),
    leatherMat,
    0.004,
  );
  belt.rotation.x = Math.PI * 0.5;
  belt.position.y = 0.075;

  // Torso (broad squared masculine shoulders + structured chest)
  const torso = new THREE.Group();
  torso.position.y = 0.1;
  pelvis.add(torso);

  const torsoGeo = sculptLoft(
    [
      { y: -0.03, rx: 0.142, rz: 0.106, squareness: 0.15 },
      { y: 0.14, rx: 0.165, rz: 0.118, squareness: 0.2 },
      { y: 0.3, rx: 0.215, rz: 0.132, squareness: 0.24, bulgeFront: 0.018 },
      { y: 0.43, rx: 0.228, rz: 0.128, squareness: 0.26 },
      { y: 0.485, rx: 0.12, rz: 0.095 },
    ],
    { radialSegments: 22, curveSubdivs: 2 },
  );
  addOutlined(torso, torsoGeo, tunicMat);

  // Variant-specific layered armor / tactical pouches / popped collar
  let cloakCloth: VerletClothBinding | null = null;
  if (variant === 'gaul-spearman' || variant === 'medieval-knight') {
    const cloakMat = makeMat(pal.cloakColor ?? 0x452216, 0x1d110c, undefined, 0.14, THREE.DoubleSide);
    cloakCloth = createVerletClothMesh(
      {
        cols: 7,
        rows: 7,
        restSpacingX: 0.068,
        restSpacingY: 0.11,
        gravity: -8.5,
        damping: 0.9,
        constraintIters: 4,
        flareOut: 0.16,
        colliderRadius: 0.16,
      },
      cloakMat,
      `${variant}_verlet_cloak`,
    );
    cloakCloth.mesh.position.set(0, 0.44, -0.145);
    torso.add(cloakCloth.mesh);
  }

  if (variant === 'medieval-knight') {
    // Sculpted steel pauldrons + chestplate ridge
    for (const s of [-1, 1] as const) {
      const pGeo = new THREE.SphereGeometry(0.1, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.62);
      const pauldron = addOutlined(torso, pGeo, metalMat, 0.008);
      pauldron.position.set(s * 0.22, 0.4, 0);
      pauldron.rotation.z = s * -0.4;
    }
    const breastplate = addOutlined(torso, new THREE.BoxGeometry(0.32, 0.34, 0.06), metalMat, 0.006);
    breastplate.position.set(0, 0.29, 0.12);
  } else if (variant === 'modern-agent' || variant === 'commander') {
    // RE4-style popped tactical collar + chest rig pouches
    const collar = addOutlined(torso, new THREE.CylinderGeometry(0.095, 0.115, 0.09, 14, 1, true), tunicMat, 0.006);
    collar.position.set(0, 0.495, -0.01);
    for (let i = -1; i <= 1; i++) {
      const pouch = addOutlined(torso, new THREE.BoxGeometry(0.072, 0.095, 0.055), leatherMat, 0.003);
      pouch.position.set(i * 0.1, 0.17, 0.132);
    }
  } else if (variant === 'engineer') {
    // Field pack strap + radio badge
    const badge = addOutlined(torso, new THREE.BoxGeometry(0.06, 0.08, 0.025), metalMat, 0.002);
    badge.position.set(-0.1, 0.32, 0.136);
  }

  // Sculpted neck
  addOutlined(
    torso,
    sculptLoft(
      [
        { y: 0.46, rx: 0.062, rz: 0.06 },
        { y: 0.56, rx: 0.056, rz: 0.056 },
      ],
      { radialSegments: 16, curveSubdivs: 1 },
    ),
    skinMat,
  );

  // Sculpted masculine head + ears + REAL 3D sculpted hair/helmets/hoods!
  const head = new THREE.Group();
  head.position.set(0, 0.675, 0.01);
  torso.add(head);

  addOutlined(head, sculptMasculineHeadGeometry(22), faceMat, 0.0095);
  for (const s of [-1, 1] as const) {
    const ear = addOutlined(head, sculptEarGeometry(1.0), skinMat, 0.005);
    ear.position.set(s * 0.125, 0, -0.012);
    ear.rotation.y = s * -0.25;
  }

  if (variant === 'medieval-knight') {
    // Sculpted visored nasal steel helmet!
    const helm = addOutlined(
      head,
      sculptLoft(
        [
          { y: -0.04, rx: 0.145, rz: 0.145, oz: -0.012 },
          { y: 0.08, rx: 0.148, rz: 0.15, oz: -0.012 },
          { y: 0.19, rx: 0.115, rz: 0.12, oz: -0.012 },
          { y: 0.225, rx: 0.032, rz: 0.035, oz: -0.012 },
        ],
        { radialSegments: 18, curveSubdivs: 1 },
      ),
      metalMat,
      0.0085,
    );
    helm.position.y = 0.02;
    const nasalBar = addOutlined(head, new THREE.BoxGeometry(0.024, 0.12, 0.025), metalMat, 0.003);
    nasalBar.position.set(0, 0.02, 0.148);
  } else if (variant === 'modern-agent' || variant === 'commander') {
    // Tactical matte helmet / hood silhouette
    const cap = addOutlined(
      head,
      sculptLoft(
        [
          { y: 0.035, rx: 0.142, rz: 0.142, oz: -0.01 },
          { y: 0.115, rx: 0.14, rz: 0.14, oz: -0.01 },
          { y: 0.185, rx: 0.095, rz: 0.095, oz: -0.01 },
        ],
        { radialSegments: 18, curveSubdivs: 1 },
      ),
      tunicMat,
      0.007,
    );
    cap.position.y = 0.012;
    const visor = addOutlined(head, new THREE.BoxGeometry(0.18, 0.022, 0.08), bootMat, 0.003);
    visor.position.set(0, 0.075, 0.115);
  } else {
    // Real 3D sculpted shaggy hair strands (Prisoner, Gaul, Engineer)
    const hairCap = addOutlined(
      head,
      sculptLoft(
        [
          { y: -0.08, rx: 0.128, rz: 0.118, oz: -0.042 },
          { y: 0.04, rx: 0.144, rz: 0.138, oz: -0.018 },
          { y: 0.14, rx: 0.136, rz: 0.134, oz: -0.014 },
          { y: 0.195, rx: 0.07, rz: 0.07, oz: -0.014 },
        ],
        { radialSegments: 18, curveSubdivs: 1 },
      ),
      hairMat,
      0.0085,
    );
    hairCap.position.y = 0.01;
    // Swept sculpted hair locks framing brow
    for (let k = -2; k <= 2; k++) {
      const lock = sculptAlongSpline(
        [
          [k * 0.042, 0.16, 0.055],
          [k * 0.048, 0.1, 0.112],
          [k * 0.052, 0.055, 0.124],
        ],
        [0.032, 0.026, 0.01],
        { radialSegments: 7, lengthSegments: 4, flattenZ: 0.55 },
      );
      addOutlined(head, lock, hairMat, 0.004);
    }
    if (variant === 'engineer') {
      // Field headset band & mic boom
      const hs = addOutlined(head, new THREE.TorusGeometry(0.14, 0.012, 6, 16, Math.PI), metalMat, 0.002);
      hs.position.set(0, 0.06, 0);
      const mic = addOutlined(head, new THREE.CylinderGeometry(0.005, 0.005, 0.1, 6), metalMat, 0.001);
      mic.position.set(0.1, -0.03, 0.1);
      mic.rotation.z = 1.1;
    }
  }

  // Arms & Weapon-Gripping Sculpted Hands with dedicated sockets inside curled palms
  const createArm = (side: -1 | 1) => {
    const sh = new THREE.Group();
    sh.position.set(side * 0.215, 0.395, 0);
    torso.add(sh);

    const shCap = addOutlined(sh, new THREE.SphereGeometry(0.066, 12, 10), tunicMat, 0);
    shCap.position.y = -0.01;

    addOutlined(
      sh,
      sculptLoft(
        [
          { y: -0.27, rx: 0.042, rz: 0.044 },
          { y: -0.14, rx: 0.056, rz: 0.058 },
          { y: -0.02, rx: 0.064, rz: 0.066 },
        ],
        { radialSegments: 14, curveSubdivs: 1 },
      ),
      tunicMat,
      0.0072,
    );

    const el = new THREE.Group();
    el.position.set(0, -0.27, 0);
    sh.add(el);

    addOutlined(el, new THREE.SphereGeometry(0.041, 10, 8), variant === 'prisoner' ? skinMat : tunicMat, 0);

    addOutlined(
      el,
      sculptLoft(
        [
          { y: -0.24, rx: 0.033, rz: 0.034 },
          { y: -0.12, rx: 0.042, rz: 0.043 },
          { y: 0.01, rx: 0.04, rz: 0.041 },
        ],
        { radialSegments: 14, curveSubdivs: 1 },
      ),
      variant === 'prisoner' ? skinMat : tunicMat,
      0.0068,
    );

    const handMat = variant === 'modern-agent' || variant === 'commander' ? bootMat : skinMat;
    const hand = sculptHandGroup(side, handMat, {
      slender: false,
      curl: 0.88,
      registerGeo: (g) => {
        track(g);
        return g;
      },
    });
    hand.position.set(0, -0.24, 0);
    el.add(hand);

    // Socket strictly centered inside the curled fist grip (zero floating weapons!)
    const socket = new THREE.Group();
    socket.name = side > 0 ? 'rightHandSocket' : 'leftHandSocket';
    socket.position.set(0, -0.062, 0.024);
    hand.add(socket);

    return { sh, el, hand, socket };
  };

  const armL = createArm(-1);
  const armR = createArm(1);

  const rightHandSocket = armR.socket;
  const leftHandSocket = armL.socket;
  const weaponMount = rightHandSocket;

  // Sturdy sculpted masculine legs & heavy boots
  const createLeg = (side: -1 | 1) => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.095, -0.04, 0);
    pelvis.add(hip);

    const hipCap = addOutlined(hip, new THREE.SphereGeometry(0.095, 12, 10), pantsMat, 0);
    hipCap.position.y = -0.01;

    addOutlined(
      hip,
      sculptLoft(
        [
          { y: -0.39, rx: 0.064, rz: 0.068 },
          { y: -0.22, rx: 0.082, rz: 0.086 },
          { y: -0.02, rx: 0.094, rz: 0.096 },
        ],
        { radialSegments: 14, curveSubdivs: 1 },
      ),
      pantsMat,
      0.0085,
    );

    const knee = new THREE.Group();
    knee.position.set(0, -0.39, 0);
    hip.add(knee);

    addOutlined(
      knee,
      sculptLoft(
        [
          { y: -0.34, rx: 0.048, rz: 0.052 },
          { y: -0.18, rx: 0.064, rz: 0.066 },
          { y: 0.01, rx: 0.06, rz: 0.062 },
        ],
        { radialSegments: 14, curveSubdivs: 1 },
      ),
      pantsMat,
      0.0085,
    );

    // Sturdy boot anchored cleanly to ground y = 0
    const bootGeo = sculptLoft(
      [
        { y: -0.425, rx: 0.054, rz: 0.115, oz: 0.042, squareness: 0.25 },
        { y: -0.36, rx: 0.052, rz: 0.105, oz: 0.036, squareness: 0.22 },
        { y: -0.28, rx: 0.056, rz: 0.062, oz: 0 },
      ],
      { radialSegments: 14, curveSubdivs: 1 },
    );
    addOutlined(knee, bootGeo, bootMat, 0.007);

    return { hip, knee };
  };

  const legL = createLeg(-1);
  const legR = createLeg(1);

  const triangleCount = countTriangles(group);
  let lastBlink = false;

  const setAction = (action: NpcAction, timeSec: number, progress = 0): void => {
    const blinkCycle = timeSec % 4.6;
    const blink = blinkCycle > 4.45 && blinkCycle < 4.58;
    if (blink !== lastBlink) {
      lastBlink = blink;
      paintMascFace256(fctx, pal, blink);
      faceTex.needsUpdate = true;
    }

    pelvis.position.y = 0.88;
    pelvis.rotation.set(0, 0, 0);
    torso.rotation.set(0, 0, 0);
    head.rotation.set(0, 0, 0);
    // Natural relaxed arms-at-sides pose with inward palms (ZERO zombie palms-up default!)
    armL.sh.rotation.set(0.06, 0, -0.14);
    armL.el.rotation.set(-0.28, 0, 0);
    armL.hand.rotation.set(0, Math.PI * 0.48, 0);
    armR.sh.rotation.set(0.06, 0, 0.14);
    armR.el.rotation.set(-0.28, 0, 0);
    armR.hand.rotation.set(0, -Math.PI * 0.48, 0);
    legL.hip.rotation.set(0, 0, 0);
    legL.knee.rotation.set(0, 0, 0);
    legR.hip.rotation.set(0, 0, 0);
    legR.knee.rotation.set(0, 0, 0);

    let velZ = 0;

    if (action === 'walk' || action === 'paceFire') {
      const wc = computeWalkCycle(timeSec, 4.9, 0.4);
      pelvis.position.y = 0.88 + wc.hipBobY;
      pelvis.rotation.set(0, wc.hipYawY, wc.hipSwayZ);
      torso.rotation.y = wc.torsoTwistY;
      legL.hip.rotation.x = wc.leftLegX;
      legL.knee.rotation.x = wc.leftKneeX;
      legR.hip.rotation.x = wc.rightLegX;
      legR.knee.rotation.x = wc.rightKneeX;
      armL.sh.rotation.set(wc.leftArmX * 0.72, 0, -0.14);
      armL.el.rotation.set(-0.42, 0, 0);
      armR.sh.rotation.set(wc.rightArmX * 0.72, 0, 0.14);
      armR.el.rotation.set(-0.42, 0, 0);
      velZ = 0.85;
    } else if (action === 'sit' || action === 'sitByFire') {
      // Grounded seated pose on mossy stone with forearms resting down toward knees
      pelvis.position.y = 0.46;
      torso.rotation.x = 0.16 + Math.sin(timeSec * 1.4) * 0.025;
      head.rotation.x = -0.06 + Math.sin(timeSec * 0.9) * 0.04;
      legL.hip.rotation.x = -1.32; legL.knee.rotation.x = 1.38;
      legR.hip.rotation.x = -1.32; legR.knee.rotation.x = 1.38;
      armL.sh.rotation.set(-0.46, 0.18, -0.16);
      armL.el.rotation.set(-0.82, 0, 0);
      armL.hand.rotation.set(0.32, Math.PI * 0.4, 0);
      armR.sh.rotation.set(-0.46, -0.18, 0.16);
      armR.el.rotation.set(-0.82, 0, 0);
      armR.hand.rotation.set(0.32, -Math.PI * 0.4, 0);
    } else if (action === 'aim') {
      // Authentic bladed two-handed weapon firing stance (elbows bent, stock tucked, ZERO floating gun)
      torso.rotation.y = -0.24;
      head.rotation.y = 0.18;
      armR.sh.rotation.set(-1.12, -0.12, 0.18);
      armR.el.rotation.set(-0.52, 0, -0.12);
      armR.hand.rotation.set(0.18, -0.12, 0);
      armL.sh.rotation.set(-1.02, 0.56, -0.18);
      armL.el.rotation.set(-0.68, 0, 0.08);
      armL.hand.rotation.set(0.25, 0.55, 0);
      legL.hip.rotation.x = -0.12;
      legR.hip.rotation.x = 0.14;
    } else if (action === 'guardWeapon') {
      // Combat-ready grip stance holding spear, sword, or wooden copy rifle across chest/waist
      torso.rotation.y = -0.18;
      armR.sh.rotation.set(-0.58, -0.08, 0.22);
      armR.el.rotation.set(-0.92, 0, 0);
      armR.hand.rotation.set(0.0, 0.0, 0);
      armL.sh.rotation.set(-0.42, 0.36, -0.2);
      armL.el.rotation.set(-0.88, 0, 0);
      legL.hip.rotation.x = -0.08;
      legR.hip.rotation.x = 0.08;
    } else if (action === 'lungeStrike') {
      const l = Math.sin(Math.min(1, progress) * Math.PI);
      torso.rotation.x = 0.22 * l;
      torso.rotation.y = -0.28 + 0.55 * progress;
      armR.sh.rotation.set(-1.25 + l * 0.45, -0.1, 0.18);
      armR.el.rotation.set(-0.42, 0, 0);
      armR.hand.rotation.set(0, -0.15, 0);
      armL.sh.rotation.set(-0.35, 0.18, -0.34);
      armL.el.rotation.set(-0.78, 0, 0);
      legL.hip.rotation.x = -0.36 * l;
      legR.hip.rotation.x = 0.3 * l;
      velZ = 1.2 * l;
    } else if (action === 'recoilBack') {
      const r = Math.sin(Math.min(1, progress) * Math.PI);
      torso.rotation.x = -0.28 * r;
      armL.sh.rotation.set(-0.58 * r, 0.25, -0.22);
      armL.el.rotation.set(-1.12, 0, 0);
      armR.sh.rotation.set(-0.52 * r, -0.25, 0.22);
      armR.el.rotation.set(-1.08, 0, 0);
    } else if (action === 'smash') {
      // Dramatic overhead two-handed downward rock smash
      const slam = Math.min(1, Math.max(0, progress));
      const swing = slam < 0.42 ? -slam / 0.42 : 1.0 - (1.0 - (slam - 0.42) / 0.58) * 1.65;
      torso.rotation.x = 0.25 + Math.max(0, swing) * 0.42;
      armR.sh.rotation.set(-1.95 + Math.max(0, swing) * 1.25, 0, 0.16);
      armR.el.rotation.set(-0.58, 0, 0);
      armR.hand.rotation.set(0, 0, 0);
      armL.sh.rotation.set(-1.82 + Math.max(0, swing) * 1.15, 0, -0.16);
      armL.el.rotation.set(-0.62, 0, 0);
      legL.hip.rotation.x = -0.35;
      legL.knee.rotation.x = 0.45;
      legR.hip.rotation.x = 0.22;
    } else if (action === 'handOverWater') {
      // Palms facing DOWN over the floating water square (elbows naturally bent, NEVER zombie arms!)
      torso.rotation.x = 0.2;
      head.rotation.x = 0.34;
      armL.sh.rotation.set(-0.58, 0.26, -0.22);
      armL.el.rotation.set(-0.92 + Math.sin(timeSec * 2.9) * 0.08, 0, 0);
      armL.hand.rotation.set(0.62, Math.PI * 0.22, 0);
      armR.sh.rotation.set(-0.58, -0.26, 0.22);
      armR.el.rotation.set(-0.92 + Math.cos(timeSec * 2.6) * 0.08, 0, 0);
      armR.hand.rotation.set(0.62, -Math.PI * 0.22, 0);
    } else if (action === 'flipSwitch') {
      armR.sh.rotation.set(-0.78 + Math.sin(progress * Math.PI) * 0.18, -0.08, 0.14);
      armR.el.rotation.set(-0.78, 0, 0);
      armR.hand.rotation.set(0.15, -0.18, 0);
      armL.sh.rotation.set(-0.22, 0.1, -0.22);
      armL.el.rotation.set(-0.62, 0, 0);
    } else if (action === 'sinkIntoSoil') {
      const d = Math.max(0, Math.min(1, progress));
      pelvis.position.y = 0.88 - d * 1.15;
      torso.rotation.x = -0.15 * d;
      armL.sh.rotation.set(-0.18, 0, -0.28 - d * 0.2);
      armR.sh.rotation.set(-0.18, 0, 0.28 + d * 0.2);
      armL.el.rotation.set(-0.6, 0, 0);
      armR.el.rotation.set(-0.6, 0, 0);
    } else if (action === 'ghostEcho') {
      // Eerie slumped Silent Hill silhouette with drooping shoulders & bent elbows
      pelvis.position.y = 0.88 + Math.sin(timeSec * 2.2) * 0.045;
      torso.rotation.x = 0.12;
      head.rotation.x = 0.2;
      armR.sh.rotation.set(0.08, 0, 0.16);
      armR.el.rotation.set(-0.34, 0, 0);
      armL.sh.rotation.set(0.08, 0, -0.16);
      armL.el.rotation.set(-0.34, 0, 0);
    } else {
      torso.rotation.x = Math.sin(timeSec * 1.8) * 0.025;
    }

    if (cloakCloth) {
      cloakCloth.update(
        timeSec,
        () => [0, 0, velZ],
        (t, u, v) => [
          Math.sin(t * 2.8 + u * 4.2) * (1.2 + v * 1.4),
          0,
          Math.cos(t * 2.1 + u * 3.1) * 0.8 - 1.4 * v,
        ],
      );
    }
  };

  const setOpacity = (opacity: number): void => {
    for (const m of celMats) {
      m.transparent = opacity < 0.99;
      if (m.uniforms.uOpacity) m.uniforms.uOpacity.value = opacity;
    }
  };

  const attachWeapon = (weaponObj: THREE.Object3D): void => {
    rightHandSocket.clear();
    rightHandSocket.add(weaponObj);
  };

  const attachLeftWeapon = (weaponObj: THREE.Object3D): void => {
    leftHandSocket.clear();
    leftHandSocket.add(weaponObj);
  };

  const setEnvironment = (env: Parameters<typeof updateCelEnvironment>[1]): void => {
    updateCelEnvironment(celMats, env);
  };

  return {
    group,
    weaponMount,
    rightHandSocket,
    leftHandSocket,
    triangleCount,
    attachWeapon,
    attachLeftWeapon,
    setAction,
    setOpacity,
    setEnvironment,
    dispose: () => {
      if (cloakCloth) cloakCloth.dispose();
      for (const d of disposables) d.dispose();
    },
  };
}
