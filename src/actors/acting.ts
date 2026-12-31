export type PresenterExpression =
  | 'calm'
  | 'suspicious'
  | 'frown'
  | 'wide-shock'
  | 'side-glance'
  | 'intense';

export type PresenterAct =
  | 'idle'
  | 'walkTo'
  | 'leanIntoLens'
  | 'raiseOpenPalm'
  | 'pointAtProp'
  | 'weightShift'
  | 'turnOverShoulder';

/** Classic animation anticipation + snap-in curve (pure, deterministic). */
export function easeAnticipate(t: number, amount = 0.14): number {
  const x = Math.max(0, Math.min(1, t));
  if (x < 0.25) {
    const u = x / 0.25;
    return -amount * Math.sin(u * Math.PI);
  }
  const u = (x - 0.25) / 0.75;
  return 1 - Math.pow(1 - u, 3);
}

/** Gentle overshoot settle curve (back-out easing). */
export function easeOvershoot(t: number, s = 1.45): number {
  const x = Math.max(0, Math.min(1, t)) - 1;
  return 1 + (s + 1) * x * x * x + s * x * x;
}

/** Optional stepped time quantization (0 disables stepping for silky 30fps biomechanics). */
export function stepTimeFps(timeSec: number, fps = 0): number {
  if (fps <= 0) return timeSec;
  return Math.floor(timeSec * fps) / fps;
}

export interface WalkCycleState {
  leftLegX: number;
  rightLegX: number;
  leftKneeX: number;
  rightKneeX: number;
  leftAnkleX: number;
  rightAnkleX: number;
  leftArmX: number;
  rightArmX: number;
  hipBobY: number;
  hipSwayZ: number;
  hipYawY: number;
  torsoTwistY: number;
  headStabilizeY: number;
}

/**
 * Full deterministic biomechanical walk cycle:
 * pelvis vertical double-frequency bob, lateral sway & yaw counter-rotation,
 * alternating hip swing, realistic knee bend on recovery phase, ankle roll/plant,
 * opposite arm counter-swing, and gentle head stabilization.
 */
export function computeWalkCycle(timeSec: number, speed = 5.4, stride = 0.42): WalkCycleState {
  const p = timeSec * speed;
  const s = Math.sin(p);
  const c = Math.cos(p);

  // Knee bends mostly while swinging forward (positive lift)
  const leftSwing = Math.max(0, c);
  const rightSwing = Math.max(0, -c);

  return {
    leftLegX: -s * stride,
    rightLegX: s * stride,
    leftKneeX: leftSwing * stride * 1.18 + Math.max(0, s) * 0.08,
    rightKneeX: rightSwing * stride * 1.18 + Math.max(0, -s) * 0.08,
    leftAnkleX: -leftSwing * 0.24 + Math.max(0, s) * 0.14,
    rightAnkleX: -rightSwing * 0.24 + Math.max(0, -s) * 0.14,
    leftArmX: s * stride * 0.62,
    rightArmX: -s * stride * 0.62,
    hipBobY: Math.abs(c) * 0.036 - 0.014,
    hipSwayZ: s * 0.052,
    hipYawY: s * 0.095,
    torsoTwistY: -s * 0.135,
    headStabilizeY: s * 0.04,
  };
}
