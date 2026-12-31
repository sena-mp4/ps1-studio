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

/** Optional 15fps stepped character time quantization against smooth 30fps camera motion. */
export function stepTimeFps(timeSec: number, fps = 15): number {
  if (fps <= 0) return timeSec;
  return Math.floor(timeSec * fps) / fps;
}

export interface WalkCycleState {
  leftLegX: number;
  rightLegX: number;
  leftArmX: number;
  rightArmX: number;
  hipBobY: number;
  hipSwayZ: number;
  torsoTwistY: number;
}

/** Deterministic stylized walk cycle with natural hip sway and arm counter-swing. */
export function computeWalkCycle(timeSec: number, speed = 5.4, stride = 0.38): WalkCycleState {
  const p = timeSec * speed;
  const s = Math.sin(p);
  const c = Math.cos(p);
  return {
    leftLegX: s * stride,
    rightLegX: -s * stride,
    leftArmX: -s * stride * 0.65,
    rightArmX: s * stride * 0.65,
    hipBobY: Math.abs(c) * 0.028,
    hipSwayZ: s * 0.048,
    torsoTwistY: -s * 0.095,
  };
}
