import * as THREE from 'three';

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
  count = 140,
  areaWidth = 10,
  areaHeight = 8,
  areaDepth = 10,
): PixelRainController {
  const group = new THREE.Group();
  const rng = makeRng(709);
  const geo = new THREE.BoxGeometry(0.011, 0.28, 0.011);
  const mat = new THREE.MeshBasicMaterial({
    color: 0xaec8e8,
    transparent: true,
    opacity: 0.36,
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

export interface FloatingWaterController {
  readonly group: THREE.Group;
  update(timeSec: number): void;
  dispose(): void;
}

/** Floating shimmering square of water with orbiting pixel bees & small blossoms (Act 2 climax). */
export function createFloatingWaterMirror(size = 1.6): FloatingWaterController {
  const group = new THREE.Group();

  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#255278';
  ctx.fillRect(0, 0, 64, 64);
  for (let y = 0; y < 64; y += 4) {
    ctx.fillStyle = y % 8 === 0 ? '#3b79ab' : '#1b3f5e';
    ctx.fillRect(0, y, 64, 2);
  }
  for (let i = 0; i < 18; i++) {
    ctx.fillStyle = '#9cd3ff';
    ctx.fillRect((i * 19) % 58, (i * 13) % 58, 5, 1);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;

  const waterGeo = new THREE.BoxGeometry(size, 0.08, size);
  const waterMat = new THREE.MeshBasicMaterial({
    map: tex,
    color: 0xcbe8ff,
    transparent: true,
    opacity: 0.9,
  });
  const water = new THREE.Mesh(waterGeo, waterMat);
  group.add(water);

  // Thin glowing frame around water slab
  const edgesGeo = new THREE.EdgesGeometry(waterGeo);
  const edgesMat = new THREE.LineBasicMaterial({ color: 0xa6e1ff });
  group.add(new THREE.LineSegments(edgesGeo, edgesMat));

  // Orbiting pixel bees & floating flowers
  const beeGeo = new THREE.BoxGeometry(0.06, 0.04, 0.08);
  const beeMat = new THREE.MeshBasicMaterial({ color: 0xf4c542 });
  const wingMat = new THREE.MeshBasicMaterial({ color: 0xf5f5f5, side: THREE.DoubleSide });
  const wingGeo = new THREE.PlaneGeometry(0.08, 0.04);

  const bees: THREE.Group[] = [];
  for (let i = 0; i < 6; i++) {
    const b = new THREE.Group();
    b.add(new THREE.Mesh(beeGeo, beeMat));
    const lw = new THREE.Mesh(wingGeo, wingMat);
    lw.position.set(-0.04, 0.03, 0);
    lw.rotation.x = Math.PI * 0.5;
    const rw = lw.clone();
    rw.position.x = 0.04;
    b.add(lw, rw);
    group.add(b);
    bees.push(b);
  }

  const petalGeo = new THREE.OctahedronGeometry(0.065, 0);
  const petalMat = new THREE.MeshLambertMaterial({ color: 0xe87b9a, flatShading: true });
  const petals: THREE.Mesh[] = [];
  for (let i = 0; i < 4; i++) {
    const p = new THREE.Mesh(petalGeo, petalMat);
    group.add(p);
    petals.push(p);
  }

  const update = (timeSec: number): void => {
    tex.offset.x = (timeSec * 0.08) % 1;
    tex.offset.y = Math.sin(timeSec * 0.7) * 0.05;
    group.position.y += 0;
    water.rotation.y = Math.sin(timeSec * 0.5) * 0.05;

    for (let i = 0; i < bees.length; i++) {
      const a = timeSec * (1.8 + (i % 3) * 0.4) + (i * Math.PI * 2) / bees.length;
      const r = 0.35 + (i % 2) * 0.32;
      const b = bees[i]!;
      b.position.set(
        Math.cos(a) * r,
        0.24 + Math.sin(timeSec * 4.5 + i) * 0.14,
        Math.sin(a) * r,
      );
      b.rotation.y = -a;
    }
    for (let i = 0; i < petals.length; i++) {
      const p = petals[i]!;
      const a = i * 1.57 + timeSec * 0.3;
      p.position.set(Math.cos(a) * 0.42, 0.08 + Math.sin(timeSec * 2 + i) * 0.02, Math.sin(a) * 0.42);
      p.rotation.y = timeSec * 0.6 + i;
    }
  };

  return {
    group,
    update,
    dispose: () => {
      waterGeo.dispose();
      waterMat.dispose();
      edgesGeo.dispose();
      edgesMat.dispose();
      beeGeo.dispose();
      beeMat.dispose();
      wingGeo.dispose();
      wingMat.dispose();
      petalGeo.dispose();
      petalMat.dispose();
      tex.dispose();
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

/** Ash / snow drifting motes for eerie foggy atmosphere. */
export function createDriftingMotes(
  count = 60,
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
    size: 0.08,
    transparent: true,
    opacity: 0.55,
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
