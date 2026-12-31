import * as THREE from 'three';
import { createBeeWingTexture } from './clutter.ts';

function makeRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface PixelBurstController {
  readonly group: THREE.Group;
  update(progress: number): void;
  dispose(): void;
}

/** Deterministic exploding square pixel burst (materialization, barrier hit, camera smash). */
export function createPixelBurst(
  color: THREE.ColorRepresentation = 0xffffff,
  count = 22,
  seed = 101,
  maxRadius = 1.6,
): PixelBurstController {
  const group = new THREE.Group();
  const rng = makeRng(seed);
  const geo = new THREE.PlaneGeometry(0.11, 0.11);
  const mat = new THREE.MeshBasicMaterial({
    color,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 1,
    depthWrite: false,
  });

  const dirs: Array<{ vx: number; vy: number; vz: number; scale: number }> = [];
  const meshes: THREE.Mesh[] = [];

  for (let i = 0; i < count; i++) {
    const theta = rng() * Math.PI * 2;
    const phi = (rng() - 0.35) * Math.PI;
    const spd = 0.4 + rng() * 0.9;
    dirs.push({
      vx: Math.cos(theta) * Math.cos(phi) * spd * maxRadius,
      vy: (Math.sin(phi) * 0.75 + 0.35) * spd * maxRadius,
      vz: Math.sin(theta) * Math.cos(phi) * spd * maxRadius,
      scale: 0.55 + rng() * 1.15,
    });
    const m = new THREE.Mesh(geo, mat);
    group.add(m);
    meshes.push(m);
  }

  const update = (progress: number): void => {
    const p = Math.max(0, Math.min(1, progress));
    const visible = p > 0.005 && p < 0.995;
    group.visible = visible;
    if (!visible) return;
    const eased = 1 - Math.pow(1 - p, 2.2);
    mat.opacity = 1 - Math.pow(p, 1.5);
    for (let i = 0; i < meshes.length; i++) {
      const m = meshes[i]!;
      const d = dirs[i]!;
      m.position.set(d.vx * eased, d.vy * eased - 0.55 * p * p, d.vz * eased);
      m.rotation.set(p * 4.5 + i, p * 3.1, i * 0.5);
      const s = d.scale * (1 - p * 0.65);
      m.scale.setScalar(Math.max(0.05, s));
    }
  };

  return {
    group,
    update,
    dispose: () => {
      geo.dispose();
      mat.dispose();
    },
  };
}

export interface BarrierCylinderController {
  readonly group: THREE.Group;
  update(timeSec: number, pulseStrength?: number): void;
  dispose(): void;
}

/** Luminous dotted wireframe barrier cylinder for the 500m circle diorama & fog boundary. */
export function createBarrierGridCylinder(
  radius = 1.4,
  height = 1.2,
  color: THREE.ColorRepresentation = 0xf4c542,
): BarrierCylinderController {
  const group = new THREE.Group();

  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 64, 64);
  ctx.fillStyle = '#ffffff';
  for (let y = 0; y < 64; y += 8) {
    for (let x = 0; x < 64; x += 8) {
      ctx.fillRect(x, y, 2, 2);
    }
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.42)';
  ctx.lineWidth = 1;
  for (let y = 0; y < 64; y += 16) {
    ctx.beginPath();
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(64, y + 0.5);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 2);

  const geo = new THREE.CylinderGeometry(radius, radius, height, 20, 1, true);
  const mat = new THREE.MeshBasicMaterial({
    color,
    map: tex,
    transparent: true,
    opacity: 0.45,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = height * 0.5;
  group.add(mesh);

  const update = (timeSec: number, pulseStrength = 0): void => {
    tex.offset.x = (timeSec * 0.08) % 1;
    tex.offset.y = (timeSec * 0.04) % 1;
    mat.opacity = 0.28 + Math.sin(timeSec * 3.2) * 0.08 + pulseStrength * 0.45;
  };

  return {
    group,
    update,
    dispose: () => {
      geo.dispose();
      mat.dispose();
      tex.dispose();
    },
  };
}

export interface PixelRainController {
  readonly group: THREE.Group;
  update(timeSec: number): void;
  dispose(): void;
}

/** Deterministic angled pixel rain sheet for Stage 3 storm night. */
export function createPixelRainSheet(
  count = 160,
  areaWidth = 10,
  areaHeight = 8,
  areaDepth = 10,
): PixelRainController {
  const group = new THREE.Group();
  const rng = makeRng(709);
  const geo = new THREE.BoxGeometry(0.0045, 0.34, 0.0045);
  const mat = new THREE.MeshBasicMaterial({
    color: 0xc2ccd4,
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
  });

  const seeds: Array<{ x: number; y: number; z: number; spd: number }> = [];
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  mesh.frustumCulled = false;
  const dummy = new THREE.Object3D();

  for (let i = 0; i < count; i++) {
    seeds.push({
      x: (rng() - 0.5) * areaWidth,
      y: rng() * areaHeight,
      z: (rng() - 0.5) * areaDepth,
      spd: 7.5 + rng() * 5.0,
    });
  }
  group.add(mesh);

  const update = (timeSec: number): void => {
    for (let i = 0; i < count; i++) {
      const s = seeds[i]!;
      const y = ((s.y - timeSec * s.spd) % areaHeight + areaHeight) % areaHeight;
      const x = s.x - (areaHeight - y) * 0.16;
      dummy.position.set(x, y, s.z);
      dummy.rotation.set(0, 0, -0.18);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  };

  return {
    group,
    update,
    dispose: () => {
      geo.dispose();
      mat.dispose();
    },
  };
}

/** Deterministic expanding ripple rings inside storm mud puddles. */
export function createPuddleRipples(
  positions: Array<[number, number, number]>,
  seed = 811,
): { group: THREE.Group; update: (t: number) => void; dispose: () => void } {
  const group = new THREE.Group();
  const rng = makeRng(seed);
  const geo = new THREE.RingGeometry(0.18, 0.22, 10);
  geo.rotateX(-Math.PI * 0.5);
  const mat = new THREE.MeshBasicMaterial({
    color: 0xaad4ff,
    transparent: true,
    opacity: 0.48,
    depthWrite: false,
  });

  const rings: Array<{ mesh: THREE.Mesh; offset: number; speed: number }> = [];
  for (const pos of positions) {
    const m = new THREE.Mesh(geo, mat.clone());
    m.position.set(pos[0], pos[1], pos[2]);
    group.add(m);
    rings.push({ mesh: m, offset: rng(), speed: 0.8 + rng() * 0.7 });
  }

  const update = (t: number): void => {
    for (const r of rings) {
      const p = (t * r.speed + r.offset) % 1;
      const s = 0.25 + p * 1.4;
      r.mesh.scale.setScalar(s);
      (r.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - p) * 0.52;
    }
  };

  return {
    group,
    update,
    dispose: () => {
      geo.dispose();
      mat.dispose();
      for (const r of rings) (r.mesh.material as THREE.Material).dispose();
    },
  };
}

/** Soft additive translucent god-ray / volumetric light cone. */
export function createVolumetricShaft(options: {
  topRadius?: number;
  bottomRadius?: number;
  height?: number;
  color?: THREE.ColorRepresentation;
  opacity?: number;
}): { mesh: THREE.Mesh; update: (t: number) => void; dispose: () => void } {
  const {
    topRadius = 0.28,
    bottomRadius = 1.65,
    height = 5.4,
    color = 0xdad5b2,
    opacity = 0.12,
  } = options;
  const geo = new THREE.CylinderGeometry(topRadius, bottomRadius, height, 10, 1, true);
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uColor: { value: new THREE.Color(color) },
      uOpacity: { value: opacity },
      uPulse: { value: 1.0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewPos;
      void main() {
        vUv = uv;
        vNormal = normalize(normalMatrix * normal);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mv.xyz;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uPulse;
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewPos;
      void main() {
        float fadeY = smoothstep(0.0, 0.28, vUv.y) * smoothstep(1.0, 0.18, vUv.y);
        float edge = pow(abs(dot(normalize(vNormal), normalize(vViewPos))), 1.35);
        float a = fadeY * edge * uOpacity * uPulse;
        gl_FragColor = vec4(uColor, a);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 5;

  const update = (t: number): void => {
    mat.uniforms.uPulse!.value = 0.88 + Math.sin(t * 1.15) * 0.12;
  };

  return {
    mesh,
    update,
    dispose: () => {
      geo.dispose();
      mat.dispose();
    },
  };
}

function createFlameCardTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 32;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, 32, 32);

  // Outer orange flame silhouette
  ctx.fillStyle = '#e85d18';
  ctx.fillRect(10, 18, 12, 12);
  ctx.fillRect(8, 22, 16, 8);
  ctx.fillRect(12, 10, 8, 10);
  ctx.fillRect(14, 4, 4, 8);
  // Warm amber mid-body
  ctx.fillStyle = '#ffaa28';
  ctx.fillRect(11, 20, 10, 9);
  ctx.fillRect(13, 13, 6, 8);
  // Incandescent white-gold core
  ctx.fillStyle = '#fff3b0';
  ctx.fillRect(13, 22, 6, 6);
  ctx.fillRect(14, 17, 4, 5);

  const tex = new THREE.CanvasTexture(c);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export interface CampfireFxController {
  readonly group: THREE.Group;
  update(timeSec: number): void;
  dispose(): void;
}

/**
 * Layered animated pixel flames + curling pixel smoke + rising embers + warm glow disc.
 * Replaces crude orange cone completely!
 */
export function createCampfireFx(seed = 505): CampfireFxController {
  const group = new THREE.Group();
  const rng = makeRng(seed);

  const flameTex = createFlameCardTexture();
  const flameGeo = new THREE.PlaneGeometry(0.46, 0.54);
  const flameMatA = new THREE.MeshBasicMaterial({
    map: flameTex,
    alphaTest: 0.35,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
  });
  const flameCards: THREE.Mesh[] = [];
  for (let i = 0; i < 3; i++) {
    const m = new THREE.Mesh(flameGeo, flameMatA);
    m.position.y = 0.25;
    m.rotation.y = (i * Math.PI) / 3;
    group.add(m);
    flameCards.push(m);
  }

  // Rising glowing ember sparks
  const sparkCount = 22;
  const sparkGeo = new THREE.BoxGeometry(0.026, 0.026, 0.026);
  const sparkMat = new THREE.MeshBasicMaterial({ color: 0xffc857 });
  const sparks = new THREE.InstancedMesh(sparkGeo, sparkMat, sparkCount);
  const sparkSeeds = Array.from({ length: sparkCount }, () => ({
    angle: rng() * Math.PI * 2,
    rad: 0.04 + rng() * 0.22,
    spd: 0.45 + rng() * 0.7,
    phase: rng(),
  }));
  group.add(sparks);

  // Curling pixel smoke squares rising above flame
  const smokeCount = 8;
  const smokeGeo = new THREE.PlaneGeometry(0.24, 0.24);
  const smokeMat = new THREE.MeshBasicMaterial({
    color: 0x3b3835,
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const smokeMeshes: Array<{ mesh: THREE.Mesh; phase: number; drift: number }> = [];
  for (let i = 0; i < smokeCount; i++) {
    const sm = new THREE.Mesh(smokeGeo, smokeMat.clone());
    group.add(sm);
    smokeMeshes.push({ mesh: sm, phase: i / smokeCount, drift: (rng() - 0.5) * 0.4 });
  }

  // Soft warm SSS base ember bed glow
  const glowGeo = new THREE.CircleGeometry(0.4, 10);
  glowGeo.rotateX(-Math.PI * 0.5);
  const glowMat = new THREE.MeshBasicMaterial({
    color: 0xff6b1a,
    transparent: true,
    opacity: 0.55,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const glowDisc = new THREE.Mesh(glowGeo, glowMat);
  glowDisc.position.y = 0.07;
  group.add(glowDisc);

  const dummy = new THREE.Object3D();

  const update = (timeSec: number): void => {
    for (let i = 0; i < flameCards.length; i++) {
      const m = flameCards[i]!;
      const flick = Math.sin(timeSec * (11.5 + i * 2.1) + i) * 0.14;
      const sway = Math.cos(timeSec * (7.2 + i) + i * 1.4) * 0.04;
      m.scale.set(0.88 + flick * 0.5, 0.92 + Math.abs(flick) * 1.1, 1);
      m.position.set(sway, 0.24 + flick * 0.18, sway * 0.4);
      m.rotation.z = sway * 1.8;
    }
    glowMat.opacity = 0.45 + Math.sin(timeSec * 9.5) * 0.12;

    for (let i = 0; i < sparkCount; i++) {
      const s = sparkSeeds[i]!;
      const p = (timeSec * s.spd + s.phase) % 1;
      const spiral = s.angle + p * 3.1;
      dummy.position.set(
        Math.cos(spiral) * (s.rad + p * 0.18),
        0.16 + p * 1.65,
        Math.sin(spiral) * (s.rad + p * 0.18),
      );
      dummy.rotation.set(timeSec * 4 + i, timeSec * 3, 0);
      dummy.scale.setScalar((1 - p * 0.75) * (0.7 + Math.sin(timeSec * 14 + i) * 0.3));
      dummy.updateMatrix();
      sparks.setMatrixAt(i, dummy.matrix);
    }
    sparks.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < smokeMeshes.length; i++) {
      const sm = smokeMeshes[i]!;
      const p = (timeSec * 0.22 + sm.phase) % 1;
      sm.mesh.position.set(
        sm.drift * p + Math.sin(timeSec * 1.3 + i) * 0.14,
        0.48 + p * 2.1,
        Math.cos(timeSec * 1.1 + i) * 0.12,
      );
      sm.mesh.scale.setScalar(0.55 + p * 1.5);
      sm.mesh.rotation.z = p * 1.2 + i;
      (sm.mesh.material as THREE.MeshBasicMaterial).opacity = Math.sin(p * Math.PI) * 0.26;
    }
  };

  return {
    group,
    update,
    dispose: () => {
      flameTex.dispose();
      flameGeo.dispose();
      flameMatA.dispose();
      sparkGeo.dispose();
      sparkMat.dispose();
      smokeGeo.dispose();
      smokeMat.dispose();
      for (const sm of smokeMeshes) (sm.mesh.material as THREE.Material).dispose();
      glowGeo.dispose();
      glowMat.dispose();
    },
  };
}

export interface FloatingWaterController {
  readonly group: THREE.Group;
  setTemplates(templates: { flower?: THREE.Object3D; bee?: THREE.Object3D }): void;
  update(timeSec: number): void;
  dispose(): void;
}

const WATER_VERT = /* glsl */ `
varying vec2 vUv;
varying vec3 vWorldPos;
void main() {
  vUv = uv;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const WATER_FRAG = /* glsl */ `
uniform float uTimeSec;
varying vec2 vUv;
varying vec3 vWorldPos;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

void main() {
  // Crisp quantized flow-map distortion ripples
  vec2 qUv = floor(vUv * 48.0) / 48.0;
  float flowA = vnoise(qUv * 6.0 + vec2(uTimeSec * 0.45, -uTimeSec * 0.3));
  float flowB = vnoise(qUv * 8.0 + vec2(-uTimeSec * 0.35, uTimeSec * 0.4));
  vec2 distUv = qUv + (vec2(flowA, flowB) - 0.5) * 0.09;

  float ripple = sin(length(distUv - 0.5) * 26.0 - uTimeSec * 3.8);
  vec3 deep = vec3(0.11, 0.25, 0.41);
  vec3 bright = vec3(0.32, 0.62, 0.85);
  vec3 spec = vec3(0.84, 0.95, 1.0);

  vec3 vDir = normalize(cameraPosition - vWorldPos);
  float fresnel = pow(1.0 - clamp(abs(vDir.y), 0.0, 1.0), 2.2);

  vec3 col = mix(deep, bright, smoothstep(-0.35, 0.85, ripple * 0.6 + (flowA - 0.5)));
  col = mix(col, spec, fresnel * 0.65 + smoothstep(0.76, 0.92, ripple) * 0.35);

  gl_FragColor = vec4(col, 0.92);
}
`;

/**
 * Floating flow-map distorted reflective square of water with Fresnel shimmer,
 * Sculta lotus flowers, and Sculta stylized bees wearing alpha-masked translucent wings!
 */
export function createFloatingWaterMirror(size = 1.6): FloatingWaterController {
  const group = new THREE.Group();

  const waterGeo = new THREE.BoxGeometry(size, 0.075, size);
  const waterMat = new THREE.ShaderMaterial({
    vertexShader: WATER_VERT,
    fragmentShader: WATER_FRAG,
    transparent: true,
    uniforms: {
      uTimeSec: { value: 0 },
    },
  });
  const water = new THREE.Mesh(waterGeo, waterMat);
  group.add(water);

  // Subtle glowing rim frame + eerie underside glow cone
  const edgesGeo = new THREE.EdgesGeometry(waterGeo);
  const edgesMat = new THREE.LineBasicMaterial({ color: 0xa6e1ff });
  group.add(new THREE.LineSegments(edgesGeo, edgesMat));

  const underGlowGeo = new THREE.PlaneGeometry(size * 1.15, size * 1.15);
  underGlowGeo.rotateX(-Math.PI * 0.5);
  const underGlowMat = new THREE.MeshBasicMaterial({
    color: 0x4ba3e3,
    transparent: true,
    opacity: 0.2,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const underGlow = new THREE.Mesh(underGlowGeo, underGlowMat);
  underGlow.position.y = -0.18;
  group.add(underGlow);

  // Bees (uses Sculta template once attached; alpha-masked flapping wings always attached)
  const wingTex = createBeeWingTexture();
  const wingGeo = new THREE.PlaneGeometry(0.11, 0.07);
  const wingMat = new THREE.MeshBasicMaterial({
    map: wingTex,
    alphaTest: 0.12,
    transparent: true,
    opacity: 0.85,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  const beeGeo = new THREE.BoxGeometry(0.06, 0.04, 0.09);
  const beeMat = new THREE.MeshBasicMaterial({ color: 0xf4c542 });
  const petalGeo = new THREE.OctahedronGeometry(0.065, 0);
  const petalMat = new THREE.MeshLambertMaterial({ color: 0xe87b9a, flatShading: true });

  const bees: Array<{ root: THREE.Group; bodySlot: THREE.Group; lw: THREE.Mesh; rw: THREE.Mesh }> = [];
  for (let i = 0; i < 6; i++) {
    const root = new THREE.Group();
    const bodySlot = new THREE.Group();
    bodySlot.add(new THREE.Mesh(beeGeo, beeMat));
    root.add(bodySlot);

    const lw = new THREE.Mesh(wingGeo, wingMat);
    lw.position.set(-0.055, 0.035, 0);
    lw.rotation.x = Math.PI * 0.5;
    const rw = new THREE.Mesh(wingGeo, wingMat);
    rw.position.set(0.055, 0.035, 0);
    rw.rotation.x = Math.PI * 0.5;
    root.add(lw, rw);

    group.add(root);
    bees.push({ root, bodySlot, lw, rw });
  }

  const flowers: Array<{ root: THREE.Group; slot: THREE.Group }> = [];
  for (let i = 0; i < 5; i++) {
    const root = new THREE.Group();
    const slot = new THREE.Group();
    slot.add(new THREE.Mesh(petalGeo, petalMat));
    root.add(slot);
    group.add(root);
    flowers.push({ root, slot });
  }

  // Slightly narrower floating-lotus & bee templates so floating water reads gracefully
  const setTemplates = (templates: { flower?: THREE.Object3D; bee?: THREE.Object3D }): void => {
    if (templates.flower) {
      for (let i = 0; i < flowers.length; i++) {
        const f = flowers[i]!;
        f.slot.clear();
        const clone = templates.flower.clone(true);
        clone.scale.setScalar(0.38 + (i % 2) * 0.1);
        f.slot.add(clone);
      }
    }
    if (templates.bee) {
      for (const b of bees) {
        b.bodySlot.clear();
        const clone = templates.bee.clone(true);
        clone.scale.setScalar(0.38);
        b.bodySlot.add(clone);
      }
    }
  };

  const update = (timeSec: number): void => {
    waterMat.uniforms.uTimeSec!.value = timeSec;
    water.rotation.y = Math.sin(timeSec * 0.45) * 0.035;
    underGlowMat.opacity = 0.16 + Math.sin(timeSec * 2.5) * 0.06;

    for (let i = 0; i < bees.length; i++) {
      const a = timeSec * (1.85 + (i % 3) * 0.35) + (i * Math.PI * 2) / bees.length;
      const r = 0.28 + (i % 2) * 0.34;
      const b = bees[i]!;
      b.root.position.set(
        Math.cos(a) * r,
        0.24 + Math.sin(timeSec * 4.2 + i) * 0.13,
        Math.sin(a) * r,
      );
      b.root.rotation.y = -a;
      const flap = Math.sin(timeSec * 36 + i) * 0.68;
      b.lw.rotation.z = flap;
      b.rw.rotation.z = -flap;
    }

    for (let i = 0; i < flowers.length; i++) {
      const f = flowers[i]!;
      const a = (i / flowers.length) * Math.PI * 2 + timeSec * 0.22;
      const rad = i === 0 ? 0.08 : 0.42 + (i % 2) * 0.12;
      f.root.position.set(
        Math.cos(a) * rad,
        0.042 + Math.sin(timeSec * 2.2 + i) * 0.014,
        Math.sin(a) * rad,
      );
      f.root.rotation.y = timeSec * 0.45 + i;
    }
  };

  return {
    group,
    setTemplates,
    update,
    dispose: () => {
      waterGeo.dispose();
      waterMat.dispose();
      edgesGeo.dispose();
      edgesMat.dispose();
      underGlowGeo.dispose();
      underGlowMat.dispose();
      wingTex.dispose();
      wingGeo.dispose();
      wingMat.dispose();
      beeGeo.dispose();
      beeMat.dispose();
      petalGeo.dispose();
      petalMat.dispose();
    },
  };
}

export interface CrowFlockController {
  readonly group: THREE.Group;
  update(timeSec: number): void;
  dispose(): void;
}

/** Gliding low-poly crow silhouette circling across foggy sky. */
export function createCrowFlock(count = 2): CrowFlockController {
  const group = new THREE.Group();
  const bodyGeo = new THREE.ConeGeometry(0.08, 0.32, 4);
  bodyGeo.rotateX(Math.PI * 0.5);
  const wingGeo = new THREE.BoxGeometry(0.38, 0.02, 0.16);
  const mat = new THREE.MeshBasicMaterial({ color: 0x111013 });

  const crows: Array<{ root: THREE.Group; lw: THREE.Mesh; rw: THREE.Mesh; offset: number }> = [];
  for (let i = 0; i < count; i++) {
    const root = new THREE.Group();
    root.add(new THREE.Mesh(bodyGeo, mat));
    const lw = new THREE.Mesh(wingGeo, mat);
    lw.position.x = -0.2;
    const rw = new THREE.Mesh(wingGeo, mat);
    rw.position.x = 0.2;
    root.add(lw, rw);
    group.add(root);
    crows.push({ root, lw, rw, offset: i * 2.4 });
  }

  const update = (timeSec: number): void => {
    for (let i = 0; i < crows.length; i++) {
      const c = crows[i]!;
      const a = timeSec * 0.32 + c.offset;
      const r = 4.6 + i * 1.4;
      c.root.position.set(Math.cos(a) * r, 3.6 + Math.sin(timeSec * 0.8 + i) * 0.45 + i * 0.55, Math.sin(a) * r - 3.5);
      c.root.rotation.y = -a;
      const flap = Math.sin(timeSec * 5.8 + c.offset) * 0.52;
      c.lw.rotation.z = flap;
      c.rw.rotation.z = -flap;
    }
  };

  return {
    group,
    update,
    dispose: () => {
      bodyGeo.dispose();
      wingGeo.dispose();
      mat.dispose();
    },
  };
}

/** Creates a giant misty 3D billboard text sprite towering behind the fog. */
export function createMonumentalYearSprite(
  text: string,
  color = '#d8d4c4',
  opacity = 0.45,
): { sprite: THREE.Sprite; dispose: () => void } {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 160;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.font = '900 108px "Arial Black", "DejaVu Sans", Impact, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(text, canvas.width / 2, canvas.height / 2 + 4);

  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;

  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    opacity,
    depthWrite: false,
    fog: true,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(9.5, 3.0, 1);

  return {
    sprite,
    dispose: () => {
      tex.dispose();
      mat.dispose();
    },
  };
}

/** Ash / dust / fog drifting motes for eerie foggy atmosphere. */
export function createDriftingMotes(
  count = 64,
  color: THREE.ColorRepresentation = 0xdad5c2,
): { points: THREE.Points; update: (t: number) => void; dispose: () => void } {
  const rng = makeRng(911);
  const positions = new Float32Array(count * 3);
  const basePos = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const x = (rng() - 0.5) * 12;
    const y = rng() * 5.2;
    const z = (rng() - 0.5) * 12;
    positions[i * 3] = basePos[i * 3] = x;
    positions[i * 3 + 1] = basePos[i * 3 + 1] = y;
    positions[i * 3 + 2] = basePos[i * 3 + 2] = z;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.PointsMaterial({
    color,
    size: 0.042,
    transparent: true,
    opacity: 0.42,
    sizeAttenuation: true,
    depthWrite: false,
  });
  const points = new THREE.Points(geo, mat);

  const update = (t: number): void => {
    const attr = geo.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < count; i++) {
      const bx = basePos[i * 3]!;
      const by = basePos[i * 3 + 1]!;
      const bz = basePos[i * 3 + 2]!;
      attr.setXYZ(
        i,
        bx + Math.sin(t * 0.6 + i) * 0.35,
        ((by - t * 0.22) % 5.2 + 5.2) % 5.2,
        bz + Math.cos(t * 0.45 + i) * 0.35,
      );
    }
    attr.needsUpdate = true;
  };

  return {
    points,
    update,
    dispose: () => {
      geo.dispose();
      mat.dispose();
    },
  };
}

export interface BranchingLightningController {
  readonly group: THREE.Group;
  update(timeSec: number, flashAmount: number): void;
  dispose(): void;
}

/**
 * Procedural 3D branching lightning bolt meshes (jagged main trunk + forked side bolts)
 * radiating high luminance to trigger the Pre-CRT Bloom pass during storm strikes.
 */
export function createBranchingLightning(
  origin: [number, number, number] = [-1.8, 6.4, -7.2],
  seed = 777,
): BranchingLightningController {
  const rng = makeRng(seed);
  const group = new THREE.Group();
  group.position.set(...origin);
  group.visible = false;

  const coreMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.96,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const haloMat = new THREE.MeshBasicMaterial({
    color: 0x7cb8ff,
    transparent: true,
    opacity: 0.55,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const geos: THREE.BufferGeometry[] = [];
  const addSegment = (a: THREE.Vector3, b: THREE.Vector3, radius: number, mat: THREE.Material): void => {
    const dir = new THREE.Vector3().subVectors(b, a);
    const len = dir.length();
    const g = new THREE.CylinderGeometry(radius * 0.65, radius, len, 5);
    geos.push(g);
    const m = new THREE.Mesh(g, mat);
    m.position.copy(a).addScaledVector(dir, 0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    group.add(m);
  };

  // Main jagged trunk descending 6.5m
  let prev = new THREE.Vector3(0, 0, 0);
  const trunkPts: THREE.Vector3[] = [prev.clone()];
  for (let i = 1; i <= 10; i++) {
    const next = new THREE.Vector3(
      prev.x + (rng() - 0.5) * 1.15,
      -i * 0.66,
      prev.z + (rng() - 0.5) * 0.45,
    );
    addSegment(prev, next, 0.048 * (1 - i * 0.05), coreMat);
    addSegment(prev, next, 0.14 * (1 - i * 0.05), haloMat);
    trunkPts.push(next.clone());
    prev = next;
  }

  // Forked branching limbs
  for (let b = 0; b < 4; b++) {
    const startIdx = 2 + b * 2;
    let bp = trunkPts[Math.min(trunkPts.length - 1, startIdx)]!.clone();
    const dirSign = b % 2 === 0 ? 1 : -1;
    for (let s = 1; s <= 4; s++) {
      const next = new THREE.Vector3(
        bp.x + dirSign * (0.35 + rng() * 0.45),
        bp.y - (0.35 + rng() * 0.35),
        bp.z + (rng() - 0.5) * 0.3,
      );
      addSegment(bp, next, 0.022 * (1 - s * 0.15), coreMat);
      addSegment(bp, next, 0.075 * (1 - s * 0.15), haloMat);
      bp = next;
    }
  }

  const update = (timeSec: number, flashAmount: number): void => {
    const active = flashAmount > 0.08;
    group.visible = active;
    if (!active) return;
    // Rapid micro-flicker during strike
    const flicker = 0.72 + Math.sin(timeSec * 92.0) * 0.28;
    coreMat.opacity = Math.min(1, flashAmount * 1.15 * flicker);
    haloMat.opacity = Math.min(0.85, flashAmount * 0.72 * flicker);
    group.rotation.y = Math.sin(Math.floor(timeSec * 6.0) * 1.7) * 0.28;
  };

  return {
    group,
    update,
    dispose: () => {
      for (const g of geos) g.dispose();
      coreMat.dispose();
      haloMat.dispose();
    },
  };
}

/**
 * Diagonal motion-streaked storm rain blades layered in 3D space (richer & sharper than dots).
 */
export function createDiagonalRainStreaks(
  count = 190,
  area = 10.5,
  height = 7.5,
  color: THREE.ColorRepresentation = 0xb8c4cc,
): { group: THREE.Group; update: (t: number) => void; dispose: () => void } {
  const rng = makeRng(2029);
  const group = new THREE.Group();
  const geo = new THREE.PlaneGeometry(0.006, 0.56);
  const mat = new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity: 0.25,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.NormalBlending,
  });

  const inst = new THREE.InstancedMesh(geo, mat, count);
  const seeds: Array<{ x: number; y: number; z: number; spd: number; len: number }> = [];
  for (let i = 0; i < count; i++) {
    seeds.push({
      x: (rng() - 0.5) * area,
      y: rng() * height,
      z: (rng() - 0.5) * area,
      spd: 7.5 + rng() * 4.5,
      len: 0.65 + rng() * 0.85,
    });
  }
  group.add(inst);

  const dummy = new THREE.Object3D();
  const update = (t: number): void => {
    for (let i = 0; i < count; i++) {
      const s = seeds[i]!;
      const y = ((s.y - t * s.spd) % height + height) % height;
      const xDrift = ((s.x - t * s.spd * 0.24) % area + area) % area - area * 0.5;
      dummy.position.set(xDrift, y, s.z);
      dummy.rotation.set(0, 0, -0.22);
      dummy.scale.set(1, s.len, 1);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;
  };

  return {
    group,
    update,
    dispose: () => {
      geo.dispose();
      mat.dispose();
    },
  };
}

/**
 * Wind-blown sand/soil/ash grit particles drifting sideways across solstice mud, storm gusts, and dice sand.
 */
export function createDriftingGritParticles(
  count = 110,
  color: THREE.ColorRepresentation = 0xb8ad8e,
  seed = 4099,
): { points: THREE.Points; update: (t: number, windSpeed?: number) => void; dispose: () => void } {
  const rng = makeRng(seed);
  const pos = new Float32Array(count * 3);
  const base = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const x = (rng() - 0.5) * 9.5;
    const y = 0.04 + rng() * 2.4;
    const z = (rng() - 0.5) * 9.5;
    pos[i * 3] = base[i * 3] = x;
    pos[i * 3 + 1] = base[i * 3 + 1] = y;
    pos[i * 3 + 2] = base[i * 3 + 2] = z;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.PointsMaterial({
    color,
    size: 0.028,
    transparent: true,
    opacity: 0.52,
    depthWrite: false,
  });
  const points = new THREE.Points(geo, mat);

  const update = (t: number, windSpeed = 1.8): void => {
    const attr = geo.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < count; i++) {
      const bx = base[i * 3]!;
      const by = base[i * 3 + 1]!;
      const bz = base[i * 3 + 2]!;
      const x = ((bx + t * windSpeed * (0.7 + (i % 5) * 0.14)) % 9.5 + 9.5) % 9.5 - 4.75;
      const y = by + Math.sin(t * 2.1 + i * 0.9) * 0.16;
      const z = bz + Math.cos(t * 1.4 + i * 0.6) * 0.24;
      attr.setXYZ(i, x, Math.max(0.03, y), z);
    }
    attr.needsUpdate = true;
  };

  return {
    points,
    update,
    dispose: () => {
      geo.dispose();
      mat.dispose();
    },
  };
}
