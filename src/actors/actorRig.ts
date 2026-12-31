import type * as THREE from 'three';
import type { PoseName } from '../engine/timeline.ts';

/**
 * Swappable PS1 actor rig contract so custom mascots can drop in without engine rewrites.
 */
export interface Ps1ActorRig {
  readonly group: THREE.Group;
  setPose(pose: PoseName, blendProgress?: number, prevPose?: PoseName, timeSec?: number): void;
  setMouthOpen(amount: number): void;
  lookAt(target: THREE.Vector3): void;
  dispose(): void;
}
