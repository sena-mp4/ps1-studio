import type * as THREE from 'three';
import type { StageId } from './timeline.ts';

export interface CameraShot {
  pos: [number, number, number];
  look: [number, number, number];
  fov?: number;
}

export interface StageDescriptor {
  id: StageId;
  root: THREE.Group;
  backgroundHex: number;
  fogColorHex: number;
  fogDensity: number;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function smoothstep01(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
}

/**
 * Pure helper: interpolates two CameraShot descriptors cleanly for rapid cuts or smooth tracks.
 */
export function interpolateCameraShot(a: CameraShot, b: CameraShot, t: number): CameraShot {
  const e = smoothstep01(t);
  return {
    pos: [lerp(a.pos[0], b.pos[0], e), lerp(a.pos[1], b.pos[1], e), lerp(a.pos[2], b.pos[2], e)],
    look: [lerp(a.look[0], b.look[0], e), lerp(a.look[1], b.look[1], e), lerp(a.look[2], b.look[2], e)],
    fov: lerp(a.fov ?? 46, b.fov ?? 46, e),
  };
}

/**
 * Applies a CameraShot to a Three.js PerspectiveCamera with optional subtle handheld breathing.
 */
export function applyCameraShot(
  camera: THREE.PerspectiveCamera,
  shot: CameraShot,
  timeSec = 0,
  sway = 0.02,
): void {
  const sx = Math.sin(timeSec * 0.85) * sway;
  const sy = Math.cos(timeSec * 1.1) * sway * 0.65;
  camera.position.set(shot.pos[0] + sx, shot.pos[1] + sy, shot.pos[2]);
  camera.lookAt(shot.look[0], shot.look[1], shot.look[2]);
  if (shot.fov !== undefined && Math.abs(camera.fov - shot.fov) > 0.05) {
    camera.fov = shot.fov;
    camera.updateProjectionMatrix();
  }
}

/**
 * Activates one named stage root and synchronizes scene background + exponential fog.
 */
export function activateStage(
  scene: THREE.Scene,
  fog: THREE.FogExp2,
  stages: StageDescriptor[],
  activeStageId: StageId,
): void {
  for (const s of stages) {
    const isActive = s.id === activeStageId;
    s.root.visible = isActive;
    if (isActive) {
      if (scene.background && 'setHex' in scene.background) {
        (scene.background as THREE.Color).setHex(s.backgroundHex);
      }
      fog.color.setHex(s.fogColorHex);
      fog.density = s.fogDensity;
    }
  }
}
