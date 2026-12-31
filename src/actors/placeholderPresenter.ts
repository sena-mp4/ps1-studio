import * as THREE from 'three';
import { createFabricTexture, createPixelFaceTexture } from '../engine/canvasTextures.ts';
import { createPs1Material } from '../engine/ps1Materials.ts';
import type { PoseName } from '../engine/timeline.ts';
import type { Ps1ActorRig } from './actorRig.ts';

interface PoseTargets {
  leftArmZ: number;
  leftArmX: number;
  rightArmZ: number;
  rightArmX: number;
  headX: number;
  headZ: number;
  torsoX: number;
  bobOffset: number;
}

const POSE_MAP: Record<PoseName, PoseTargets> = {
  idle: {
    leftArmZ: 0.18,
    leftArmX: 0.05,
    rightArmZ: -0.18,
    rightArmX: 0.05,
    headX: 0,
    headZ: 0,
    torsoX: 0,
    bobOffset: 0,
  },
  explain: {
    leftArmZ: 0.58,
    leftArmX: -0.65,
    rightArmZ: -0.52,
    rightArmX: -0.45,
    headX: -0.05,
    headZ: 0.06,
    torsoX: 0.04,
    bobOffset: 0.03,
  },
  point: {
    leftArmZ: 0.25,
    leftArmX: 0.1,
    rightArmZ: -1.35,
    rightArmX: -0.35,
    headX: -0.03,
    headZ: -0.08,
    torsoX: 0.05,
    bobOffset: 0.02,
  },
  excited: {
    leftArmZ: 1.45,
    leftArmX: -0.25,
    rightArmZ: -1.45,
    rightArmX: -0.25,
    headX: -0.12,
    headZ: 0,
    torsoX: -0.05,
    bobOffset: 0.08,
  },
  thinking: {
    leftArmZ: 0.22,
    leftArmX: 0.08,
    rightArmZ: -0.75,
    rightArmX: -1.25,
    headX: 0.12,
    headZ: 0.14,
    torsoX: 0.06,
    bobOffset: -0.01,
  },
  surprised: {
    leftArmZ: 0.95,
    leftArmX: -0.45,
    rightArmZ: -0.95,
    rightArmX: -0.45,
    headX: -0.16,
    headZ: 0,
    torsoX: -0.08,
    bobOffset: 0.06,
  },
};

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Clean low-poly placeholder presenter (~220 triangles) implementing Ps1ActorRig.
 */
export function createPlaceholderPresenter(): Ps1ActorRig {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const suitTex = track(createFabricTexture('#2f5d96', '#214573'));
  const faceTex = track(createPixelFaceTexture());

  const suitMat = track(createPs1Material({ map: suitTex }));
  const shirtMat = track(createPs1Material({ color: 0xe6eaf2 }));
  const skinMat = track(createPs1Material({ color: 0xe7b992 }));
  const faceMat = track(createPs1Material({ map: faceTex }));
  const hairMat = track(createPs1Material({ color: 0x2a1f1c }));
  const pantsMat = track(createPs1Material({ color: 0x1f2233 }));
  const shoeMat = track(createPs1Material({ color: 0x14151f }));
  const mouthMat = track(createPs1Material({ color: 0x3b1219 }));
  const tieMat = track(createPs1Material({ color: 0xe84855 }));

  // Legs
  const legGeo = track(new THREE.BoxGeometry(0.24, 0.72, 0.24));
  const leftLeg = new THREE.Mesh(legGeo, pantsMat);
  leftLeg.position.set(-0.16, 0.36, 0);
  const rightLeg = new THREE.Mesh(legGeo, pantsMat);
  rightLeg.position.set(0.16, 0.36, 0);
  group.add(leftLeg, rightLeg);

  const shoeGeo = track(new THREE.BoxGeometry(0.26, 0.14, 0.38));
  const leftShoe = new THREE.Mesh(shoeGeo, shoeMat);
  leftShoe.position.set(-0.16, 0.07, 0.06);
  const rightShoe = new THREE.Mesh(shoeGeo, shoeMat);
  rightShoe.position.set(0.16, 0.07, 0.06);
  group.add(leftShoe, rightShoe);

  // Torso pivot
  const torsoPivot = new THREE.Group();
  torsoPivot.position.set(0, 0.72, 0);
  group.add(torsoPivot);

  const torsoGeo = track(new THREE.BoxGeometry(0.64, 0.76, 0.36));
  const torsoMesh = new THREE.Mesh(torsoGeo, suitMat);
  torsoMesh.position.y = 0.38;
  torsoPivot.add(torsoMesh);

  // Crisp shirt triangle & tie accent
  const shirtGeo = track(new THREE.BoxGeometry(0.24, 0.32, 0.38));
  const shirtMesh = new THREE.Mesh(shirtGeo, shirtMat);
  shirtMesh.position.set(0, 0.56, 0.01);
  torsoPivot.add(shirtMesh);

  const tieGeo = track(new THREE.BoxGeometry(0.08, 0.34, 0.4));
  const tieMesh = new THREE.Mesh(tieGeo, tieMat);
  tieMesh.position.set(0, 0.46, 0.01);
  torsoPivot.add(tieMesh);

  // Arms
  const armGeo = track(new THREE.BoxGeometry(0.18, 0.62, 0.18));
  const handGeo = track(new THREE.BoxGeometry(0.16, 0.16, 0.16));

  const leftArmPivot = new THREE.Group();
  leftArmPivot.position.set(-0.42, 0.68, 0);
  const leftArmMesh = new THREE.Mesh(armGeo, suitMat);
  leftArmMesh.position.y = -0.26;
  const leftHand = new THREE.Mesh(handGeo, skinMat);
  leftHand.position.y = -0.6;
  leftArmPivot.add(leftArmMesh, leftHand);
  torsoPivot.add(leftArmPivot);

  const rightArmPivot = new THREE.Group();
  rightArmPivot.position.set(0.42, 0.68, 0);
  const rightArmMesh = new THREE.Mesh(armGeo, suitMat);
  rightArmMesh.position.y = -0.26;
  const rightHand = new THREE.Mesh(handGeo, skinMat);
  rightHand.position.y = -0.6;
  rightArmPivot.add(rightArmMesh, rightHand);
  torsoPivot.add(rightArmPivot);

  // Head pivot
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.78, 0);
  torsoPivot.add(headPivot);

  const headGeo = track(new THREE.BoxGeometry(0.56, 0.56, 0.52));
  const headMesh = new THREE.Mesh(headGeo, [
    skinMat,
    skinMat,
    hairMat,
    skinMat,
    faceMat,
    hairMat,
  ]);
  headMesh.position.y = 0.28;
  headPivot.add(headMesh);

  // Low-poly hair cap
  const hairCapGeo = track(new THREE.BoxGeometry(0.6, 0.16, 0.56));
  const hairCap = new THREE.Mesh(hairCapGeo, hairMat);
  hairCap.position.set(0, 0.56, -0.02);
  headPivot.add(hairCap);

  // Animated lip-sync mouth block
  const mouthGeo = track(new THREE.BoxGeometry(0.2, 0.08, 0.06));
  const mouthMesh = new THREE.Mesh(mouthGeo, mouthMat);
  mouthMesh.position.set(0, 0.14, 0.26);
  headPivot.add(mouthMesh);

  const setPose = (
    pose: PoseName,
    blendProgress = 1,
    prevPose: PoseName = pose,
    timeSec = 0,
  ): void => {
    const a = POSE_MAP[prevPose];
    const b = POSE_MAP[pose];
    const t = Math.max(0, Math.min(1, blendProgress));
    const breath = Math.sin(timeSec * 2.6) * 0.025;

    leftArmPivot.rotation.z = lerp(a.leftArmZ, b.leftArmZ, t) + breath;
    leftArmPivot.rotation.x = lerp(a.leftArmX, b.leftArmX, t);
    rightArmPivot.rotation.z = lerp(a.rightArmZ, b.rightArmZ, t) - breath;
    rightArmPivot.rotation.x = lerp(a.rightArmX, b.rightArmX, t);

    headPivot.rotation.x = lerp(a.headX, b.headX, t) + breath * 0.5;
    headPivot.rotation.z = lerp(a.headZ, b.headZ, t);
    torsoPivot.rotation.x = lerp(a.torsoX, b.torsoX, t);
    torsoPivot.position.y = 0.72 + lerp(a.bobOffset, b.bobOffset, t) + Math.abs(breath) * 0.4;
  };

  const setMouthOpen = (amount: number): void => {
    const clamped = Math.max(0, Math.min(1, amount));
    mouthMesh.scale.y = 0.45 + clamped * 1.9;
    mouthMesh.scale.x = 0.9 + clamped * 0.25;
  };

  const lookAt = (target: THREE.Vector3): void => {
    const localTarget = target.clone();
    torsoPivot.worldToLocal(localTarget);
    const yaw = Math.atan2(localTarget.x, localTarget.z);
    headPivot.rotation.y = Math.max(-0.55, Math.min(0.55, yaw * 0.6));
  };

  const dispose = (): void => {
    for (const d of disposables) {
      d.dispose();
    }
  };

  return { group, setPose, setMouthOpen, lookAt, dispose };
}
