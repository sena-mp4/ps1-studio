import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { PresenterExpression } from '../../src/actors/acting.ts';
import { createPresenterV2 } from '../../src/actors/presenterV2.ts';
import { createPs1Npc, type Ps1NpcRig } from '../../src/actors/ps1Npc.ts';
import {
  applyDirectedCamera,
  evaluateCameraShot,
  type CameraSubShot,
} from '../../src/engine/cameraDirector.ts';
import {
  createOakBarkTexture,
  createRustedMetalTexture,
  createSandstoneMossTexture,
  createWoodPlankTexture,
} from '../../src/engine/canvasTextures.ts';
import {
  buildEnvironmentClutter,
  createForkedDeadTree,
} from '../../src/engine/clutter.ts';
import {
  createBarrierGridCylinder,
  createBranchingLightning,
  createCampfireFx,
  createCrowFlock,
  createDiagonalRainStreaks,
  createDriftingGritParticles,
  createDriftingMotes,
  createFloatingWaterMirror,
  createMonumentalYearSprite,
  createPixelBurst,
  createPixelRainSheet,
  createPuddleRipples,
  createVolumetricShaft,
} from '../../src/engine/pixelFx.ts';
import {
  applyBuoyancy,
  applySemiRagdoll,
  createVerletRopeMesh,
} from '../../src/engine/physicsSim.ts';
import { createPlanarReflectionSurface } from '../../src/engine/planarReflection.ts';
import { evaluateSoftBodySquash, type RagdollPartSpec } from '../../src/core/physics.ts';
import {
  attachInkOutline,
  createPs1CelMaterial,
  createPs1Material,
  updateCelEnvironment,
} from '../../src/engine/ps1Materials.ts';
import type { ColorGradePreset } from '../../src/engine/ps1Renderer.ts';
import {
  activateStage,
  type StageDescriptor,
} from '../../src/engine/storyboard.ts';
import {
  createDisplacedSplatTerrain,
  sampleTerrainHeight,
  type TerrainConfig,
} from '../../src/engine/terrainShader.ts';
import type { TimelineFrameState } from '../../src/engine/timeline.ts';
import type { EpisodeSceneController } from '../../src/main.ts';
import {
  clampCalloutPosition,
  computeCutawayTransform,
  type ProjectedCallout,
} from '../../src/props/cutawayProp.ts';

// Canonical seamless-loop framing used identically at t=0.0 and final outro frames
const INTRO_LOOP_SHOT: CameraSubShot = {
  id: 'loop-hero',
  mode: 'static-lock',
  from: 0,
  to: 1,
  start: { pos: [0.0, 1.38, 3.16], look: [0.0, 0.94, 0.0], fov: 46 },
  sway: 0,
  snapZoomOnGold: false,
};

function createStarfield(count = 180): THREE.Points {
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const a = (i * 2.39996) % (Math.PI * 2);
    const r = 7.5 + (i % 8) * 1.45;
    positions[i * 3] = Math.cos(a) * r;
    positions[i * 3 + 1] = -2 + ((i * 1.73) % 10);
    positions[i * 3 + 2] = -6 - ((i * 0.91) % 12);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.PointsMaterial({ color: 0xe6ecff, size: 0.085, sizeAttenuation: true });
  return new THREE.Points(geo, mat);
}

/** Builds 12 articulated deer-like stone legs arranged symmetrically around the spider construct. */
function buildTwelveStoneLegs(
  mat: THREE.Material,
  track: <T extends { dispose: () => void }>(item: T) => T,
): Array<{ hip: THREE.Group; knee: THREE.Group; phase: number; side: number }> {
  const legs: Array<{ hip: THREE.Group; knee: THREE.Group; phase: number; side: number }> = [];
  // Sculpted deer-like stone legs (12 articulated limbs)
  const upperGeo = track(new THREE.CylinderGeometry(0.052, 0.068, 0.88, 10));
  const lowerGeo = track(new THREE.CylinderGeometry(0.032, 0.052, 1.02, 10));
  const hoofGeo = track(new THREE.CylinderGeometry(0.044, 0.056, 0.08, 8));

  for (let i = 0; i < 6; i++) {
    for (const side of [-1, 1]) {
      const zOff = -0.45 + i * 0.18;
      const hip = new THREE.Group();
      hip.position.set(side * 0.56, 0.05, zOff);

      const upper = new THREE.Mesh(upperGeo, mat);
      upper.position.set(side * 0.24, 0.22, 0);
      upper.rotation.z = side * -0.95;
      upper.castShadow = true;
      const uo = attachInkOutline(upper, 0.009, [180, 320], 0x0a090d);
      track(uo.material);
      hip.add(upper);

      const knee = new THREE.Group();
      knee.position.set(side * 0.52, 0.42, 0);
      hip.add(knee);

      const lower = new THREE.Mesh(lowerGeo, mat);
      lower.position.set(side * 0.18, -0.5, 0);
      lower.rotation.z = side * 0.34;
      lower.castShadow = true;
      const lo = attachInkOutline(lower, 0.0085, [180, 320], 0x0a090d);
      track(lo.material);
      knee.add(lower);

      const hoof = new THREE.Mesh(hoofGeo, mat);
      hoof.position.set(side * 0.34, -0.98, 0);
      knee.add(hoof);

      legs.push({ hip, knee, phase: i * 0.85 + (side < 0 ? Math.PI : 0), side });
    }
  }
  return legs;
}

/** Builds jagged carved black obsidian crystal shard clusters (NO blue zigzag blocks!). */
function buildObsidianThorns(
  mat: THREE.Material,
  track: <T extends { dispose: () => void }>(item: T) => T,
): THREE.Group {
  const g = new THREE.Group();
  const shardGeo = track(new THREE.ConeGeometry(0.036, 0.24, 4));
  const specs: Array<{ pos: [number, number, number]; rot: [number, number, number]; s: number }> = [
    { pos: [0.0, 0.36, 0.06], rot: [0.22, 0.4, 0.18], s: 1.15 },
    { pos: [-0.03, 0.20, 0.09], rot: [0.45, -0.6, -0.24], s: 0.96 },
    { pos: [0.03, 0.06, 0.08], rot: [-0.15, 0.9, 0.36], s: 1.08 },
    { pos: [-0.02, -0.09, 0.07], rot: [0.32, 0.1, -0.4], s: 0.9 },
    { pos: [0.02, -0.24, 0.05], rot: [-0.28, -0.8, 0.2], s: 0.82 },
    { pos: [0.0, 0.13, 0.02], rot: [1.15, 0.2, 0.0], s: 0.95 },
  ];
  for (const sp of specs) {
    const m = new THREE.Mesh(shardGeo, mat);
    m.position.set(...sp.pos);
    m.rotation.set(...sp.rot);
    m.scale.set(sp.s, sp.s, sp.s * 0.72);
    const o = attachInkOutline(m, 0.008, [135, 240], 0x050508);
    track(o.material);
    g.add(m);
  }
  return g;
}

/** Crisp remote-control transmitter box held during Beat 7 switch insert cut. */
function buildRemoteControl(
  track: <T extends { dispose: () => void }>(item: T) => T,
): { group: THREE.Group; ledMat: THREE.MeshBasicMaterial; switchMesh: THREE.Mesh } {
  const group = new THREE.Group();
  const body = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.18, 0.24, 0.075)),
    track(createPs1Material({ color: 0x3b4045 })),
  );
  const o = attachInkOutline(body, 0.008, [135, 240], 0x09080c);
  track(o.material);
  group.add(body);

  const ant = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.008, 0.011, 0.22, 5)),
    track(createPs1Material({ color: 0x1b1d1f })),
  );
  ant.position.set(0.06, 0.22, 0);
  group.add(ant);

  const ledMat = track(new THREE.MeshBasicMaterial({ color: 0xff2b20 }));
  const led = new THREE.Mesh(track(new THREE.BoxGeometry(0.042, 0.042, 0.02)), ledMat);
  led.position.set(-0.045, 0.075, 0.042);
  group.add(led);

  const switchMesh = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.055, 0.032, 0.055)),
    track(new THREE.MeshBasicMaterial({ color: 0xd93829 })),
  );
  switchMesh.position.set(0.035, -0.02, 0.048);
  group.add(switchMesh);

  return { group, ledMat, switchMesh };
}

// =========================================================================
// 24 DYNAMIC SUB-SHOTS CHOREOGRAPHED ACROSS 10 BEATS (Episode 01 v2)
// =========================================================================
const BEAT_SUBSHOTS: Record<string, CameraSubShot[]> = {
  b01_hook: [
    {
      id: 'b01_intro',
      mode: 'dolly-in',
      from: 0,
      to: 0.72,
      start: INTRO_LOOP_SHOT.start,
      end: { pos: [0.08, 1.44, 2.38], look: [-0.04, 1.06, 0.0], fov: 43 },
      sway: 0.014,
    },
    {
      id: 'b01_eye_insert',
      mode: 'insert-cut',
      from: 0.72,
      to: 1.0,
      start: { pos: [-0.12, 1.48, 1.24], look: [0.0, 1.42, 0.25], fov: 35 },
      end: { pos: [-0.06, 1.48, 1.12], look: [0.0, 1.43, 0.25], fov: 34 },
      sway: 0.008,
    },
  ],
  b02_ring: [
    {
      id: 'b02_aerial_orbit',
      mode: 'orbit-arc',
      from: 0,
      to: 0.56,
      start: { pos: [3.8, 3.8, 4.2], look: [0, 0.8, -2.1], fov: 48 },
      orbitCenter: [0.0, 0.85, -2.1],
      orbitRadius: 5.4,
      orbitHeight: 3.15,
      orbitStartAngle: 0.72,
      orbitEndAngle: -0.25,
      sway: 0.018,
    },
    {
      id: 'b02_campfire_pov',
      mode: 'prop-pov',
      from: 0.56,
      to: 1.0,
      start: { pos: [2.05, 0.72, -3.05], look: [0.15, 0.62, -2.05], fov: 56, rollRad: -0.035 },
      end: { pos: [1.85, 0.78, -2.92], look: [0.12, 0.72, -2.05], fov: 52, rollRad: -0.015 },
      sway: 0.015,
    },
  ],
  b03_barrier: [
    {
      id: 'b03_diorama_wide',
      mode: 'dolly-in',
      from: 0,
      to: 0.52,
      start: { pos: [-0.15, 1.38, 4.55], look: [-0.08, 0.96, -0.15], fov: 50 },
      end: { pos: [-0.04, 1.36, 4.05], look: [-0.02, 0.98, -0.22], fov: 48 },
      sway: 0.012,
    },
    {
      id: 'b03_barrier_hit',
      mode: 'snap-zoom',
      from: 0.52,
      to: 0.82,
      start: { pos: [-0.28, 1.38, 3.65], look: [-0.02, 1.02, -0.25], fov: 49 },
      end: { pos: [-0.14, 1.34, 3.05], look: [0.06, 1.04, -0.25], fov: 44 },
      impacts: [{ at: 0.65, duration: 0.14, amp: 0.08 }],
      sway: 0.016,
    },
    {
      id: 'b03_presenter_react',
      mode: 'shot-reverse-shot',
      from: 0.82,
      to: 1.0,
      start: { pos: [-0.22, 1.44, 1.45], look: [-0.56, 1.38, 0.22], fov: 38 },
      end: { pos: [-0.18, 1.44, 1.32], look: [-0.56, 1.40, 0.22], fov: 36 },
      sway: 0.01,
    },
  ],
  b04_truce: [
    {
      id: 'b04_low_dutch',
      mode: 'low-dutch',
      from: 0,
      to: 0.58,
      start: { pos: [-2.15, 0.78, 1.35], look: [-0.25, 1.12, -2.05], fov: 50, rollRad: 0.075 },
      end: { pos: [-1.15, 1.02, 0.85], look: [-0.35, 1.15, -2.0], fov: 46, rollRad: 0.04 },
      sway: 0.02,
    },
    {
      id: 'b04_whisper_lean',
      mode: 'dolly-in',
      from: 0.58,
      to: 1.0,
      start: { pos: [0.05, 1.44, 1.62], look: [0.0, 1.32, 0.25], fov: 40 },
      end: { pos: [0.02, 1.42, 1.24], look: [0.0, 1.36, 0.25], fov: 36 },
      sway: 0.012,
    },
  ],
  b05_eras: [
    {
      id: 'b05_gaul_duel',
      mode: 'dolly-in',
      from: 0,
      to: 0.35,
      start: { pos: [0.25, 1.36, 1.95], look: [0.0, 1.05, -1.65], fov: 48 },
      end: { pos: [0.08, 1.32, 1.45], look: [0.0, 1.08, -1.65], fov: 46 },
      sway: 0.016,
    },
    {
      id: 'b05_knight_whip',
      mode: 'whip-pan',
      from: 0.35,
      to: 0.69,
      start: { pos: [-1.15, 1.32, 1.55], look: [0.05, 1.08, -1.65], fov: 48, rollRad: -0.04 },
      end: { pos: [0.12, 1.34, 1.42], look: [0.02, 1.12, -1.65], fov: 46, rollRad: 0.02 },
      impacts: [{ at: 0.52, duration: 0.1, amp: 0.05 }],
      sway: 0.018,
    },
    {
      id: 'b05_modern_standoff',
      mode: 'low-dutch',
      from: 0.69,
      to: 1.0,
      start: { pos: [0.0, 1.26, 1.85], look: [0.0, 1.10, -1.65], fov: 48, rollRad: 0.04 },
      end: { pos: [-0.08, 1.24, 1.35], look: [0.0, 1.10, -1.65], fov: 45, rollRad: 0.025 },
      sway: 0.016,
    },
  ],
  b06_rifle: [
    {
      id: 'b06_split_reveal',
      mode: 'dolly-in',
      from: 0,
      to: 0.62,
      start: { pos: [0.0, 1.42, 3.35], look: [0.0, 1.32, 0.0], fov: 48 },
      end: { pos: [0.0, 1.38, 2.85], look: [0.0, 1.32, 0.0], fov: 46 },
      sway: 0.01,
    },
    {
      id: 'b06_thorn_macro',
      mode: 'low-dutch',
      from: 0.62,
      to: 1.0,
      start: { pos: [0.28, 1.28, 1.92], look: [0.0, 1.34, 0.04], fov: 44, rollRad: -0.06 },
      end: { pos: [-0.22, 1.42, 1.72], look: [0.0, 1.36, 0.04], fov: 42, rollRad: 0.04 },
      sway: 0.012,
    },
  ],
  b07_robot: [
    {
      id: 'b07_switch_insert',
      mode: 'insert-cut',
      from: 0,
      to: 0.24,
      start: { pos: [-0.62, 1.38, 1.56], look: [-1.25, 1.24, 0.05], fov: 44 },
      end: { pos: [-0.68, 1.34, 1.32], look: [-1.25, 1.24, 0.05], fov: 40 },
      sway: 0.01,
    },
    {
      id: 'b07_cctv_approach',
      mode: 'dolly-in',
      from: 0.24,
      to: 0.72,
      start: { pos: [0.42, 1.36, 1.95], look: [0.02, 0.72, -1.42], fov: 50 },
      end: { pos: [0.30, 1.22, 1.55], look: [0.04, 0.68, -1.42], fov: 48 },
      sway: 0.02,
    },
    {
      id: 'b07_smash_shake',
      mode: 'snap-zoom',
      from: 0.72,
      to: 1.0,
      start: { pos: [0.22, 1.06, 1.15], look: [0.08, 0.68, -1.35], fov: 48, rollRad: 0.08 },
      end: { pos: [0.28, 0.96, 0.78], look: [0.12, 0.64, -1.25], fov: 54, rollRad: -0.14 },
      impacts: [{ at: 0.74, duration: 0.25, amp: 0.14 }],
      sway: 0.03,
    },
  ],
  b08_storm: [
    {
      id: 'b08_construct_dutch',
      mode: 'low-dutch',
      from: 0,
      to: 0.42,
      start: { pos: [2.25, 1.52, 2.95], look: [0.08, 0.92, -2.05], fov: 52, rollRad: -0.055 },
      end: { pos: [2.45, 1.62, 2.25], look: [0.18, 0.96, -2.0], fov: 48, rollRad: -0.03 },
      impacts: [{ at: 0.16, duration: 0.08, amp: 0.07 }],
      sway: 0.022,
    },
    {
      id: 'b08_commander_aim',
      mode: 'shot-reverse-shot',
      from: 0.42,
      to: 0.66,
      start: { pos: [-0.25, 1.48, 1.28], look: [-1.1, 1.18, -0.35], fov: 42 },
      end: { pos: [-0.42, 1.45, 0.95], look: [-1.15, 1.22, -0.3], fov: 40 },
      impacts: [{ at: 0.56, duration: 0.08, amp: 0.06 }],
      sway: 0.02,
    },
    {
      id: 'b08_water_pov',
      mode: 'prop-pov',
      from: 0.66,
      to: 1.0,
      start: { pos: [0.62, 1.28, 0.85], look: [0.0, 1.02, -1.1], fov: 54, rollRad: 0.03 },
      end: { pos: [-0.35, 1.32, 1.05], look: [0.0, 1.04, -1.12], fov: 48, rollRad: -0.02 },
      sway: 0.014,
    },
  ],
  b09_echoes: [
    {
      id: 'b09_betrayal',
      mode: 'low-dutch',
      from: 0,
      to: 0.4,
      start: { pos: [0.42, 1.48, 1.95], look: [-0.55, 1.15, -0.75], fov: 46, rollRad: 0.06 },
      end: { pos: [0.22, 1.38, 1.45], look: [-0.45, 1.08, -1.05], fov: 44, rollRad: 0.03 },
      impacts: [{ at: 0.22, duration: 0.12, amp: 0.11 }],
      sway: 0.02,
    },
    {
      id: 'b09_sink_echoes',
      mode: 'orbit-arc',
      from: 0.4,
      to: 1.0,
      start: { pos: [0.35, 1.5, 1.65], look: [0.18, 0.92, -1.65], fov: 46 },
      orbitCenter: [0.2, 0.9, -1.6],
      orbitRadius: 2.35,
      orbitHeight: 1.38,
      orbitStartAngle: 0.3,
      orbitEndAngle: -0.45,
      sway: 0.016,
    },
  ],
  b10_dice_loop: [
    {
      id: 'b10_dice_pov',
      mode: 'prop-pov',
      from: 0,
      to: 0.78,
      start: { pos: [0.0, 1.75, 3.6], look: [0.0, 1.35, -2.4], fov: 50 },
      end: { pos: [0.46, 0.56, 0.92], look: [0.0, 0.22, -0.18], fov: 44, rollRad: -0.04 },
      sway: 0.012,
    },
    {
      id: 'b10_loop_return',
      mode: 'static-lock',
      from: 0.78,
      to: 1.0,
      start: INTRO_LOOP_SHOT.start,
      sway: 0,
      snapZoomOnGold: false,
    },
  ],
};

const EXPRESSION_MAP: Record<string, PresenterExpression> = {
  b01_hook: 'suspicious',
  b02_ring: 'calm',
  b03_barrier: 'wide-shock',
  b04_truce: 'intense',
  b05_eras: 'wide-shock',
  b06_rifle: 'suspicious',
  b07_robot: 'frown',
  b08_storm: 'wide-shock',
  b09_echoes: 'frown',
  b10_dice_loop: 'calm',
};

export function createScene(viewWidth = 270, viewHeight = 480): EpisodeSceneController {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x5c5d49);
  const fog = new THREE.FogExp2(0x5c5d49, 0.082);
  scene.fog = fog;

  const camera = new THREE.PerspectiveCamera(44, viewWidth / viewHeight, 0.08, 80);
  applyDirectedCamera(camera, evaluateCameraShot([INTRO_LOOP_SHOT], 0, 0, false));

  const disposables: Array<{ dispose: () => void }> = [];
  const stageCelMats: THREE.ShaderMaterial[] = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };
  const trackCel = (m: THREE.ShaderMaterial): THREE.ShaderMaterial => {
    stageCelMats.push(m);
    return track(m);
  };

  // Shared 3-point + storm lightning + campfire bounce lights
  const hemi = new THREE.HemisphereLight(0xd2d4c0, 0x26241f, 0.92);
  scene.add(hemi);
  const keyLight = new THREE.DirectionalLight(0xfff1d4, 1.48);
  keyLight.position.set(4, 7.5, 5);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(512, 512);
  keyLight.shadow.camera.near = 0.5;
  keyLight.shadow.camera.far = 28;
  keyLight.shadow.camera.left = -9;
  keyLight.shadow.camera.right = 9;
  keyLight.shadow.camera.top = 9;
  keyLight.shadow.camera.bottom = -9;
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(0x8aa2c8, 0.62);
  rimLight.position.set(-4, 4, -5);
  scene.add(rimLight);

  const lightningLight = new THREE.DirectionalLight(0xeef6ff, 0);
  lightningLight.position.set(-2, 10, 4);
  scene.add(lightningLight);

  const fireLight = new THREE.PointLight(0xff9b38, 1.65, 6.5);
  fireLight.position.set(1.05, 0.52, -2.35);
  scene.add(fireLight);

  const lampLight = new THREE.PointLight(0xffb347, 0, 7.5);
  lampLight.position.set(-1.3, 1.7, -1.6);
  scene.add(lampLight);

  const dioramaFill = new THREE.PointLight(0xffe9d2, 0, 9);
  dioramaFill.position.set(0.3, 2.1, 2.2);
  scene.add(dioramaFill);

  // Gritty textures & cel-shaded hero materials
  const sandstoneTex = track(createSandstoneMossTexture());
  const barkTex = track(createOakBarkTexture('#3d2b1e'));
  const rustTex = track(createRustedMetalTexture());
  const plankTex = track(createWoodPlankTexture('#5c452d'));

  const stoneMat = trackCel(
    createPs1CelMaterial({
      map: sandstoneTex,
      color: 0xbcb79c,
      shadowColor: 0x5c5a4a,
      edgeWear: 0.24,
      edgeWearColor: 0xd8d3b8,
      cavityAo: 0.24,
      facetBump: 0.08,
    }),
  );
  const barkMat = trackCel(
    createPs1CelMaterial({
      map: barkTex,
      color: 0x8f6c4f,
      shadowColor: 0x3b2a1d,
      edgeWear: 0.16,
      edgeWearColor: 0xb89674,
      cavityAo: 0.28,
    }),
  );
  const rustMat = trackCel(
    createPs1CelMaterial({
      map: rustTex,
      color: 0x9aa0a6,
      shadowColor: 0x3d4044,
      edgeWear: 0.28,
      edgeWearColor: 0xc8c0b4,
      cavityAo: 0.24,
    }),
  );
  const plankMat = trackCel(
    createPs1CelMaterial({
      map: plankTex,
      color: 0xa68562,
      shadowColor: 0x453220,
      edgeWear: 0.18,
    }),
  );
  const obsidianMat = trackCel(
    createPs1CelMaterial({
      color: 0x100e18,
      shadowColor: 0x040307,
      edgeWear: 0.34,
      edgeWearColor: 0x565d74,
      celThreshold: 0.25,
      sssColor: 0x1b162a,
      sssStrength: 0.1,
    }),
  );
  const rifleWoodMat = trackCel(
    createPs1CelMaterial({
      map: barkTex,
      color: 0xe6ba88,
      shadowColor: 0x7a512a,
      edgeWear: 0.24,
      edgeWearColor: 0xf4d6ad,
      cavityAo: 0.22,
      fogDensity: 0.025,
    }),
  );
  const heartwoodMat = trackCel(
    createPs1CelMaterial({
      map: plankTex,
      color: 0xca9a6a,
      shadowColor: 0x8a613a,
      edgeWear: 0.14,
      fogDensity: 0.025,
    }),
  );
  const boneMat = trackCel(
    createPs1CelMaterial({
      color: 0xe2d7be,
      shadowColor: 0x8c816a,
      edgeWear: 0.22,
      edgeWearColor: 0xf5efe0,
      cavityAo: 0.24,
    }),
  );
  const spiderStoneMat = trackCel(
    createPs1CelMaterial({
      color: 0x5c6466,
      shadowColor: 0x252a2e,
      edgeWear: 0.3,
      edgeWearColor: 0x9aa6ac,
      cavityAo: 0.26,
    }),
  );
  const metalWeaponMat = trackCel(
    createPs1CelMaterial({
      color: 0x88929b,
      shadowColor: 0x353b42,
      edgeWear: 0.38,
      edgeWearColor: 0xd0d8e0,
    }),
  );
  const darkPolymerMat = trackCel(
    createPs1CelMaterial({
      color: 0x282b30,
      shadowColor: 0x101114,
      edgeWear: 0.28,
      edgeWearColor: 0x646b73,
    }),
  );
  const bronzeMat = trackCel(
    createPs1CelMaterial({
      color: 0xa68346,
      shadowColor: 0x4f3b1e,
      edgeWear: 0.36,
      edgeWearColor: 0xe0c078,
    }),
  );

  // Hero 1:1 FEMALE Gothic Y2K/PS1 Presenter
  const presenter = createPresenterV2();
  scene.add(presenter.group);

  // =========================================================================
  // STAGE 1: RE4 Sickly Fog Forest, Displaced Splat Terrain & Poisson Clutter
  // =========================================================================
  const forestRoot = new THREE.Group();
  scene.add(forestRoot);

  const forestTerrainCfg: TerrainConfig = {
    size: 32,
    segments: 34,
    mood: 'sepia',
    circleCenterX: 0,
    circleCenterZ: -2.1,
    circleRadius: 4.6,
    ridgeAmp: 0.26,
    fogColor: 0x5c5d49,
    fogDensity: 0.082,
    warmLightPos: [1.05, 0.38, -2.35],
    warmLightColor: 0xff9b38,
    warmLightIntensity: 1.4,
  };
  const forestTerrain = createDisplacedSplatTerrain(forestTerrainCfg);
  forestRoot.add(forestTerrain.mesh);

  const forestClutter = buildEnvironmentClutter({
    mood: 'sepia',
    terrainConfig: forestTerrainCfg,
    barkMat,
    stoneMat,
    seed: 107,
    exclusionZones: [
      { kind: 'circle', x: 0.0, z: 0.25, radius: 1.95 }, // Presenter intro clearing (no fallen logs at ankles!)
      { kind: 'circle', x: 0.0, z: -2.1, radius: 1.85 }, // Central cask/campfire/duel
      { kind: 'rect', minX: -1.3, maxX: 1.3, minZ: -0.45, maxZ: 3.8 }, // Camera corridor
    ],
  });
  forestRoot.add(forestClutter.group);

  // Foreground framing gnarled branch silhouettes (cinematic depth framing!)
  const fgBranchL = createForkedDeadTree(barkMat, 7.1, 3.6);
  fgBranchL.position.set(-2.35, sampleTerrainHeight(-2.35, 1.35, forestTerrainCfg), 1.35);
  fgBranchL.rotation.y = 0.7;
  forestRoot.add(fgBranchL);

  // Ring of recursive forked dead trees outside the ritual clearing
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + 0.18;
    const r = 6.2 + (i % 3) * 1.45;
    const tx = Math.cos(a) * r;
    const tz = Math.sin(a) * r - 1.7;
    const tree = createForkedDeadTree(barkMat, i * 1.9 + 0.4, 4.2 + (i % 3) * 1.15);
    tree.position.set(tx, sampleTerrainHeight(tx, tz, forestTerrainCfg), tz);
    forestRoot.add(tree);
  }

  // Volumetric god-ray cones slicing diagonally through RE4 sepia fog
  const shaftA = createVolumetricShaft({ topRadius: 0.35, bottomRadius: 1.95, height: 6.2, color: 0xe6dfb8, opacity: 0.11 });
  shaftA.mesh.position.set(-1.35, 2.75, -2.15);
  shaftA.mesh.rotation.set(0.18, 0.1, -0.34);
  forestRoot.add(shaftA.mesh);

  const shaftB = createVolumetricShaft({ topRadius: 0.28, bottomRadius: 1.55, height: 5.8, color: 0xd9d4ad, opacity: 0.085 });
  shaftB.mesh.position.set(1.8, 2.65, -3.4);
  shaftB.mesh.rotation.set(0.12, 0, -0.28);
  forestRoot.add(shaftB.mesh);

  // Central wooden soil cask mount (Sculta GLB loaded async)
  const caskMount = new THREE.Group();
  caskMount.position.set(0, 0, -2.1);
  forestRoot.add(caskMount);

  // Real Sculta campfire logs + hearth stones + animated layered pixel flames/sparks/smoke!
  const campfireGroup = new THREE.Group();
  campfireGroup.position.set(1.05, 0, -2.35);
  forestRoot.add(campfireGroup);
  const campfireLogsMount = new THREE.Group();
  campfireGroup.add(campfireLogsMount);
  const campfireFx = createCampfireFx(505);
  campfireGroup.add(campfireFx.group);

  // Ring of Sculta sandstone menhirs
  const menhirRingGroup = new THREE.Group();
  menhirRingGroup.position.set(0, 0, -2.1);
  forestRoot.add(menhirRingGroup);

  const crows = createCrowFlock(2);
  forestRoot.add(crows.group);
  const forestMotes = createDriftingMotes(84, 0xd8d2b8);
  forestRoot.add(forestMotes.points);
  const forestGrit = createDriftingGritParticles(96, 0xbdb193, 3041);
  forestRoot.add(forestGrit.points);

  // Swaying Verlet ritual cords hanging between background menhirs
  const cordMat = trackCel(createPs1CelMaterial({ color: 0x3b2c1d, shadowColor: 0x1a120b, edgeWear: 0.1 }));
  const ritualCordA = createVerletRopeMesh(
    { nodes: 10, segmentLength: 0.36, gravity: -8.5, damping: 0.92, groundY: 0.25 },
    0.018,
    cordMat,
    () => [-3.1, 2.05, -5.2],
    () => [0.2, 2.15, -6.5],
    (t, i) => [Math.sin(t * 2.1 + i * 0.5) * 2.8, 0, Math.cos(t * 1.6 + i * 0.4) * 2.2],
    'ritual_cord_a',
  );
  const ritualCordB = createVerletRopeMesh(
    { nodes: 10, segmentLength: 0.35, gravity: -8.5, damping: 0.92, groundY: 0.25 },
    0.018,
    cordMat,
    () => [0.2, 2.15, -6.5],
    () => [3.2, 1.95, -5.1],
    (t, i) => [Math.cos(t * 1.9 + i * 0.45) * 2.6, 0, Math.sin(t * 1.5 + i * 0.5) * 2.1],
    'ritual_cord_b',
  );
  forestRoot.add(ritualCordA.line, ritualCordB.line);

  const yearSpriteOld = createMonumentalYearSprite('2500 a.C.', '#d7d1ba', 0.34);
  yearSpriteOld.sprite.position.set(0, 3.3, -9.0);
  forestRoot.add(yearSpriteOld.sprite);
  const yearSpriteNow = createMonumentalYearSprite('HOJE', '#f4c542', 0.38);
  yearSpriteNow.sprite.position.set(0, 3.5, -8.5);
  yearSpriteNow.sprite.visible = false;
  forestRoot.add(yearSpriteNow.sprite);

  // Stage 1 NPCs (all upgraded sculpted PS1/PS2 masculine rigs!)
  const prisoner = createPs1Npc('prisoner');
  prisoner.group.position.set(-0.35, 0, -2.1);
  forestRoot.add(prisoner.group);

  const gaul = createPs1Npc('gaul-spearman');
  const knight = createPs1Npc('medieval-knight');
  const agent = createPs1Npc('modern-agent');
  const duelists: Ps1NpcRig[] = [gaul, knight, agent];
  for (const d of duelists) {
    d.group.position.set(0.62, 0, -1.9);
    d.group.rotation.y = -0.95;
    d.group.visible = false;
    forestRoot.add(d.group);
  }

  // Engineer insert-cut rig holding remote control switch for Beat 7!
  const insertEngineer = createPs1Npc('engineer');
  insertEngineer.group.position.set(-1.32, 0, -0.22);
  insertEngineer.group.rotation.y = 0.28;
  insertEngineer.group.visible = false;
  const remoteCtrl = buildRemoteControl(track);
  remoteCtrl.group.scale.setScalar(0.95);
  remoteCtrl.group.position.set(0.0, -0.26, 0.10);
  remoteCtrl.group.rotation.x = Math.PI * 0.5;
  insertEngineer.attachWeapon(remoteCtrl.group);
  forestRoot.add(insertEngineer.group);

  // Sculta tracked bomb-disposal drone robot mount for Beat 7 CCTV
  const cctvRobot = new THREE.Group();
  cctvRobot.position.set(0.35, 0.0, -1.25);
  cctvRobot.visible = false;
  const cctvRedEye = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.08, 0.06, 0.06)),
    track(new THREE.MeshBasicMaterial({ color: 0xff2d20 })),
  );
  cctvRedEye.position.set(0, 0.80, -0.25);
  cctvRobot.add(cctvRedEye);
  forestRoot.add(cctvRobot);

  const smashBurst = createPixelBurst(0xffffff, 26, 777, 1.35);
  smashBurst.group.position.set(0.35, 0.72, -1.15);
  forestRoot.add(smashBurst.group);

  // Carved bone dice prop on mossy forest floor for Beat 10 Prop-POV!
  const diceHolder = new THREE.Group();
  diceHolder.position.set(0.0, 0.22, -0.18);
  diceHolder.visible = false;
  forestRoot.add(diceHolder);

  // =========================================================================
  // STAGE 2: Dark Starry Diorama Stage
  // =========================================================================
  const dioramaRoot = new THREE.Group();
  dioramaRoot.visible = false;
  scene.add(dioramaRoot);

  const stars = createStarfield(180);
  dioramaRoot.add(stars);

  const dioFloor = new THREE.Mesh(
    track(new THREE.CylinderGeometry(3.4, 3.6, 0.16, 18)),
    track(createPs1Material({ color: 0x151a2e })),
  );
  dioFloor.position.set(0, -0.08, 0);
  dioramaRoot.add(dioFloor);

  // Miniature 500m Stone-Circle Diorama + glowing barrier grid
  const miniCircle = new THREE.Group();
  miniCircle.position.set(0.45, 0.92, -0.35);
  dioramaRoot.add(miniCircle);

  const miniBase = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.88, 0.94, 0.12, 16)),
    track(createPs1Material({ color: 0x2b312a })),
  );
  miniCircle.add(miniBase);

  const barrier = createBarrierGridCylinder(0.76, 0.72, 0xf4c542);
  barrier.group.position.y = 0.06;
  miniCircle.add(barrier.group);

  const miniMenhirGeo = track(new THREE.BoxGeometry(0.1, 0.24, 0.07));
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const m = new THREE.Mesh(miniMenhirGeo, stoneMat);
    m.position.set(Math.cos(a) * 0.76, 0.18, Math.sin(a) * 0.76);
    m.rotation.y = -a;
    miniCircle.add(m);
  }
  const miniPrisoner = createPs1Npc('prisoner');
  miniPrisoner.group.scale.setScalar(0.24);
  miniCircle.add(miniPrisoner.group);

  const barrierBurst = createPixelBurst(0xf4c542, 20, 303, 0.58);
  miniCircle.add(barrierBurst.group);

  // Sculta wooden oak rifle cutaway assembly (vertical butterfly reveal with obsidian thorns!)
  const rifleCutaway = new THREE.Group();
  rifleCutaway.position.set(0.0, 1.32, 0.0);
  rifleCutaway.visible = false;
  dioramaRoot.add(rifleCutaway);

  const rifleLeftGroup = new THREE.Group();
  const rifleRightGroup = new THREE.Group();
  // Flush solid heartwood grain strip backing each split cut face
  const woodCoreGeo = track(new THREE.PlaneGeometry(0.11, 0.82));
  const corePlateL = new THREE.Mesh(woodCoreGeo, heartwoodMat);
  corePlateL.position.set(0.004, 0.06, 0.02);
  corePlateL.rotation.y = Math.PI * 0.5;
  rifleLeftGroup.add(corePlateL);
  const corePlateR = new THREE.Mesh(woodCoreGeo, heartwoodMat);
  corePlateR.position.set(-0.004, 0.06, 0.02);
  corePlateR.rotation.y = -Math.PI * 0.5;
  rifleRightGroup.add(corePlateR);

  const obsidianCore = buildObsidianThorns(obsidianMat, track);
  rifleCutaway.add(rifleLeftGroup, rifleRightGroup, obsidianCore);

  // Subtle rim glow shaft behind rifle cutaway
  const dioShaft = createVolumetricShaft({ topRadius: 0.4, bottomRadius: 1.5, height: 3.8, color: 0x6f8cc8, opacity: 0.08 });
  dioShaft.mesh.position.set(0.0, 1.4, -0.8);
  dioramaRoot.add(dioShaft.mesh);

  // =========================================================================
  // STAGE 3: Stormy Night Trailer, Rain, Ripples, Puddles & 12-Legged Construct
  // =========================================================================
  const stormRoot = new THREE.Group();
  stormRoot.visible = false;
  scene.add(stormRoot);

  const stormTerrainCfg: TerrainConfig = {
    size: 32,
    segments: 34,
    mood: 'storm',
    circleCenterX: 0,
    circleCenterZ: -2.0,
    circleRadius: 4.5,
    ridgeAmp: 0.22,
    fogColor: 0x161f2b,
    fogDensity: 0.07,
    warmLightPos: [-0.45, 1.25, -1.9],
    warmLightColor: 0xffb347,
    warmLightIntensity: 1.65,
  };
  const stormTerrain = createDisplacedSplatTerrain(stormTerrainCfg);
  stormRoot.add(stormTerrain.mesh);

  const stormClutter = buildEnvironmentClutter({
    mood: 'storm',
    terrainConfig: stormTerrainCfg,
    barkMat,
    stoneMat,
    seed: 907,
    exclusionZones: [
      { kind: 'circle', x: -1.55, z: -2.5, radius: 1.9 }, // Trailer pad
      { kind: 'circle', x: 0.0, z: -1.4, radius: 1.35 }, // Water mirror / sinking clearing
      { kind: 'rect', minX: -0.9, maxX: 0.9, minZ: 0.1, maxZ: 3.2 },
    ],
  });
  stormRoot.add(stormClutter.group);

  const puddleRipples = createPuddleRipples(stormClutter.puddlePositions, 811);
  stormRoot.add(puddleRipples.group);

  // Weathered research trailer + flickering warm amber window + volumetric light spill!
  const trailer = new THREE.Group();
  trailer.position.set(-1.55, 0, -2.5);
  const tBody = new THREE.Mesh(track(new THREE.BoxGeometry(2.1, 1.65, 3.2)), rustMat);
  tBody.position.y = 1.05;
  tBody.castShadow = true;
  const to = attachInkOutline(tBody, 0.014, [135, 240], 0x090b0f);
  track(to.material);
  trailer.add(tBody);

  const tWindow = new THREE.Mesh(
    track(new THREE.PlaneGeometry(0.68, 0.44)),
    track(new THREE.MeshBasicMaterial({ color: 0xffb84d })),
  );
  tWindow.position.set(1.06, 1.25, 0.55);
  tWindow.rotation.y = Math.PI * 0.5;
  trailer.add(tWindow);

  const windowSpill = createVolumetricShaft({ topRadius: 0.28, bottomRadius: 1.35, height: 3.4, color: 0xffa633, opacity: 0.16 });
  windowSpill.mesh.position.set(2.4, 0.72, 0.55);
  windowSpill.mesh.rotation.z = -1.18;
  trailer.add(windowSpill.mesh);
  stormRoot.add(trailer);

  // Crooked wooden stakes & dead trees in rain
  const stakeGeo = track(new THREE.CylinderGeometry(0.03, 0.055, 1.1, 4));
  for (let i = 0; i < 6; i++) {
    const sx = -0.2 + i * 0.72;
    const sz = -0.7 - (i % 2) * 1.1;
    const st = new THREE.Mesh(stakeGeo, barkMat);
    st.position.set(sx, sampleTerrainHeight(sx, sz, stormTerrainCfg) + 0.46, sz);
    st.rotation.z = (i % 2 === 0 ? 1 : -1) * 0.14;
    stormRoot.add(st);
  }
  for (let i = 0; i < 6; i++) {
    const a = -0.6 + i * 0.72;
    const r = 6.2 + (i % 2) * 1.6;
    const tx = Math.cos(a) * r;
    const tz = -2.6 + Math.sin(a) * -r * 0.7;
    const dt = createForkedDeadTree(barkMat, 12.1 + i * 1.7, 4.4 + (i % 2));
    dt.position.set(tx, sampleTerrainHeight(tx, tz, stormTerrainCfg), tz);
    stormRoot.add(dt);
  }

  const rain = createPixelRainSheet(170, 9.5, 7.5, 9.5);
  stormRoot.add(rain.group);
  const diagRain = createDiagonalRainStreaks(210, 10.5, 7.5, 0xa8c8ea);
  stormRoot.add(diagRain.group);
  const stormGrit = createDriftingGritParticles(90, 0x8ea0b2, 5113);
  stormRoot.add(stormGrit.points);

  // 3D branching lightning bolts in storm sky (blazing emissive bloom!)
  const boltA = createBranchingLightning([-1.9, 6.2, -7.2], 701);
  const boltB = createBranchingLightning([2.2, 6.6, -7.8], 809);
  stormRoot.add(boltA.group, boltB.group);

  // Swaying Verlet overhead trailer power cables whipping in storm wind
  const cableMat = track(new THREE.MeshBasicMaterial({ color: 0x16191e }));
  const trailerCableA = createVerletRopeMesh(
    { nodes: 12, segmentLength: 0.34, gravity: -9.2, damping: 0.91, groundY: 0.4 },
    0.02,
    cableMat,
    () => [-0.65, 1.86, -1.65],
    () => [2.65, 2.35, -3.45],
    (t, i) => [Math.sin(t * 4.2 + i * 0.5) * 6.5, Math.cos(t * 3.1) * 1.2, Math.cos(t * 3.6 + i * 0.4) * 5.2],
    'trailer_power_cable_a',
  );
  const trailerCableB = createVerletRopeMesh(
    { nodes: 10, segmentLength: 0.32, gravity: -9.2, damping: 0.91, groundY: 0.4 },
    0.016,
    cableMat,
    () => [-0.65, 1.82, -2.85],
    () => [2.15, 2.15, -4.65],
    (t, i) => [Math.cos(t * 3.8 + i * 0.6) * 5.8, 0, Math.sin(t * 4.1 + i * 0.5) * 4.8],
    'trailer_power_cable_b',
  );
  stormRoot.add(trailerCableA.line, trailerCableB.line);

  // 12-legged stone-and-branch spider robot construct
  const constructGroup = new THREE.Group();
  constructGroup.position.set(0.65, 0.92, -2.35);
  stormRoot.add(constructGroup);
  const spiderBodyGroup = new THREE.Group();
  constructGroup.add(spiderBodyGroup);
  const spiderLegs = buildTwelveStoneLegs(spiderStoneMat, track);
  for (const leg of spiderLegs) constructGroup.add(leg.hip);

  // Deterministic semi-ragdoll collapse specs for Beat 9!
  const spiderRagdollSpec: RagdollPartSpec = {
    id: 'spider_torso',
    initialPos: [0.65, 0.92, -2.2],
    initialRot: [0, -0.52, 0],
    impulse: [0.45, 0.85, 0.35],
    spin: [1.6, 0.8, -1.9],
    restRot: [0.35, -0.68, -0.48],
    restRadius: 0.32,
    seed: 19,
  };
  const legRagdollSpecs: RagdollPartSpec[] = spiderLegs.map((leg, idx) => ({
    id: `leg_${idx}`,
    initialPos: [leg.side * 0.56, 0.05, -0.45 + Math.floor(idx / 2) * 0.18],
    initialRot: [0, 0, 0],
    impulse: [leg.side * (0.4 + (idx % 3) * 0.18), 0.3, (idx % 2 === 0 ? 1 : -1) * 0.25],
    spin: [leg.side * 1.4, 0.5, leg.side * 2.2],
    restRot: [0.22 * (idx % 2 === 0 ? 1 : -1), 0, leg.side * 1.15],
    restRadius: -0.22,
    seed: 41 + idx * 7,
  }));

  // Floating flow-map water mirror + REAL Planar Reflection surface + buoyant lotus flowers!
  const floatingWater = createFloatingWaterMirror(1.58);
  floatingWater.group.position.set(0.0, 0.92, -0.78);
  floatingWater.group.visible = false;
  stormRoot.add(floatingWater.group);

  const waterReflector = createPlanarReflectionSurface({
    planeY: 0.935,
    width: 1.54,
    height: 1.54,
    rtWidth: 180,
    rtHeight: 320,
    tintColor: 0x1e4a6e,
    waveStrength: 0.014,
    reflectivity: 0.72,
    opacity: 0.92,
    fogColor: 0x161f2b,
    fogDensity: 0.055,
    ignore: [floatingWater.group],
  });
  waterReflector.mesh.position.set(0.0, 0.935, -0.78);
  waterReflector.mesh.visible = false;
  stormRoot.add(waterReflector.mesh);

  // Planar-reflective storm mud puddle right in front of the trailer & spider!
  const puddleReflector = createPlanarReflectionSurface({
    planeY: 0.02,
    width: 4.8,
    height: 4.2,
    rtWidth: 180,
    rtHeight: 320,
    tintColor: 0x1a2838,
    waveStrength: 0.018,
    reflectivity: 0.52,
    opacity: 0.62,
    fogColor: 0x161f2b,
    fogDensity: 0.07,
  });
  puddleReflector.mesh.position.set(0.45, 0.018, -1.35);
  puddleReflector.mesh.visible = true;
  stormRoot.add(puddleReflector.mesh);

  // Buoyant lotus flowers floating authentically on top of the planar-reflective water mirror
  const buoyantLotuses: Array<{ group: THREE.Group; ox: number; oz: number }> = [];
  const lotusOffsets: Array<[number, number]> = [
    [-0.36, -0.24],
    [0.28, -0.32],
    [0.08, 0.28],
    [-0.24, 0.34],
  ];
  for (const [ox, oz] of lotusOffsets) {
    const holder = new THREE.Group();
    holder.position.set(ox, 0.96, -0.78 + oz);
    holder.visible = false;
    stormRoot.add(holder);
    buoyantLotuses.push({ group: holder, ox, oz });
  }

  const engineer = createPs1Npc('engineer');
  engineer.group.position.set(-0.65, 0, -0.65);
  engineer.group.rotation.y = 1.05;
  stormRoot.add(engineer.group);

  const commander = createPs1Npc('commander');
  commander.group.position.set(-1.35, 0, -0.2);
  commander.group.rotation.y = 1.35;
  stormRoot.add(commander.group);

  const stormPrisoner = createPs1Npc('prisoner');
  stormPrisoner.group.position.set(0, 0, -1.65);
  stormPrisoner.group.visible = false;
  stormRoot.add(stormPrisoner.group);

  const ghostEchoes: Ps1NpcRig[] = [];
  for (let i = 0; i < 3; i++) {
    const ghost = createPs1Npc('prisoner', true);
    ghost.setOpacity(0.45 - i * 0.12);
    ghost.group.visible = false;
    stormRoot.add(ghost.group);
    ghostEchoes.push(ghost);
  }

  const sinkBurst = createPixelBurst(0xcde6ff, 22, 512, 1.3);
  sinkBurst.group.position.set(0, 0.55, -1.65);
  stormRoot.add(sinkBurst.group);

  // Load ALL 13 Sculta .glb hero/weapon assets asynchronously
  const loader = new GLTFLoader();
  const ready = Promise.all([
    loader.loadAsync('/models/menhir-stone.glb'),
    loader.loadAsync('/models/wooden-rifle-left.glb'),
    loader.loadAsync('/models/wooden-rifle-right.glb'),
    loader.loadAsync('/models/modern-rifle.glb'),
    loader.loadAsync('/models/medieval-sword.glb'),
    loader.loadAsync('/models/gaul-spear.glb'),
    loader.loadAsync('/models/campfire-logs.glb'),
    loader.loadAsync('/models/soil-cask.glb'),
    loader.loadAsync('/models/stone-spider-robot.glb'),
    loader.loadAsync('/models/drone-robot.glb'),
    loader.loadAsync('/models/lotus-flower.glb'),
    loader.loadAsync('/models/stylized-bee.glb'),
    loader.loadAsync('/models/bone-dice.glb'),
  ])
    .then(([
      menhirGltf, rifleLGltf, rifleRGltf, modernRifleGltf, swordGltf, spearGltf,
      campfireGltf, caskGltf, spiderGltf, droneGltf, lotusGltf, beeGltf, diceGltf,
    ]) => {
      const styleMeshes = (root: THREE.Object3D, resolveMat: (name: string) => THREE.Material, outline = 0.011): void => {
        const meshes: THREE.Mesh[] = [];
        root.traverse((o) => {
          if (o instanceof THREE.Mesh) meshes.push(o);
        });
        for (const o of meshes) {
          o.material = resolveMat(o.name.toLowerCase());
          o.castShadow = true;
          o.receiveShadow = true;
          track(o.geometry);
          if (outline > 0) {
            const ink = attachInkOutline(o, outline, [135, 240], 0x09070b);
            track(ink.material);
          }
        }
      };

      // Menhir stone ring
      styleMeshes(menhirGltf.scene, () => stoneMat, 0.014);
      for (let i = 0; i < 8; i++) {
        const a = Math.PI * 0.72 + (i / 7) * Math.PI * 1.56;
        const r = 4.6;
        const clone = menhirGltf.scene.clone(true);
        const mx = Math.cos(a) * r;
        const mz = Math.sin(a) * r;
        clone.position.set(mx, sampleTerrainHeight(mx, mz - 2.1, forestTerrainCfg) - 0.08, mz);
        clone.rotation.y = -a + Math.PI * 0.5;
        clone.scale.set(0.85 + (i % 3) * 0.12, 0.8 + (i % 2) * 0.22, 0.85);
        menhirRingGroup.add(clone);
      }

      // Soil cask & campfire logs
      styleMeshes(caskGltf.scene, (n) => (n.includes('iron') || n.includes('hoop') ? rustMat : n.includes('soil') ? barkMat : plankMat), 0.012);
      caskMount.add(caskGltf.scene);

      styleMeshes(campfireGltf.scene, (n) => (n.includes('stone') ? stoneMat : n.includes('ash') ? darkPolymerMat : barkMat), 0.01);
      campfireLogsMount.add(campfireGltf.scene);

      // Vertical butterfly cutaway oak rifle halves!
      styleMeshes(rifleLGltf.scene, () => rifleWoodMat, 0.011);
      styleMeshes(rifleRGltf.scene, () => rifleWoodMat, 0.011);
      rifleLGltf.scene.rotation.x = Math.PI * 0.5;
      rifleRGltf.scene.rotation.x = Math.PI * 0.5;
      rifleLeftGroup.add(rifleLGltf.scene);
      rifleRightGroup.add(rifleRGltf.scene);

      // Real Sculta weapons oriented along -Y of forearm so aiming thrusts them straight forward (+Z)!
      styleMeshes(spearGltf.scene, (n) => (n.includes('head') ? bronzeMat : plankMat), 0.009);
      spearGltf.scene.rotation.set(-Math.PI * 0.5, 0, 0);
      gaul.attachWeapon(spearGltf.scene);

      styleMeshes(swordGltf.scene, (n) => (n.includes('hilt') ? plankMat : n.includes('guard') ? rustMat : metalWeaponMat), 0.009);
      swordGltf.scene.rotation.set(-Math.PI * 0.42, 0, 0);
      knight.attachWeapon(swordGltf.scene);

      styleMeshes(modernRifleGltf.scene, (n) => (n.includes('steel') ? metalWeaponMat : darkPolymerMat), 0.009);
      modernRifleGltf.scene.rotation.order = 'YXZ';
      modernRifleGltf.scene.rotation.set(-Math.PI * 0.5, Math.PI, 0);
      agent.attachWeapon(modernRifleGltf.scene);

      const cmdRifle = modernRifleGltf.scene.clone(true);
      commander.attachWeapon(cmdRifle);

      // Bomb-disposal drone robot (Beat 7)
      styleMeshes(droneGltf.scene, (n) => (n.includes('track') || n.includes('optic') ? darkPolymerMat : rustMat), 0.012);
      droneGltf.scene.rotation.y = Math.PI;
      cctvRobot.add(droneGltf.scene);

      // Stone spider construct (Beat 8)
      styleMeshes(spiderGltf.scene, (n) => (n.includes('wood') ? barkMat : spiderStoneMat), 0.013);
      spiderGltf.scene.scale.setScalar(1.18);
      spiderBodyGroup.add(spiderGltf.scene);

      // Lotus flowers & stylized bees for floating water mirror (plus buoyant lotus clones!)
      const lotusMat = trackCel(
        createPs1CelMaterial({
          color: 0xe87b9a,
          shadowColor: 0x8a3b58,
          sssColor: 0xffc2d4,
          sssStrength: 0.42,
          edgeWear: 0.24,
        }),
      );
      const stamenMat = trackCel(
        createPs1CelMaterial({ color: 0xf4c542, shadowColor: 0x996e14, emissive: 0x553b08, emissiveIntensity: 0.45 }),
      );
      styleMeshes(lotusGltf.scene, (n) => (n.includes('center') ? stamenMat : lotusMat), 0.008);
      for (const bl of buoyantLotuses) {
        const clone = lotusGltf.scene.clone(true);
        clone.scale.setScalar(1.15);
        bl.group.add(clone);
      }

      const beeBlackMat = trackCel(createPs1CelMaterial({ color: 0x16141a, shadowColor: 0x070609 }));
      const beeGoldMat = trackCel(createPs1CelMaterial({ color: 0xf4c542, shadowColor: 0x9e7410 }));
      styleMeshes(beeGltf.scene, (n) => (n.includes('yellow') ? beeGoldMat : beeBlackMat), 0.007);
      floatingWater.setTemplates({ flower: lotusGltf.scene, bee: beeGltf.scene });

      // Carved ancient bone dice
      styleMeshes(diceGltf.scene, () => boneMat, 0.01);
      diceGltf.scene.scale.setScalar(1.0);
      diceHolder.add(diceGltf.scene);
    })
    .catch((err) => {
      console.warn('[ep01] GLB load warning:', err);
    });

  const stages: StageDescriptor[] = [
    { id: 'forest-fog', root: forestRoot, backgroundHex: 0x5c5d49, fogColorHex: 0x5c5d49, fogDensity: 0.082 },
    { id: 'diorama', root: dioramaRoot, backgroundHex: 0x090d1b, fogColorHex: 0x090d1b, fogDensity: 0.028 },
    { id: 'storm-night', root: stormRoot, backgroundHex: 0x161f2b, fogColorHex: 0x161f2b, fogDensity: 0.07 },
  ];

  const lookTarget = new THREE.Vector3(0, 1.4, 3);
  const labelWorld = new THREE.Vector3();
  const allActorsWithEnv = [presenter, prisoner, ...duelists, insertEngineer, miniPrisoner, engineer, commander, stormPrisoner];

  const getPostEffects = (
    state: TimelineFrameState,
  ): { grade: ColorGradePreset; glitch: number; bloomIntensity: number } => {
    const grade: ColorGradePreset =
      state.stage === 'diorama'
        ? 'starry-diorama'
        : state.stage === 'storm-night'
          ? 're4-storm'
          : 're4-sepia';
    const glitch =
      state.overlay === 'cctv' && state.beatProgress > 0.74
        ? Math.min(1, (state.beatProgress - 0.74) * 3.8)
        : 0;
    const bloomIntensity =
      state.stage === 'storm-night' ? 0.44 : state.stage === 'diorama' ? 0.34 : 0.28;
    return { grade, glitch, bloomIntensity };
  };

  const preRender = (renderer: THREE.WebGLRenderer, timeSec: number): void => {
    if (stormRoot.visible) {
      if (waterReflector.mesh.visible) {
        waterReflector.updateReflection(renderer, scene, camera, timeSec);
      }
      if (puddleReflector.mesh.visible) {
        puddleReflector.updateReflection(renderer, scene, camera, timeSec);
      }
    }
  };

  const update = (state: TimelineFrameState): ProjectedCallout[] => {
    const t = state.timeSec;
    const bp = state.beatProgress;
    const beatId = state.beat.id;
    const activeStage = state.stage === 'studio' ? 'forest-fog' : state.stage;

    activateStage(scene, fog, stages, activeStage);

    // Sync cel-shader atmosphere, warm bounce & terrain time
    const fireFlick = 1.1 + Math.sin(t * 11.5) * 0.25 + Math.cos(t * 17.3) * 0.14;
    const envPayload =
      activeStage === 'diorama'
        ? {
            fogColor: 0x090d1b,
            fogDensity: 0.028,
            warmLightPos: [0.3, 1.8, 1.9] as [number, number, number],
            warmLightColor: 0xffe4cc,
            warmLightIntensity: beatId === 'b06_rifle' ? 0.55 : 0.35,
            bounceSkyColor: 0x8ea6d8,
            bounceGroundColor: 0x16192c,
          }
        : activeStage === 'storm-night'
          ? {
              fogColor: 0x161f2b,
              fogDensity: 0.07,
              warmLightPos: [-0.45, 1.25, -1.9] as [number, number, number],
              warmLightColor: 0xffb347,
              warmLightIntensity: 0.95 + Math.sin(t * 13) * 0.18,
              bounceSkyColor: 0x6f8eb5,
              bounceGroundColor: 0x171d24,
            }
          : {
              fogColor: 0x5c5d49,
              fogDensity: 0.082,
              warmLightPos: [1.05, 0.52, -2.35] as [number, number, number],
              warmLightColor: 0xff9b38,
              warmLightIntensity: 0.85 * fireFlick,
              bounceSkyColor: 0xaab094,
              bounceGroundColor: 0x26231c,
            };

    updateCelEnvironment(stageCelMats, envPayload);
    for (const actor of allActorsWithEnv) actor.setEnvironment(envPayload);

    forestTerrain.material.uniforms.uTimeSec!.value = t;
    forestTerrain.material.uniforms.uWarmLightIntensity!.value = fireFlick * 1.15;
    stormTerrain.material.uniforms.uTimeSec!.value = t;

    // Resets
    caskMount.visible = true;
    presenter.group.visible = false;
    duelists.forEach((d) => (d.group.visible = false));
    insertEngineer.group.visible = false;
    cctvRobot.visible = false;
    diceHolder.visible = false;
    yearSpriteNow.sprite.visible = false;
    yearSpriteOld.sprite.visible = beatId === 'b02_ring' || beatId === 'b04_truce';
    smashBurst.update(0);
    barrierBurst.update(0);
    sinkBurst.update(0);
    lightningLight.intensity = 0;
    lampLight.intensity = 0;
    dioramaFill.intensity = 0;
    fireLight.intensity = activeStage === 'forest-fog' ? 1.5 * fireFlick : 0;
    keyLight.intensity = 1.48;
    keyLight.color.setHex(0xfff1d4);

    // Animate campfire, shafts, crows, motes, grit & Verlet ritual cords continuously
    campfireFx.update(t);
    shaftA.update(t);
    shaftB.update(t);
    dioShaft.update(t);
    windowSpill.update(t);
    crows.update(t);
    forestMotes.update(t);
    forestGrit.update(t, 1.3);
    if (activeStage === 'forest-fog') {
      ritualCordA.update(t);
      ritualCordB.update(t);
    }
    boltA.update(t, 0);
    boltB.update(t, 0);
    waterReflector.mesh.visible = false;
    puddleReflector.mesh.visible = false;
    for (const bl of buoyantLotuses) bl.group.visible = false;

    // Female presenter base expression + lip sync + pose
    presenter.setExpression(EXPRESSION_MAP[beatId] ?? 'calm');
    presenter.setPose(state.activePose, state.poseBlend, state.previousPose, t);
    presenter.setMouthOpen(state.mouthOpen);

    // Evaluate multi-subshot dynamic camera!
    const subshots = BEAT_SUBSHOTS[beatId] ?? [INTRO_LOOP_SHOT];
    const camState = evaluateCameraShot(subshots, bp, t, state.isGoldCaption);
    applyDirectedCamera(camera, camState);

    // -----------------------------------------------------------------
    // BEAT-BY-BEAT CINEMATIC ACTING & BLOCKING
    // -----------------------------------------------------------------
    if (beatId === 'b01_hook') {
      presenter.group.visible = true;
      presenter.group.position.set(0.0, 0, 0.25);
      presenter.group.rotation.y = 0;
      presenter.setAct(bp < 0.7 ? 'weightShift' : 'leanIntoLens', t, Math.max(0, (bp - 0.7) / 0.3));
      prisoner.group.visible = true;
      prisoner.group.position.set(-0.78, 0, -2.55);
      prisoner.setAction('sitByFire', t);
      lookTarget.set(camera.position.x, camera.position.y, camera.position.z);
      presenter.lookAt(lookTarget);
    } else if (beatId === 'b02_ring') {
      prisoner.group.visible = true;
      const inPov = camState.subshotId === 'b02_campfire_pov';
      prisoner.group.position.set(-0.72, 0, -1.78);
      prisoner.group.rotation.y = inPov ? 1.15 : t * 0.4;
      prisoner.setAction(inPov ? 'sitByFire' : 'paceFire', t);
    } else if (beatId === 'b03_barrier') {
      presenter.group.visible = true;
      const walkP = Math.min(1, bp / 0.38);
      const px = -0.78 + walkP * 0.22;
      presenter.group.position.set(px, 0, 0.25 - walkP * 0.04);
      presenter.setWalkVelocity(bp < 0.38 ? 1.1 : 0, 0);
      presenter.group.rotation.y = 0.28;
      presenter.setAct(bp < 0.38 ? 'walkTo' : bp > 0.8 ? 'weightShift' : 'pointAtProp', t, bp);
      miniCircle.visible = true;
      miniCircle.position.set(0.45, 0.92, -0.35);
      miniCircle.scale.setScalar(0.68);
      rifleCutaway.visible = false;
      dioramaFill.intensity = 1.65;
      keyLight.color.setHex(0xdce6ff);

      const walkAngle = t * 1.15;
      const bounceDist = bp > 0.62 ? 0.68 : 0.35 + (bp / 0.62) * 0.33;
      miniPrisoner.group.position.set(
        Math.cos(walkAngle) * bounceDist,
        0.06,
        Math.sin(walkAngle) * bounceDist,
      );
      miniPrisoner.group.rotation.y = -walkAngle;
      miniPrisoner.setAction(bp > 0.62 && bp < 0.78 ? 'recoilBack' : 'walk', t, Math.max(0, (bp - 0.62) / 0.16));
      const zapPulse = bp > 0.62 && bp < 0.86 ? 1.0 - (bp - 0.62) / 0.24 : 0;
      barrier.update(t, zapPulse);
      if (bp > 0.64) {
        barrierBurst.group.position.copy(miniPrisoner.group.position);
        barrierBurst.update((bp - 0.64) / 0.28);
      }
      lookTarget.set(camera.position.x, camera.position.y, camera.position.z);
      presenter.lookAt(lookTarget);
    } else if (beatId === 'b04_truce') {
      if (camState.subshotId === 'b04_whisper_lean') {
        presenter.group.visible = true;
        presenter.group.position.set(0.0, 0, 0.25);
        presenter.group.rotation.y = 0;
        presenter.setAct('leanIntoLens', t, camState.localProgress);
        lookTarget.set(camera.position.x, camera.position.y, camera.position.z);
        presenter.lookAt(lookTarget);
      }
      prisoner.group.visible = true;
      prisoner.group.position.set(-0.78, 0, -1.78);
      prisoner.setAction('paceFire', t);
    } else if (beatId === 'b05_eras') {
      caskMount.visible = false;
      prisoner.group.visible = true;
      prisoner.group.position.set(-0.66, 0, -1.55);
      prisoner.group.rotation.y = 1.05;
      prisoner.setAction(bp > 0.45 && bp < 0.66 ? 'recoilBack' : 'aim', t, Math.max(0, (bp - 0.45) / 0.21));
      yearSpriteNow.sprite.visible = false;
      yearSpriteOld.sprite.visible = false;

      const duelistIdx = bp < 0.35 ? 0 : bp < 0.69 ? 1 : 2;
      const activeDuelist = duelists[duelistIdx]!;
      activeDuelist.group.visible = true;
      const lungeP = camState.localProgress;
      activeDuelist.group.position.set(0.72 - Math.sin(lungeP * Math.PI) * 0.20, 0, -1.55);
      activeDuelist.group.rotation.y = -1.05;
      activeDuelist.setAction(duelistIdx === 2 ? 'aim' : 'lungeStrike', t, lungeP);
    } else if (beatId === 'b06_rifle') {
      presenter.group.visible = false;
      miniCircle.visible = false;
      rifleCutaway.visible = true;
      rifleCutaway.position.set(0.0, 1.32, 0.0);
      dioramaFill.intensity = 3.2;
      keyLight.intensity = 2.4;
      keyLight.color.setHex(0xffe9cc);

      const xf = computeCutawayTransform(state.cutaway.progress, 0.26, 0.66);
      const sb = evaluateSoftBodySquash(t, 0.025, 3.8);
      rifleCutaway.scale.set(sb.sx, sb.sy, sb.sz);
      rifleLeftGroup.position.x = xf.leftX;
      rifleRightGroup.position.x = xf.rightX;
      rifleLeftGroup.rotation.y = xf.leftRotY;
      rifleRightGroup.rotation.y = xf.rightRotY;
      obsidianCore.visible = state.cutaway.progress > 0.1;
      obsidianCore.scale.setScalar(0.65 + xf.eased * 0.55);
      obsidianCore.rotation.y = Math.sin(t * 0.8) * 0.18;
    } else if (beatId === 'b07_robot') {
      if (camState.subshotId === 'b07_switch_insert') {
        insertEngineer.group.visible = true;
        insertEngineer.setAction('flipSwitch', t, camState.localProgress);
        remoteCtrl.ledMat.color.setHex(Math.floor(t * 6) % 2 === 0 ? 0xff2b20 : 0x551010);
        remoteCtrl.switchMesh.rotation.x = camState.localProgress > 0.45 ? -0.45 : 0.35;
      } else {
        cctvRobot.visible = true;
        cctvRobot.position.x = 0.95 - Math.min(1, (bp - 0.24) * 1.3) * 0.62;
        cctvRedEye.visible = Math.floor(t * 5) % 2 === 0;
        prisoner.group.visible = true;
        prisoner.group.position.set(-0.42, 0, -1.65);
        prisoner.group.rotation.y = 0.45;
        prisoner.setAction(bp > 0.6 ? 'smash' : 'walk', t, Math.max(0, (bp - 0.6) / 0.35));
        if (bp > 0.72) {
          smashBurst.update((bp - 0.72) / 0.26);
        }
      }
    } else if (beatId === 'b08_storm') {
      rain.update(t);
      diagRain.update(t);
      stormGrit.update(t, 3.2);
      puddleRipples.update(t);
      trailerCableA.update(t);
      trailerCableB.update(t);
      lampLight.intensity = 2.8 + Math.sin(t * 14) * 0.45;
      keyLight.intensity = 0.92;
      keyLight.color.setHex(0xb4c8e4);

      const flashA = Math.max(0, 1 - Math.abs(bp - 0.16) * 24);
      const flashB = Math.max(0, 1 - Math.abs(bp - 0.56) * 22);
      const totalFlash = flashA + flashB;
      lightningLight.intensity = totalFlash * 5.2;
      boltA.update(t, flashA);
      boltB.update(t, flashB);

      const showWaterCut = camState.subshotId === 'b08_water_pov';
      constructGroup.visible = !showWaterCut;
      engineer.group.visible = !showWaterCut;
      commander.group.visible = !showWaterCut;
      floatingWater.group.visible = showWaterCut;
      waterReflector.mesh.visible = showWaterCut;
      puddleReflector.mesh.visible = !showWaterCut;
      stormPrisoner.group.visible = showWaterCut;

      if (!showWaterCut) {
        constructGroup.position.set(0.55, 0.92 + Math.sin(t * 4) * 0.04, -2.15 + bp * 0.45);
        constructGroup.rotation.set(0, -0.52, 0);
        for (let i = 0; i < spiderLegs.length; i++) {
          const leg = spiderLegs[i]!;
          const spec = legRagdollSpecs[i]!;
          leg.hip.position.set(...spec.initialPos);
          leg.hip.rotation.set(Math.sin(t * 5.0 + leg.phase) * 0.28, 0, 0);
          leg.knee.rotation.z = leg.side * (Math.abs(Math.sin(t * 5.0 + leg.phase)) * 0.35);
        }
        engineer.setAction('flipSwitch', t, bp);
        commander.setAction('aim', t);
      } else {
        floatingWater.update(t);
        for (const bl of buoyantLotuses) {
          bl.group.visible = true;
          applyBuoyancy(bl.group, bl.ox, -0.78 + bl.oz, 0.945, t, 0.025, 2.7);
        }
        stormPrisoner.group.position.set(0.0, 0, -1.52);
        stormPrisoner.setAction('handOverWater', t);
      }
    } else if (beatId === 'b09_echoes') {
      rain.update(t);
      diagRain.update(t);
      stormGrit.update(t, 2.6);
      puddleRipples.update(t);
      trailerCableA.update(t);
      trailerCableB.update(t);
      puddleReflector.mesh.visible = true;
      lampLight.intensity = 2.0 + Math.sin(t * 9) * 0.3;
      keyLight.intensity = 0.85;
      keyLight.color.setHex(0xb4c8e4);
      // Controlled deterministic SEMI-RAGDOLL COLLAPSE when commander shoots engineer!
      constructGroup.visible = true;
      const collapseSec = Math.max(0, (bp - 0.22) * 3.2);
      if (collapseSec <= 0) {
        constructGroup.position.set(0.65, 0.92, -2.2);
        constructGroup.rotation.set(0, -0.52, 0);
      } else {
        applySemiRagdoll(constructGroup, spiderRagdollSpec, collapseSec, 0.02);
        for (let i = 0; i < spiderLegs.length; i++) {
          applySemiRagdoll(spiderLegs[i]!.hip, legRagdollSpecs[i]!, collapseSec, -0.45);
        }
      }
      floatingWater.group.visible = false;
      engineer.group.visible = bp < 0.34;
      engineer.setAction('recoilBack', t, Math.min(1, bp / 0.34));
      commander.group.visible = true;
      commander.setAction(bp > 0.2 && bp < 0.3 ? 'recoilBack' : 'aim', t, Math.max(0, (bp - 0.2) / 0.1));

      stormPrisoner.group.visible = true;
      stormPrisoner.group.position.set(-0.42, 0, -1.65);
      const sinkP = bp > 0.42 ? Math.min(1, (bp - 0.42) / 0.45) : 0;
      stormPrisoner.setAction('sinkIntoSoil', t, sinkP);
      if (sinkP > 0.08 && sinkP < 0.92) {
        sinkBurst.group.position.set(-0.42, 0.55, -1.65);
        sinkBurst.update(sinkP);
      }
      for (let i = 0; i < ghostEchoes.length; i++) {
        const g = ghostEchoes[i]!;
        g.group.visible = bp > 0.46;
        g.group.position.set(0.1 + i * 0.3, Math.max(0, (bp - 0.5) * 0.35) - i * 0.14, -1.75 - i * 0.38);
        g.setAction('ghostEcho', t - i * 0.28);
      }
    } else if (beatId === 'b10_dice_loop') {
      if (camState.subshotId === 'b10_dice_pov') {
        diceHolder.visible = bp > 0.36;
        diceHolder.rotation.set(t * 1.45, t * 2.05, t * 0.85);
        yearSpriteNow.sprite.visible = bp < 0.42;
      } else {
        // EXACT SEAMLESS LOOP matching t = 0.0!
        presenter.group.visible = true;
        presenter.group.position.set(0.0, 0, 0.25);
        presenter.group.rotation.y = 0;
        presenter.setExpression('suspicious');
        presenter.setAct('weightShift', 0, 0);
        presenter.setPose('explain', 1, 'explain', 0);
        presenter.setMouthOpen(0);
        prisoner.group.visible = true;
        prisoner.group.position.set(-0.78, 0, -2.55);
        prisoner.setAction('sitByFire', 0);
        applyDirectedCamera(camera, evaluateCameraShot([INTRO_LOOP_SHOT], 0, 0, false));
        lookTarget.set(camera.position.x, camera.position.y, camera.position.z);
        presenter.lookAt(lookTarget);
      }
    }

    // Project safe-area clamped 3D callouts on rifle cutaway
    const outLabels: ProjectedCallout[] = [];
    for (const lbl of state.labels) {
      if (lbl.opacity <= 0.02) continue;
      labelWorld.set(lbl.anchor[0], lbl.anchor[1], lbl.anchor[2]);
      if (beatId === 'b06_rifle') {
        rifleCutaway.localToWorld(labelWorld);
      }
      labelWorld.project(camera);
      const rawX = (labelWorld.x * 0.5 + 0.5) * viewWidth + (lbl.offsetPx?.[0] ?? 0);
      const rawY = (-labelWorld.y * 0.5 + 0.5) * viewHeight + (lbl.offsetPx?.[1] ?? 0);
      const clamped = clampCalloutPosition(rawX, rawY, viewWidth, viewHeight);
      outLabels.push({
        id: lbl.id,
        text: lbl.text.normalize('NFC'),
        x: clamped.x,
        y: clamped.y,
        opacity: lbl.opacity,
        alignRight: clamped.x > viewWidth * 0.5,
      });
    }
    return outLabels;
  };

  const dispose = (): void => {
    presenter.dispose();
    prisoner.dispose();
    insertEngineer.dispose();
    miniPrisoner.dispose();
    stormPrisoner.dispose();
    engineer.dispose();
    commander.dispose();
    duelists.forEach((d) => d.dispose());
    ghostEchoes.forEach((g) => g.dispose());
    forestTerrain.dispose();
    forestClutter.dispose();
    stormTerrain.dispose();
    stormClutter.dispose();
    puddleRipples.dispose();
    campfireFx.dispose();
    shaftA.dispose();
    shaftB.dispose();
    dioShaft.dispose();
    windowSpill.dispose();
    crows.dispose();
    forestMotes.dispose();
    yearSpriteOld.dispose();
    yearSpriteNow.dispose();
    barrier.dispose();
    smashBurst.dispose();
    barrierBurst.dispose();
    sinkBurst.dispose();
    rain.dispose();
    diagRain.dispose();
    stormGrit.dispose();
    forestGrit.dispose();
    ritualCordA.dispose();
    ritualCordB.dispose();
    trailerCableA.dispose();
    trailerCableB.dispose();
    boltA.dispose();
    boltB.dispose();
    waterReflector.dispose();
    puddleReflector.dispose();
    floatingWater.dispose();
    for (const d of disposables) d.dispose();
  };

  return { scene, camera, ready, preRender, getPostEffects, update, dispose };
}
