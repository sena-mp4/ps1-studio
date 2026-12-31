import type * as THREE from 'three';

export type Vec3 = [number, number, number];

export type ShotMode =
  | 'dolly-in'
  | 'dolly-out'
  | 'tracking-shot'
  | 'snap-zoom'
  | 'whip-pan'
  | 'orbit-arc'
  | 'prop-pov'
  | 'insert-cut'
  | 'shot-reverse-shot'
  | 'low-dutch'
  | 'static-lock';

export interface CameraKeyframe {
  pos: Vec3;
  look: Vec3;
  fov?: number;
  rollRad?: number;
}

export interface CameraImpact {
  /** Normalized beat progress (0..1) where shake starts */
  at: number;
  /** Duration in normalized beat progress */
  duration: number;
  /** Shake amplitude in world units */
  amp: number;
}

export interface CameraSubShot {
  id: string;
  mode: ShotMode;
  from: number;
  to: number;
  start: CameraKeyframe;
  end?: CameraKeyframe;
  /** Optional orbit center + angle span (radians) when mode === 'orbit-arc' */
  orbitCenter?: Vec3;
  orbitRadius?: number;
  orbitHeight?: number;
  orbitStartAngle?: number;
  orbitEndAngle?: number;
  /** Subtle handheld breathing sway magnitude */
  sway?: number;
  /** Extra FOV punch when caption chunk hits a GOLD phrase */
  snapZoomOnGold?: boolean;
  /** Optional deterministic impact shake triggers */
  impacts?: CameraImpact[];
}

export interface EvaluatedCameraState {
  subshotId: string;
  mode: ShotMode;
  localProgress: number;
  pos: Vec3;
  look: Vec3;
  fov: number;
  rollRad: number;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function clamp01(t: number): number {
  return Math.max(0, Math.min(1, t));
}

function easeSmooth(t: number): number {
  const x = clamp01(t);
  return x * x * (3 - 2 * x);
}

function easeWhip(t: number): number {
  const x = clamp01(t);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

function easeSnap(t: number): number {
  const x = clamp01(t);
  return 1 - Math.pow(1 - x, 4);
}

/**
 * Pure deterministic camera director: evaluates active sub-shot, movement curve,
 * gold-phrase snap-zoom punch, handheld breathing, and impact shake envelopes.
 */
export function evaluateCameraShot(
  subshots: CameraSubShot[],
  beatProgress: number,
  timeSec: number,
  isGoldCaption = false,
): EvaluatedCameraState {
  if (subshots.length === 0) {
    throw new Error('evaluateCameraShot requires at least one subshot.');
  }

  const bp = clamp01(beatProgress);
  let active = subshots[subshots.length - 1]!;
  for (const shot of subshots) {
    if (bp >= shot.from && bp <= shot.to) {
      active = shot;
      break;
    }
    if (bp < shot.from) {
      active = shot;
      break;
    }
  }

  const span = Math.max(0.0001, active.to - active.from);
  const rawLocal = clamp01((bp - active.from) / span);
  const eased =
    active.mode === 'whip-pan'
      ? easeWhip(rawLocal)
      : active.mode === 'snap-zoom'
        ? easeSnap(rawLocal)
        : active.mode === 'static-lock'
          ? 0
          : easeSmooth(rawLocal);

  const end = active.end ?? active.start;
  let pos: Vec3;
  let look: Vec3 = [
    lerp(active.start.look[0], end.look[0], eased),
    lerp(active.start.look[1], end.look[1], eased),
    lerp(active.start.look[2], end.look[2], eased),
  ];

  if (active.mode === 'orbit-arc' && active.orbitCenter) {
    const r = active.orbitRadius ?? 2.6;
    const h = active.orbitHeight ?? 1.5;
    const a = lerp(active.orbitStartAngle ?? 0, active.orbitEndAngle ?? Math.PI * 0.4, eased);
    pos = [
      active.orbitCenter[0] + Math.sin(a) * r,
      h,
      active.orbitCenter[2] + Math.cos(a) * r,
    ];
    look = active.orbitCenter;
  } else {
    pos = [
      lerp(active.start.pos[0], end.pos[0], eased),
      lerp(active.start.pos[1], end.pos[1], eased),
      lerp(active.start.pos[2], end.pos[2], eased),
    ];
  }

  let fov = lerp(active.start.fov ?? 46, end.fov ?? active.start.fov ?? 46, eased);
  let rollRad = lerp(active.start.rollRad ?? 0, end.rollRad ?? active.start.rollRad ?? 0, eased);

  // Subtle rhythmic snap-zoom punch on GOLD emphasis captions
  if (isGoldCaption && active.snapZoomOnGold !== false && active.mode !== 'static-lock') {
    fov = Math.max(30, fov - 4.2);
  }

  // Deterministic handheld breathing sway
  const sway = active.sway ?? (active.mode === 'static-lock' ? 0 : 0.015);
  if (sway > 0) {
    pos = [
      pos[0] + Math.sin(timeSec * 0.92) * sway,
      pos[1] + Math.cos(timeSec * 1.18) * sway * 0.65,
      pos[2],
    ];
  }

  // Deterministic high-frequency impact shakes (gunshot, barrier zap, lightning, camera smash)
  if (active.impacts) {
    for (const imp of active.impacts) {
      if (bp >= imp.at && bp <= imp.at + imp.duration) {
        const ip = (bp - imp.at) / Math.max(0.001, imp.duration);
        const decay = (1 - ip) * (1 - ip);
        pos = [
          pos[0] + Math.sin(timeSec * 82.0) * imp.amp * decay,
          pos[1] + Math.cos(timeSec * 97.0) * imp.amp * decay * 0.85,
          pos[2],
        ];
        rollRad += Math.sin(timeSec * 64.0) * imp.amp * 0.35 * decay;
      }
    }
  }

  return {
    subshotId: active.id,
    mode: active.mode,
    localProgress: rawLocal,
    pos,
    look,
    fov,
    rollRad,
  };
}

/** Applies evaluated director shot state cleanly to a Three.js PerspectiveCamera. */
export function applyDirectedCamera(
  camera: THREE.PerspectiveCamera,
  state: EvaluatedCameraState,
): void {
  camera.position.set(state.pos[0], state.pos[1], state.pos[2]);
  camera.up.set(0, 1, 0);
  camera.lookAt(state.look[0], state.look[1], state.look[2]);
  if (Math.abs(state.rollRad) > 0.0005) {
    camera.rotateZ(state.rollRad);
  }
  if (Math.abs(camera.fov - state.fov) > 0.04) {
    camera.fov = state.fov;
    camera.updateProjectionMatrix();
  }
}
