import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { createArchivistActor } from '../../src/actors/archivistActor.ts';
import { createNoiseSurfaceTexture } from '../../src/engine/canvasTextures.ts';
import { attachInkOutline, createPs1Material } from '../../src/engine/ps1Materials.ts';
import type { CameraPreset, TimelineFrameState } from '../../src/engine/timeline.ts';
import type { EpisodeSceneController } from '../../src/main.ts';
import { createScultaCutawayPlanetProp } from '../../src/props/cutawayProp.ts';

const CAMERA_PRESETS: Partial<Record<
  CameraPreset,
  { pos: [number, number, number]; target: [number, number, number] }
>> & { hero: { pos: [number, number, number]; target: [number, number, number] } } = {
  hero: { pos: [0.0, 1.46, 5.9], target: [0.0, 1.12, 0.0] },
  closeup: { pos: [-0.52, 1.54, 3.35], target: [-0.6, 1.38, 0.2] },
  cutaway: { pos: [0.56, 1.56, 4.95], target: [0.56, 1.5, -0.05] },
  wide: { pos: [0.0, 1.92, 6.45], target: [0.0, 1.1, 0.0] },
};

function createGothicBackdropTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Failed to create backdrop canvas');
  ctx.imageSmoothingEnabled = false;

  // Smooth stepped deep burgundy / plum Y2K / Silent Hill backdrop
  const bands = [
    '#14070e',
    '#1a0a12',
    '#220d17',
    '#2b111d',
    '#361423',
    '#411829',
    '#331321',
  ];
  const bandH = Math.ceil(size / bands.length);
  for (let i = 0; i < bands.length; i++) {
    ctx.fillStyle = bands[i]!;
    ctx.fillRect(0, i * bandH, size, bandH);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createBrutalistFloorTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Failed to create floor canvas');
  ctx.imageSmoothingEnabled = false;

  // Pale warm-grey architectural slab tiles so dark mascot & shadows pop crisply
  ctx.fillStyle = '#9c9498';
  ctx.fillRect(0, 0, size, size);

  ctx.fillStyle = '#91898e';
  ctx.fillRect(0, 0, 32, 32);
  ctx.fillRect(32, 32, 32, 32);

  // Subtle brutalist slab seams
  ctx.fillStyle = '#6f676c';
  ctx.fillRect(0, 31, 64, 1);
  ctx.fillRect(31, 0, 1, 64);
  ctx.fillRect(0, 63, 64, 1);
  ctx.fillRect(63, 0, 1, 64);

  // Fine pixel concrete speckling
  for (let y = 0; y < size; y += 2) {
    for (let x = 0; x < size; x += 2) {
      const h = ((x * 73 + y * 139) ^ (x * y)) & 31;
      if (h === 0) {
        ctx.fillStyle = 'rgba(255,248,250,0.09)';
        ctx.fillRect(x, y, 2, 2);
      } else if (h === 17) {
        ctx.fillStyle = 'rgba(30,18,24,0.09)';
        ctx.fillRect(x, y, 2, 2);
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 6);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createScene(viewWidth = 270, viewHeight = 480): EpisodeSceneController {
  const scene = new THREE.Scene();
  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const bgTex = track(createGothicBackdropTexture());
  scene.background = bgTex;
  scene.fog = new THREE.FogExp2(0x28101a, 0.055);

  const camera = new THREE.PerspectiveCamera(50, viewWidth / viewHeight, 0.1, 40);
  camera.position.set(...CAMERA_PRESETS.hero.pos);

  // High-contrast 3-point Y2K / RE4 gothic lighting (calibrated for sRGB post-pass)
  const hemi = new THREE.HemisphereLight(0xf6e2e8, 0x3b222e, 0.88);

  const keyLight = new THREE.DirectionalLight(0xfff4ea, 1.35);
  keyLight.position.set(2.4, 4.9, 3.6);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.near = 1;
  keyLight.shadow.camera.far = 14;
  keyLight.shadow.camera.left = -3.4;
  keyLight.shadow.camera.right = 3.4;
  keyLight.shadow.camera.top = 3.8;
  keyLight.shadow.camera.bottom = -2.2;
  keyLight.shadow.bias = -0.0012;

  const rimLight = new THREE.DirectionalLight(0xffb4d2, 0.95);
  rimLight.position.set(-3.2, 2.8, -2.6);

  const fillLight = new THREE.DirectionalLight(0xd4dce8, 0.42);
  fillLight.position.set(-2.2, 1.6, 3.0);

  scene.add(hemi, keyLight, rimLight, fillLight);

  // Pale warm-grey brutalist studio floor catching crisp hard PS1 shadows
  const floorTex = track(createBrutalistFloorTexture());
  const floorGeo = track(new THREE.PlaneGeometry(16, 16, 10, 10));
  const floorMat = track(createPs1Material({ map: floorTex, snapResolution: [135, 240] }));
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.rotation.x = -Math.PI * 0.5;
  floor.receiveShadow = true;
  scene.add(floor);

  // Subtle architectural stone backwall plinths for grounded Y2K depth
  const blockTex = track(createNoiseSurfaceTexture('#8a8186', '#9e959a', 13));
  const blockMat = track(createPs1Material({ map: blockTex, emissive: 0x160d12, emissiveIntensity: 0.14 }));
  const makeArchBlock = (w: number, h: number, d: number, x: number, y: number, z: number): void => {
    const geo = track(new THREE.BoxGeometry(w, h, d));
    const mesh = new THREE.Mesh(geo, blockMat);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    const outline = attachInkOutline(mesh, 0.015, [135, 240], 0x09060b);
    track(outline.material);
    scene.add(mesh);
  };
  makeArchBlock(1.4, 0.34, 1.2, -0.78, 0.17, -1.65);
  makeArchBlock(0.62, 1.65, 0.62, -1.62, 0.825, -2.05);
  makeArchBlock(0.68, 1.12, 0.68, 1.56, 0.56, -2.15);

  // Sculta brutalist stage pedestal under the cutaway planet
  const pedGroup = new THREE.Group();
  pedGroup.position.set(0.56, 0, -0.05);
  scene.add(pedGroup);

  const pedMat = track(createPs1Material({ color: 0x9c9498, emissive: 0x1d1218, emissiveIntensity: 0.12 }));
  const loader = new GLTFLoader();
  const pedReady = loader
    .loadAsync('/models/stage-pedestal.glb')
    .then((gltf) => {
      const meshes: THREE.Mesh[] = [];
      gltf.scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh) meshes.push(obj);
      });
      for (const obj of meshes) {
        obj.geometry.computeVertexNormals();
        track(obj.geometry);
        obj.material = pedMat;
        obj.castShadow = true;
        obj.receiveShadow = true;
        const outline = attachInkOutline(obj, 0.014, [135, 240], 0x09060b);
        track(outline.material);
      }
      pedGroup.add(gltf.scene);
    })
    .catch((err) => {
      console.warn('[PS1 Studio] Pedestal GLB load fallback:', err);
      const geo = track(new THREE.BoxGeometry(0.9, 0.62, 0.78));
      const mesh = new THREE.Mesh(geo, pedMat);
      mesh.position.y = 0.31;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      pedGroup.add(mesh);
    });

  // Original Y2K / PS1 / RE4 gothic Archivist mascot framed cleanly left-of-center
  const actor = createArchivistActor();
  actor.group.position.set(-0.64, 0, 0.22);
  actor.group.rotation.y = 0.26;
  scene.add(actor.group);

  // Sculta-backed cutaway Earth prop floating cleanly over pedestal (matches 0.62m GLB radius)
  const planet = createScultaCutawayPlanetProp(0.62);
  planet.group.scale.setScalar(0.84);
  planet.group.position.set(0.56, 1.56, -0.05);
  scene.add(planet.group);

  // Subtle deterministic drifting atmospheric dust motes
  const moteCount = 28;
  const moteBase = new Float32Array(moteCount * 3);
  const motePositions = new Float32Array(moteCount * 3);
  for (let i = 0; i < moteCount; i++) {
    const seed = (i + 1) * 1.6180339;
    moteBase[i * 3] = Math.sin(seed * 7.3) * 1.8;
    moteBase[i * 3 + 1] = 0.4 + ((i * 0.37) % 2.4);
    moteBase[i * 3 + 2] = -1.6 + Math.cos(seed * 5.1) * 1.6;
  }
  const moteGeo = track(new THREE.BufferGeometry());
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePositions, 3));
  const moteMat = track(
    new THREE.PointsMaterial({
      color: 0xf2cfd9,
      size: 0.045,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    }),
  );
  const motes = new THREE.Points(moteGeo, moteMat);
  scene.add(motes);

  const ready = Promise.all([pedReady, planet.ready ?? Promise.resolve()]).then(() => undefined);

  const lookTarget = new THREE.Vector3();
  const smoothPos = new THREE.Vector3(...CAMERA_PRESETS.hero.pos);
  const smoothTarget = new THREE.Vector3(...CAMERA_PRESETS.hero.target);

  const update = (state: TimelineFrameState) => {
    actor.setPose(state.activePose, state.poseBlend, state.previousPose, state.timeSec);
    actor.setMouthOpen(state.mouthOpen);

    // Floating hover motion above the brutalist plinth
    planet.group.position.y = 1.56 + Math.sin(state.timeSec * 1.9) * 0.036;
    planet.setProgress(state.cutaway.progress, state.timeSec);

    // Deterministic dust mote drift
    const attr = moteGeo.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < moteCount; i++) {
      const bx = moteBase[i * 3]!;
      const by = moteBase[i * 3 + 1]!;
      const bz = moteBase[i * 3 + 2]!;
      attr.setXYZ(
        i,
        bx + Math.sin(state.timeSec * 0.45 + i * 1.7) * 0.14,
        by + Math.cos(state.timeSec * 0.35 + i * 1.3) * 0.09,
        bz + Math.sin(state.timeSec * 0.28 + i * 0.9) * 0.1,
      );
    }
    attr.needsUpdate = true;

    // Deterministic smooth camera preset transition (pure function of state!)
    const preset = CAMERA_PRESETS[state.cameraPreset] ?? CAMERA_PRESETS.hero;
    const swayX = Math.sin(state.timeSec * 0.65) * 0.05;
    const swayY = Math.cos(state.timeSec * 0.5) * 0.025;
    smoothPos.set(preset.pos[0] + swayX, preset.pos[1] + swayY, preset.pos[2]);
    smoothTarget.set(preset.target[0], preset.target[1], preset.target[2]);
    camera.position.copy(smoothPos);
    lookTarget.copy(smoothTarget);
    camera.lookAt(lookTarget);

    // Presenter subtly tracks camera or cutaway core
    actor.lookAt(state.cameraPreset === 'cutaway' ? planet.group.position : camera.position);

    return planet.projectLabels(state.labels, camera, viewWidth, viewHeight);
  };

  const dispose = (): void => {
    actor.dispose();
    planet.dispose();
    for (const d of disposables) d.dispose();
  };

  return { scene, camera, ready, update, dispose };
}
