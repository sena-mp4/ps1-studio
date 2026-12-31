/**
 * Pure deterministic physics & secondary-motion math library (zero Three.js / DOM imports).
 * Every solver is a pure function of `timeSec`, guaranteeing identical frame-exact poses
 * when scrubbing via `window.seek(t)` or rendering headless in Playwright.
 */

export interface Vec3Tuple {
  x: number;
  y: number;
  z: number;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function seededNoise(seed: number): number {
  const s = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

/**
 * Deterministic 1D spring-damper solver for secondary action (hair sway, earring lag, branch bounce).
 * Integrates over a fixed lookback window starting from equilibrium so scrubbing is 100% pure.
 */
export function solveSpringDamper1D(
  targetFn: (t: number) => number,
  timeSec: number,
  omega = 12.0,
  zeta = 0.45,
  lookbackSec = 0.55,
  dt = 1 / 60,
): number {
  const steps = Math.max(4, Math.ceil(lookbackSec / dt));
  const t0 = timeSec - steps * dt;
  let x = targetFn(t0);
  let v = 0;
  const k = omega * omega;
  const c = 2 * zeta * omega;

  for (let i = 1; i <= steps; i++) {
    const t = t0 + i * dt;
    const target = targetFn(t);
    const acc = k * (target - x) - c * v;
    v += acc * dt;
    x += v * dt;
  }
  return x;
}

/**
 * Deterministic 3D spring-damper solver for hair wing tips, pendant follow-through, and inertia.
 */
export function solveSpringDamper3D(
  targetFn: (t: number) => [number, number, number],
  timeSec: number,
  omega = 11.0,
  zeta = 0.42,
  lookbackSec = 0.5,
  dt = 1 / 60,
): [number, number, number] {
  const steps = Math.max(4, Math.ceil(lookbackSec / dt));
  const t0 = timeSec - steps * dt;
  const init = targetFn(t0);
  let x = init[0];
  let y = init[1];
  let z = init[2];
  let vx = 0;
  let vy = 0;
  let vz = 0;
  const k = omega * omega;
  const c = 2 * zeta * omega;

  for (let i = 1; i <= steps; i++) {
    const t = t0 + i * dt;
    const tgt = targetFn(t);
    vx += (k * (tgt[0] - x) - c * vx) * dt;
    vy += (k * (tgt[1] - y) - c * vy) * dt;
    vz += (k * (tgt[2] - z) - c * vz) * dt;
    x += vx * dt;
    y += vy * dt;
    z += vz * dt;
  }
  return [x, y, z];
}

export interface VerletRopeConfig {
  nodes: number;
  segmentLength: number;
  gravity?: number;
  damping?: number;
  constraintIters?: number;
  groundY?: number;
  /** Pin both ends (power cable / hanging ritual cord) or only node 0 (hanging chain) */
  pinEnd?: boolean;
}

/**
 * Deterministic Verlet chain rope/cable physics solver.
 * Produces natural catenary sag, wind-whipped sway, end-inertia, and hard length constraints.
 */
export function solveVerletRope(
  cfg: VerletRopeConfig,
  anchorStart: (t: number) => [number, number, number],
  anchorEnd: ((t: number) => [number, number, number]) | null,
  windFn: (t: number, nodeIdx: number) => [number, number, number],
  timeSec: number,
  warmupSec = 0.45,
  dt = 1 / 48,
): Array<[number, number, number]> {
  const n = Math.max(3, cfg.nodes);
  const segLen = cfg.segmentLength;
  const grav = cfg.gravity ?? -9.8;
  const damp = cfg.damping ?? 0.94;
  const iters = cfg.constraintIters ?? 6;
  const groundY = cfg.groundY ?? -100;

  const steps = Math.max(8, Math.ceil(warmupSec / dt));
  const t0 = timeSec - steps * dt;

  const s0 = anchorStart(t0);
  const e0: [number, number, number] = anchorEnd
    ? anchorEnd(t0)
    : [s0[0], s0[1] - segLen * (n - 1), s0[2]];

  const px = new Float64Array(n);
  const py = new Float64Array(n);
  const pz = new Float64Array(n);
  const ox = new Float64Array(n);
  const oy = new Float64Array(n);
  const oz = new Float64Array(n);

  // Seed along a subtle catenary sag for rapid clean convergence
  for (let i = 0; i < n; i++) {
    const f = i / (n - 1);
    const sag = Math.sin(f * Math.PI) * segLen * (n - 1) * 0.14;
    px[i] = ox[i] = s0[0] + (e0[0] - s0[0]) * f;
    py[i] = oy[i] = s0[1] + (e0[1] - s0[1]) * f - sag;
    pz[i] = oz[i] = s0[2] + (e0[2] - s0[2]) * f;
  }

  for (let step = 1; step <= steps; step++) {
    const t = t0 + step * dt;
    const sa = anchorStart(t);
    const ea = anchorEnd ? anchorEnd(t) : null;

    // Verlet integration step
    for (let i = 1; i < n; i++) {
      if (ea && cfg.pinEnd !== false && i === n - 1) continue;
      const vx = (px[i]! - ox[i]!) * damp;
      const vy = (py[i]! - oy[i]!) * damp;
      const vz = (pz[i]! - oz[i]!) * damp;
      ox[i] = px[i]!;
      oy[i] = py[i]!;
      oz[i] = pz[i]!;
      const w = windFn(t, i);
      px[i] = px[i]! + vx + w[0] * dt * dt;
      py[i] = py[i]! + vy + (grav + w[1]) * dt * dt;
      pz[i] = pz[i]! + vz + w[2] * dt * dt;
    }

    // Distance constraints + pins + ground clamp
    for (let it = 0; it < iters; it++) {
      px[0] = sa[0];
      py[0] = sa[1];
      pz[0] = sa[2];
      if (ea && cfg.pinEnd !== false) {
        px[n - 1] = ea[0];
        py[n - 1] = ea[1];
        pz[n - 1] = ea[2];
      }
      for (let i = 0; i < n - 1; i++) {
        const dx = px[i + 1]! - px[i]!;
        const dy = py[i + 1]! - py[i]!;
        const dz = pz[i + 1]! - pz[i]!;
        const d = Math.hypot(dx, dy, dz) || 1e-6;
        const diff = (d - segLen) / d;
        const pinA = i === 0;
        const pinB = Boolean(ea && cfg.pinEnd !== false && i + 1 === n - 1);
        if (pinA && !pinB) {
          px[i + 1] = px[i + 1]! - dx * diff;
          py[i + 1] = py[i + 1]! - dy * diff;
          pz[i + 1] = pz[i + 1]! - dz * diff;
        } else if (!pinA && pinB) {
          px[i] = px[i]! + dx * diff;
          py[i] = py[i]! + dy * diff;
          pz[i] = pz[i]! + dz * diff;
        } else if (!pinA && !pinB) {
          const half = diff * 0.5;
          px[i] = px[i]! + dx * half;
          py[i] = py[i]! + dy * half;
          pz[i] = pz[i]! + dz * half;
          px[i + 1] = px[i + 1]! - dx * half;
          py[i + 1] = py[i + 1]! - dy * half;
          pz[i + 1] = pz[i + 1]! - dz * half;
        }
      }
      for (let i = 1; i < n; i++) {
        if (py[i]! < groundY) py[i] = groundY;
      }
    }
  }

  const out: Array<[number, number, number]> = [];
  for (let i = 0; i < n; i++) {
    out.push([px[i]!, py[i]!, pz[i]!]);
  }
  return out;
}

export interface VerletClothConfig {
  cols: number;
  rows: number;
  restSpacingX: number;
  restSpacingY: number;
  gravity?: number;
  damping?: number;
  constraintIters?: number;
  /** Wrap top row around a circle (skirt/dress hem) vs flat banner/cloak */
  cylindricalRadius?: number;
  flareOut?: number;
  /** Optional cylinder push-out radius keeping cloth outside legs */
  colliderRadius?: number;
}

/**
 * Deterministic Verlet cloth grid solver (skirt hems, cloaks, surcoats, storm tarps).
 * Supports both flat hanging capes/banners and closed cylindrical skirt hems.
 */
export function solveVerletCloth(
  cfg: VerletClothConfig,
  originVelocityFn: (t: number) => [number, number, number],
  windFn: (t: number, u: number, v: number) => [number, number, number],
  timeSec: number,
  warmupSec = 0.36,
  dt = 1 / 48,
): Array<[number, number, number]> {
  const { cols, rows, restSpacingX, restSpacingY } = cfg;
  const count = cols * rows;
  const grav = cfg.gravity ?? -7.8;
  const damp = cfg.damping ?? 0.9;
  const iters = cfg.constraintIters ?? 4;
  const isCyl = Boolean(cfg.cylindricalRadius && cfg.cylindricalRadius > 0.001);
  const flare = cfg.flareOut ?? 0;

  const px = new Float64Array(count);
  const py = new Float64Array(count);
  const pz = new Float64Array(count);
  const ox = new Float64Array(count);
  const oy = new Float64Array(count);
  const oz = new Float64Array(count);

  const idx = (c: number, r: number): number => r * cols + (c % cols);

  // Rest configuration
  for (let r = 0; r < rows; r++) {
    const v = rows > 1 ? r / (rows - 1) : 0;
    for (let c = 0; c < cols; c++) {
      const i = idx(c, r);
      if (isCyl) {
        const ang = (c / cols) * Math.PI * 2;
        const rad = cfg.cylindricalRadius! + v * flare;
        px[i] = ox[i] = Math.sin(ang) * rad;
        py[i] = oy[i] = -r * restSpacingY;
        pz[i] = oz[i] = Math.cos(ang) * rad;
      } else {
        const x = (c - (cols - 1) * 0.5) * restSpacingX;
        px[i] = ox[i] = x;
        py[i] = oy[i] = -r * restSpacingY;
        pz[i] = oz[i] = -v * flare;
      }
    }
  }

  const steps = Math.max(6, Math.ceil(warmupSec / dt));
  const t0 = timeSec - steps * dt;

  const satisfy = (ia: number, ib: number, rest: number, pinA: boolean, pinB: boolean): void => {
    const dx = px[ib]! - px[ia]!;
    const dy = py[ib]! - py[ia]!;
    const dz = pz[ib]! - pz[ia]!;
    const d = Math.hypot(dx, dy, dz) || 1e-6;
    const diff = (d - rest) / d;
    if (pinA && !pinB) {
      px[ib] = px[ib]! - dx * diff;
      py[ib] = py[ib]! - dy * diff;
      pz[ib] = pz[ib]! - dz * diff;
    } else if (!pinA && pinB) {
      px[ia] = px[ia]! + dx * diff;
      py[ia] = py[ia]! + dy * diff;
      pz[ia] = pz[ia]! + dz * diff;
    } else if (!pinA && !pinB) {
      const h = diff * 0.5;
      px[ia] = px[ia]! + dx * h;
      py[ia] = py[ia]! + dy * h;
      pz[ia] = pz[ia]! + dz * h;
      px[ib] = px[ib]! - dx * h;
      py[ib] = py[ib]! - dy * h;
      pz[ib] = pz[ib]! - dz * h;
    }
  };

  for (let step = 1; step <= steps; step++) {
    const t = t0 + step * dt;
    const bodyVel = originVelocityFn(t);

    for (let r = 1; r < rows; r++) {
      const v = r / (rows - 1);
      for (let c = 0; c < cols; c++) {
        const i = idx(c, r);
        const vx = (px[i]! - ox[i]!) * damp;
        const vy = (py[i]! - oy[i]!) * damp;
        const vz = (pz[i]! - oz[i]!) * damp;
        ox[i] = px[i]!;
        oy[i] = py[i]!;
        oz[i] = pz[i]!;

        const u = c / Math.max(1, cols - 1);
        const w = windFn(t, u, v);
        // Drag opposite to actor locomotion velocity creates natural skirt/cloak trailing
        const ax = w[0] - bodyVel[0] * 3.8;
        const ay = grav + w[1];
        const az = w[2] - bodyVel[2] * 3.8;

        px[i] = px[i]! + vx + ax * dt * dt;
        py[i] = py[i]! + vy + ay * dt * dt;
        pz[i] = pz[i]! + vz + az * dt * dt;
      }
    }

    for (let it = 0; it < iters; it++) {
      // Horizontal constraints
      for (let r = 1; r < rows; r++) {
        const v = r / (rows - 1);
        const horzRest = isCyl
          ? 2 * Math.PI * (cfg.cylindricalRadius! + v * flare) / cols
          : restSpacingX * (1 + v * 0.12);
        const maxC = isCyl ? cols : cols - 1;
        for (let c = 0; c < maxC; c++) {
          satisfy(idx(c, r), idx(c + 1, r), horzRest, false, false);
        }
      }
      // Vertical structural constraints
      for (let r = 0; r < rows - 1; r++) {
        for (let c = 0; c < cols; c++) {
          satisfy(idx(c, r), idx(c, r + 1), restSpacingY, r === 0, false);
        }
      }
      // Soft cylinder collider push-out so cloth never clips inside thighs/hips
      if (cfg.colliderRadius && cfg.colliderRadius > 0) {
        const cr = cfg.colliderRadius;
        for (let r = 1; r < rows; r++) {
          const v = r / (rows - 1);
          const minR = cr + v * flare * 0.45;
          for (let c = 0; c < cols; c++) {
            const i = idx(c, r);
            if (isCyl) {
              const rad = Math.hypot(px[i]!, pz[i]!) || 1e-6;
              if (rad < minR) {
                const s = minR / rad;
                px[i] = px[i]! * s;
                pz[i] = pz[i]! * s;
              }
            } else if (pz[i]! > -cr * 0.35) {
              pz[i] = -cr * 0.35;
            }
          }
        }
      }
    }
  }

  const out: Array<[number, number, number]> = [];
  for (let i = 0; i < count; i++) {
    out.push([px[i]!, py[i]!, pz[i]!]);
  }
  return out;
}

export interface BuoyancyState {
  heaveY: number;
  pitchX: number;
  rollZ: number;
}

/**
 * Analytical multi-wave buoyancy solver computing vertical heave, pitch, and roll
 * for floating lotus flowers, twigs, and debris on water mirrors or puddles.
 */
export function evaluateBuoyancy(
  x: number,
  z: number,
  timeSec: number,
  waveAmp = 0.022,
  waveFreq = 2.4,
): BuoyancyState {
  const w1 = Math.sin(x * 3.1 + z * 2.2 + timeSec * waveFreq);
  const w2 = Math.cos(x * -2.6 + z * 3.8 + timeSec * (waveFreq * 1.37));
  const w3 = Math.sin((x * x + z * z) * 4.0 - timeSec * (waveFreq * 1.65)) * 0.45;
  const heaveY = (w1 * 0.48 + w2 * 0.34 + w3 * 0.25) * waveAmp;

  // Analytical partial derivatives drive authentic tilt along the water normal
  const dhdx =
    (Math.cos(x * 3.1 + z * 2.2 + timeSec * waveFreq) * 3.1 * 0.48 -
      Math.sin(x * -2.6 + z * 3.8 + timeSec * waveFreq * 1.37) * -2.6 * 0.34) *
    waveAmp;
  const dhdz =
    (Math.cos(x * 3.1 + z * 2.2 + timeSec * waveFreq) * 2.2 * 0.48 -
      Math.sin(x * -2.6 + z * 3.8 + timeSec * waveFreq * 1.37) * 3.8 * 0.34) *
    waveAmp;

  return {
    heaveY,
    pitchX: clamp(dhdz * 1.9, -0.28, 0.28),
    rollZ: clamp(-dhdx * 1.9, -0.28, 0.28),
  };
}

export interface SoftBodyScale {
  sx: number;
  sy: number;
  sz: number;
}

/**
 * Volume-preserving harmonic squash-and-stretch factor (branch warping, impact compression, wobbling water).
 */
export function evaluateSoftBodySquash(
  timeSec: number,
  pulseAmp = 0.08,
  pulseFreq = 4.2,
  phase = 0,
): SoftBodyScale {
  const s = Math.sin(timeSec * pulseFreq + phase) * pulseAmp;
  const sy = Math.max(0.55, 1 + s);
  const radial = 1 / Math.sqrt(sy);
  return { sx: radial, sy, sz: radial };
}

export interface RagdollPartSpec {
  id: string;
  initialPos: [number, number, number];
  initialRot: [number, number, number];
  /** Initial linear impulse on collapse */
  impulse: [number, number, number];
  /** Initial angular spin velocity on collapse */
  spin: [number, number, number];
  /** Settled resting pitch/roll orientation after stopping on ground */
  restRot: [number, number, number];
  /** Vertical half-height above ground when resting flat */
  restRadius: number;
  seed: number;
}

export interface RagdollPartPose {
  id: string;
  pos: [number, number, number];
  rot: [number, number, number];
  bounces: number;
}

/**
 * Deterministic controlled semi-ragdoll collapse solver.
 * Computes exact gravity fall, ground bounce restitution, sliding friction, and settle
 * orientation per part so the 12-legged stone construct realistically crashes into mud.
 */
export function solveSemiRagdollPart(
  spec: RagdollPartSpec,
  elapsedSec: number,
  groundY = 0,
  gravity = -9.8,
  restitution = 0.26,
): RagdollPartPose {
  if (elapsedSec <= 0) {
    return {
      id: spec.id,
      pos: [...spec.initialPos],
      rot: [...spec.initialRot],
      bounces: 0,
    };
  }

  const dt = 1 / 60;
  const steps = Math.min(240, Math.ceil(elapsedSec / dt));
  const floorY = groundY + spec.restRadius;

  let x = spec.initialPos[0];
  let y = spec.initialPos[1];
  let z = spec.initialPos[2];
  let vx = spec.impulse[0];
  let vy = spec.impulse[1];
  let vz = spec.impulse[2];

  let rx = spec.initialRot[0];
  let ry = spec.initialRot[1];
  let rz = spec.initialRot[2];
  let wx = spec.spin[0];
  let wy = spec.spin[1];
  let wz = spec.spin[2];

  let bounces = 0;
  const jitter = (seededNoise(spec.seed) - 0.5) * 0.08;

  for (let i = 0; i < steps; i++) {
    vy += gravity * dt;
    x += vx * dt;
    y += vy * dt;
    z += vz * dt;

    rx += wx * dt;
    ry += wy * dt;
    rz += wz * dt;

    if (y <= floorY) {
      y = floorY;
      if (Math.abs(vy) > 0.35) {
        vy = -vy * (restitution + jitter * 0.3);
        vx *= 0.56;
        vz *= 0.56;
        wx *= 0.42;
        wy *= 0.35;
        wz *= 0.42;
        bounces++;
      } else {
        vy = 0;
        vx *= 0.72;
        vz *= 0.72;
        wx *= 0.55;
        wy *= 0.55;
        wz *= 0.55;
        // Settle gently toward flat resting pose once grounded
        rx += (spec.restRot[0] - rx) * 0.14;
        ry += (spec.restRot[1] - ry) * 0.08;
        rz += (spec.restRot[2] - rz) * 0.14;
      }
    }
  }

  return {
    id: spec.id,
    pos: [x, y, z],
    rot: [rx, ry, rz],
    bounces,
  };
}
