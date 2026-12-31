import * as THREE from 'three';
import {
  createSeededRng,
  samplePoissonDisk,
  type ExclusionZone,
} from '../core/poissonDisk.ts';
import { createPs1Material } from './ps1Materials.ts';
import { sampleTerrainHeight, type TerrainConfig } from './terrainShader.ts';

function makePixelCanvas(w: number, h: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  return { canvas, ctx };
}

function finalizeAlphaTex(canvas: HTMLCanvasElement, repeatX = 1, repeatY = 1): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.wrapS = repeatX > 1 ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = repeatY > 1 ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Crisp jagged dry grass tuft alpha-masked pixel card (`alphaTest: 0.5`). */
export function createDryGrassCardTexture(mood: 'sepia' | 'storm' = 'sepia'): THREE.CanvasTexture {
  const { canvas, ctx } = makePixelCanvas(32, 32);
  ctx.clearRect(0, 0, 32, 32);
  const dark = mood === 'storm' ? '#24302d' : '#414029';
  const mid = mood === 'storm' ? '#36463f' : '#5e5a36';
  const tip = mood === 'storm' ? '#51635a' : '#857d4b';

  const blades: Array<{ x: number; h: number; lean: number }> = [
    { x: 4, h: 17, lean: -2 },
    { x: 8, h: 24, lean: -3 },
    { x: 11, h: 20, lean: -1 },
    { x: 15, h: 28, lean: 1 },
    { x: 18, h: 22, lean: -1 },
    { x: 21, h: 25, lean: 2 },
    { x: 25, h: 18, lean: 3 },
    { x: 27, h: 14, lean: 2 },
  ];

  for (const b of blades) {
    for (let y = 0; y < b.h; y++) {
      const t = y / b.h;
      const px = Math.round(b.x + b.lean * t * t);
      const py = 31 - y;
      ctx.fillStyle = t > 0.72 ? tip : t > 0.35 ? mid : dark;
      ctx.fillRect(px, py, t > 0.65 ? 1 : 2, 1);
    }
  }
  return finalizeAlphaTex(canvas);
}

/** Silent Hill-style chain-link wire fence alpha-masked texture. */
export function createChainLinkFenceTexture(repeatX = 3, repeatY = 2): THREE.CanvasTexture {
  const { canvas, ctx } = makePixelCanvas(32, 32);
  ctx.clearRect(0, 0, 32, 32);
  ctx.strokeStyle = '#5c6166';
  ctx.lineWidth = 2;
  for (let i = -32; i < 64; i += 8) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 32, 32);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(i + 32, 0);
    ctx.lineTo(i, 32);
    ctx.stroke();
  }
  // Rust flecks
  ctx.fillStyle = '#6c4128';
  ctx.fillRect(7, 8, 2, 2);
  ctx.fillRect(19, 21, 2, 3);
  ctx.fillRect(25, 11, 2, 2);
  return finalizeAlphaTex(canvas, repeatX, repeatY);
}

/** Translucent pixel wing texture for sculpted Sculta bees. */
export function createBeeWingTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = makePixelCanvas(16, 16);
  ctx.clearRect(0, 0, 16, 16);
  ctx.fillStyle = 'rgba(232, 244, 255, 0.72)';
  ctx.fillRect(2, 4, 12, 8);
  ctx.fillRect(4, 2, 8, 12);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
  ctx.fillRect(3, 5, 5, 2);
  ctx.fillStyle = 'rgba(130, 175, 205, 0.5)';
  ctx.fillRect(4, 9, 8, 1);
  return finalizeAlphaTex(canvas);
}

/** Recursive multi-level forked dead tree silhouette with twig splinters & optional alpha wisps. */
export function createForkedDeadTree(
  barkMat: THREE.Material,
  seed: number,
  height = 4.6,
): THREE.Group {
  const rng = createSeededRng(Math.floor(seed * 997) + 17);
  const g = new THREE.Group();

  const trunkSeg1 = new THREE.Mesh(
    new THREE.CylinderGeometry(0.14, 0.25, height * 0.45, 6),
    barkMat,
  );
  trunkSeg1.position.y = height * 0.22;
  trunkSeg1.rotation.z = (rng() - 0.5) * 0.14;
  trunkSeg1.castShadow = true;
  g.add(trunkSeg1);

  const bendX = Math.sin(trunkSeg1.rotation.z) * -height * 0.2;
  const trunkSeg2 = new THREE.Mesh(
    new THREE.CylinderGeometry(0.075, 0.145, height * 0.58, 5),
    barkMat,
  );
  trunkSeg2.position.set(bendX, height * 0.68, (rng() - 0.5) * 0.12);
  trunkSeg2.rotation.set((rng() - 0.5) * 0.14, 0, -trunkSeg1.rotation.z * 0.8 + (rng() - 0.5) * 0.16);
  trunkSeg2.castShadow = true;
  g.add(trunkSeg2);

  // Flared surface roots hugging ground
  for (let r = 0; r < 3; r++) {
    const a = (r / 3) * Math.PI * 2 + rng() * 0.6;
    const root = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.09, 0.95, 4), barkMat);
    root.position.set(Math.cos(a) * 0.34, 0.08, Math.sin(a) * 0.34);
    root.rotation.set(Math.sin(a) * 1.25, 0, -Math.cos(a) * 1.25);
    g.add(root);
  }

  // Primary forked boughs + secondary jagged twigs
  const branchCount = 5;
  for (let i = 0; i < branchCount; i++) {
    const h = height * (0.42 + i * 0.11);
    const len = 1.25 + rng() * 0.95;
    const yaw = seed * 1.7 + i * 1.48 + rng() * 0.4;
    const tilt = 0.72 + rng() * 0.38;

    const pivot = new THREE.Group();
    pivot.position.set(bendX * 0.5, h, 0);
    pivot.rotation.y = yaw;

    const bough = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.068, len, 4), barkMat);
    bough.position.set(Math.sin(tilt) * len * 0.48, Math.cos(tilt) * len * 0.48, 0);
    bough.rotation.z = -tilt;
    pivot.add(bough);

    // Secondary twig fork
    const twigLen = len * (0.48 + rng() * 0.25);
    const twig = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.028, twigLen, 3), barkMat);
    twig.position.set(
      Math.sin(tilt) * len * 0.65,
      Math.cos(tilt) * len * 0.65 + 0.14,
      (i % 2 === 0 ? 1 : -1) * 0.18,
    );
    twig.rotation.set((i % 2 === 0 ? 1 : -1) * 0.55, 0, -tilt * 0.55);
    pivot.add(twig);

    g.add(pivot);
  }

  return g;
}

export interface ClutterBundle {
  readonly group: THREE.Group;
  readonly puddlePositions: Array<[number, number, number]>;
  dispose(): void;
}

/**
 * Populates a rich, dirty, hand-crafted PS1 environment using deterministic Bridson Poisson-disk
 * sampling with clean exclusion zones around actor paths and camera sightlines.
 */
export function buildEnvironmentClutter(options: {
  mood: 'sepia' | 'storm';
  terrainConfig: TerrainConfig;
  barkMat: THREE.Material;
  stoneMat: THREE.Material;
  seed?: number;
  exclusionZones: ExclusionZone[];
}): ClutterBundle {
  const { mood, terrainConfig, barkMat, stoneMat, seed = 404, exclusionZones } = options;
  const group = new THREE.Group();
  group.name = `clutter_${mood}`;

  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };
  const rng = createSeededRng(seed);
  const puddlePositions: Array<[number, number, number]> = [];

  const applyValueVariation = (
    inst: THREE.InstancedMesh,
    count: number,
    baseHex: number,
    lumVar = 0.14,
    hueShift = 0.03,
  ): void => {
    const col = new THREE.Color();
    const base = new THREE.Color(baseHex);
    const hsl = { h: 0, s: 0, l: 0 };
    base.getHSL(hsl);
    for (let i = 0; i < count; i++) {
      const dh = (rng() - 0.5) * 2 * hueShift;
      const dl = (rng() - 0.5) * 2 * lumVar;
      const ds = (rng() - 0.5) * 0.08;
      col.setHSL(
        (hsl.h + dh + 1) % 1,
        Math.max(0.02, Math.min(0.95, hsl.s + ds)),
        Math.max(0.12, Math.min(0.96, hsl.l + dl)),
      );
      inst.setColorAt(i, col);
    }
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
  };

  // 1) Alpha-masked crossed dry grass tufts (Poisson-disk + color value variation)
  const grassTex = track(createDryGrassCardTexture(mood));
  const grassMat = track(
    createPs1Material({
      map: grassTex,
      alphaTest: 0.5,
      side: THREE.DoubleSide,
      color: 0xffffff,
    }),
  );
  const grassPlaneA = track(new THREE.PlaneGeometry(0.46, 0.44));
  const grassPlaneB = track(new THREE.PlaneGeometry(0.46, 0.44));
  grassPlaneB.rotateY(Math.PI * 0.5);

  const grassPts = samplePoissonDisk({
    width: 15,
    depth: 15,
    minDist: 0.58,
    seed: seed + 11,
    maxSamples: 148,
    centerZ: -1.6,
    exclusionZones,
  });

  if (grassPts.length > 0) {
    const instA = new THREE.InstancedMesh(grassPlaneA, grassMat, grassPts.length);
    const instB = new THREE.InstancedMesh(grassPlaneB, grassMat, grassPts.length);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < grassPts.length; i++) {
      const p = grassPts[i]!;
      const y = sampleTerrainHeight(p.x, p.z, terrainConfig);
      const s = 0.72 + rng() * 0.95;
      dummy.position.set(p.x, y + 0.19 * s, p.z);
      dummy.rotation.set(0, rng() * Math.PI, (rng() - 0.5) * 0.18);
      dummy.scale.set(s, s * (0.85 + rng() * 0.45), s);
      dummy.updateMatrix();
      instA.setMatrixAt(i, dummy.matrix);
      instB.setMatrixAt(i, dummy.matrix);
    }
    instA.instanceMatrix.needsUpdate = true;
    instB.instanceMatrix.needsUpdate = true;
    const baseGrassHex = mood === 'storm' ? 0x99aaa4 : 0xd6d2b6;
    applyValueVariation(instA, grassPts.length, baseGrassHex, 0.14, 0.035);
    applyValueVariation(instB, grassPts.length, baseGrassHex, 0.14, 0.035);
    group.add(instA, instB);
  }

  // 2) Jagged mossy stones & pebbles with value variation
  const rockGeo = track(new THREE.DodecahedronGeometry(0.18, 1));
  const rockPts = samplePoissonDisk({
    width: 14,
    depth: 14,
    minDist: 1.0,
    seed: seed + 37,
    maxSamples: 64,
    centerZ: -1.8,
    exclusionZones,
  });
  if (rockPts.length > 0) {
    const rocks = new THREE.InstancedMesh(rockGeo, stoneMat, rockPts.length);
    rocks.castShadow = true;
    rocks.receiveShadow = true;
    const dummy = new THREE.Object3D();
    for (let i = 0; i < rockPts.length; i++) {
      const p = rockPts[i]!;
      const y = sampleTerrainHeight(p.x, p.z, terrainConfig);
      const sx = 0.55 + rng() * 1.45;
      const sy = 0.4 + rng() * 0.75;
      const sz = 0.55 + rng() * 1.2;
      dummy.position.set(p.x, y + 0.05 * sy, p.z);
      dummy.rotation.set(rng() * 0.6, rng() * Math.PI * 2, rng() * 0.5);
      dummy.scale.set(sx, sy, sz);
      dummy.updateMatrix();
      rocks.setMatrixAt(i, dummy.matrix);
    }
    rocks.instanceMatrix.needsUpdate = true;
    applyValueVariation(rocks, rockPts.length, mood === 'storm' ? 0xaab4be : 0xc4bfa8, 0.13, 0.02);
    group.add(rocks);
  }

  // 3) Fallen gnarled logs & roots with value variation
  const logGeo = track(new THREE.CylinderGeometry(0.055, 0.088, 1.08, 9));
  logGeo.rotateZ(Math.PI * 0.5);
  const logPts = samplePoissonDisk({
    width: 12.5,
    depth: 12.5,
    minDist: 2.35,
    seed: seed + 71,
    maxSamples: 14,
    centerZ: -1.8,
    exclusionZones,
  });
  if (logPts.length > 0) {
    const logs = new THREE.InstancedMesh(logGeo, barkMat, logPts.length);
    logs.castShadow = true;
    const dummy = new THREE.Object3D();
    for (let i = 0; i < logPts.length; i++) {
      const p = logPts[i]!;
      const y = sampleTerrainHeight(p.x, p.z, terrainConfig);
      dummy.position.set(p.x, y + 0.055, p.z);
      dummy.rotation.set((rng() - 0.5) * 0.14, rng() * Math.PI, (rng() - 0.5) * 0.12);
      dummy.scale.set(0.8 + rng() * 0.9, 0.8 + rng() * 0.5, 0.8 + rng() * 0.5);
      dummy.updateMatrix();
      logs.setMatrixAt(i, dummy.matrix);
    }
    logs.instanceMatrix.needsUpdate = true;
    applyValueVariation(logs, logPts.length, 0xb8ad9c, 0.12, 0.025);
    group.add(logs);
  }

  // 4) Scattered weathered bone fragments & small ritual skulls
  const boneMat = track(createPs1Material({ color: mood === 'storm' ? 0xaba79c : 0xd0c6ae }));
  const boneGeo = track(new THREE.CylinderGeometry(0.016, 0.022, 0.24, 4));
  boneGeo.rotateZ(Math.PI * 0.5);
  const bonePts = samplePoissonDisk({
    width: 8.5,
    depth: 8.5,
    minDist: 1.85,
    seed: seed + 113,
    maxSamples: 14,
    centerZ: -1.6,
    exclusionZones,
  });
  if (bonePts.length > 0) {
    const bones = new THREE.InstancedMesh(boneGeo, boneMat, bonePts.length);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < bonePts.length; i++) {
      const p = bonePts[i]!;
      const y = sampleTerrainHeight(p.x, p.z, terrainConfig);
      dummy.position.set(p.x, y + 0.02, p.z);
      dummy.rotation.set(0, rng() * Math.PI * 2, 0.06);
      dummy.scale.setScalar(0.85 + rng() * 0.7);
      dummy.updateMatrix();
      bones.setMatrixAt(i, dummy.matrix);
    }
    bones.instanceMatrix.needsUpdate = true;
    group.add(bones);
  }

  // 5) Reflective mud puddles (Fresnel dark sheen discs)
  const puddleMat = track(
    new THREE.MeshBasicMaterial({
      color: mood === 'storm' ? 0x3b5878 : 0x5c6050,
      transparent: true,
      opacity: mood === 'storm' ? 0.58 : 0.34,
      depthWrite: false,
    }),
  );
  const puddleGeo = track(new THREE.CircleGeometry(0.46, 10));
  puddleGeo.rotateX(-Math.PI * 0.5);
  const puddlePts = samplePoissonDisk({
    width: 9.5,
    depth: 9.5,
    minDist: 2.2,
    seed: seed + 157,
    maxSamples: mood === 'storm' ? 12 : 7,
    centerZ: -1.2,
    exclusionZones: exclusionZones.filter((z) => z.kind !== 'circle' || z.radius > 1.2),
  });
  for (let i = 0; i < puddlePts.length; i++) {
    const p = puddlePts[i]!;
    const y = sampleTerrainHeight(p.x, p.z, terrainConfig) + 0.014;
    const mesh = new THREE.Mesh(puddleGeo, puddleMat);
    mesh.position.set(p.x, y, p.z);
    mesh.scale.set(0.8 + rng() * 0.9, 1, 0.65 + rng() * 0.75);
    mesh.rotation.y = rng() * Math.PI;
    group.add(mesh);
    puddlePositions.push([p.x, y + 0.008, p.z]);
  }

  // 6) Classic Silent Hill alpha-masked chain-link wire fence segments + crooked posts
  const fenceTex = track(createChainLinkFenceTexture(3, 1.5));
  const fenceMat = track(
    createPs1Material({
      map: fenceTex,
      alphaTest: 0.45,
      side: THREE.DoubleSide,
      color: 0x8b9094,
    }),
  );
  const postMat = track(createPs1Material({ color: mood === 'storm' ? 0x3b3e42 : 0x453528 }));
  const fenceArc =
    mood === 'storm'
      ? [
          { x: 2.35, z: -2.8, rotY: -0.62, w: 3.4 },
          { x: -3.2, z: -1.4, rotY: 1.18, w: 3.2 },
          { x: 0.4, z: -5.2, rotY: 0.08, w: 3.8 },
        ]
      : [
          { x: -3.85, z: -4.2, rotY: 0.55, w: 3.0 },
          { x: 3.8, z: -4.4, rotY: -0.58, w: 3.0 },
        ];
  const postGeo = track(new THREE.CylinderGeometry(0.035, 0.048, 1.38, 5));
  for (const seg of fenceArc) {
    const fg = new THREE.Group();
    const y = sampleTerrainHeight(seg.x, seg.z, terrainConfig);
    fg.position.set(seg.x, y, seg.z);
    fg.rotation.y = seg.rotY;

    const panelGeo = track(new THREE.PlaneGeometry(seg.w, 1.18));
    const panel = new THREE.Mesh(panelGeo, fenceMat);
    panel.position.y = 0.64;
    fg.add(panel);

    const pL = new THREE.Mesh(postGeo, postMat);
    pL.position.set(-seg.w * 0.49, 0.68, 0);
    pL.rotation.z = 0.04;
    const pR = new THREE.Mesh(postGeo, postMat);
    pR.position.set(seg.w * 0.49, 0.68, 0);
    pR.rotation.z = -0.05;
    fg.add(pL, pR);

    group.add(fg);
  }

  return {
    group,
    puddlePositions,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}
