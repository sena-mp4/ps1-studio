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
  start: { pos: [0.0, 1.34, 3.32], look: [0.0, 0.94, 0.0], fov: 46 },
  sway: 0,
  snapZoomOnGold: false,
};

// Shared scene anchor coordinates for strict collision-free layout
const CASK_POS = new THREE.Vector3(0.0, 0.0, -2.35);
const CAMPFIRE_POS = new THREE.Vector3(1.18, 0.0, -1.95);
const SITTING_ROCK_POS = new THREE.Vector3(0.58, 0.0, -1.22);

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
  const mat = new THREE.PointsMaterial({ color: 0xe6ecff, size: 0.08, sizeAttenuation: true });
  return new THREE.Points(geo, mat);
}

/**
 * Wraps a Sculta GLB weapon (muzzle/tip along -Z, top along +Y in glTF Y-up)
 * so it mounts strictly along the NPC rightHandSocket grip axis (-Y forward, +Z up).
 */
function wrapWeaponForHandSocket(
  model: THREE.Object3D,
  gripOffset: [number, number, number] = [0, 0, 0],
  extraTiltX = 0,
): THREE.Group {
  const outer = new THREE.Group();
  outer.name = 'hand_socket_weapon_outer';
  outer.rotation.x = -Math.PI * 0.5 + extraTiltX;

  const flip = new THREE.Group();
  flip.rotation.z = Math.PI;
  model.position.set(...gripOffset);
  flip.add(model);
  outer.add(flip);
  return outer;
}

/** Builds 12 articulated multi-segment deer-like stone legs around the megalithic construct. */
function buildTwelveStoneLegs(
  mat: THREE.Material,
  track: <T extends { dispose: () => void }>(item: T) => T,
): Array<{ hip: THREE.Group; knee: THREE.Group; phase: number; side: number }> {
  const legs: Array<{ hip: THREE.Group; knee: THREE.Group; phase: number; side: number }> = [];
  const upperGeo = track(new THREE.CylinderGeometry(0.044, 0.068, 0.84, 7));
  const kneeGeo = track(new THREE.DodecahedronGeometry(0.058, 0));
  const lowerGeo = track(new THREE.CylinderGeometry(0.026, 0.048, 0.98, 7));
  const hoofGeo = track(new THREE.CylinderGeometry(0.036, 0.052, 0.085, 6));

  for (let i = 0; i < 6; i++) {
    for (const side of [-1, 1]) {
      const zOff = -0.46 + i * 0.185;
      const hip = new THREE.Group();
      hip.position.set(side * 0.54, 0.02, zOff);

      const upper = new THREE.Mesh(upperGeo, mat);
      upper.position.set(side * 0.24, 0.20, 0);
      upper.rotation.z = side * -0.96;
      upper.castShadow = true;
      const uo = attachInkOutline(upper, 0.007, [180, 320], 0x0a090d);
      track(uo.material);
      hip.add(upper);

      const knee = new THREE.Group();
      knee.position.set(side * 0.52, 0.38, 0);
      hip.add(knee);

      const joint = new THREE.Mesh(kneeGeo, mat);
      knee.add(joint);

      const lower = new THREE.Mesh(lowerGeo, mat);
      lower.position.set(side * 0.16, -0.47, 0);
      lower.rotation.z = side * 0.32;
      lower.castShadow = true;
      const lo = attachInkOutline(lower, 0.0065, [180, 320], 0x0a090d);
      track(lo.material);
      knee.add(lower);

      const hoof = new THREE.Mesh(hoofGeo, mat);
      hoof.position.set(side * 0.31, -0.94, 0);
      knee.add(hoof);

      legs.push({ hip, knee, phase: i * 0.85 + (side < 0 ? Math.PI : 0), side });
    }
  }
  return legs;
}

/** Builds dark obsidian thorns visibly embedded INSIDE the horizontal oak rifle wood core. */
function buildEmbeddedObsidianThorns(
  mat: THREE.Material,
  track: <T extends { dispose: () => void }>(item: T) => T,
): THREE.Group {
  const g = new THREE.Group();
  const shardGeo = track(new THREE.ConeGeometry(0.024, 0.16, 4));
  // Rifle length is along Z (-0.36..+0.42), height along Y (-0.02..+0.09)
  const specs: Array<{ pos: [number, number, number]; rot: [number, number, number]; s: number }> = [
    { pos: [0.0, 0.052, -0.26], rot: [1.35, 0.18, 0.2], s: 1.0 },
    { pos: [0.0, 0.045, -0.10], rot: [-1.15, 0.42, -0.25], s: 0.92 },
    { pos: [0.0, 0.056, 0.05], rot: [1.22, -0.3, 0.32], s: 1.05 },
    { pos: [0.0, 0.042, 0.20], rot: [-1.28, -0.22, -0.18], s: 0.9 },
    { pos: [0.0, 0.048, -0.02], rot: [0.65, 0.55, 1.3], s: 0.86 },
    { pos: [0.0, 0.036, 0.14], rot: [-0.55, -0.45, -1.25], s: 0.82 },
  ];
  for (const sp of specs) {
    const m = new THREE.Mesh(shardGeo, mat);
    m.position.set(...sp.pos);
    m.rotation.set(...sp.rot);
    m.scale.set(sp.s, sp.s, sp.s * 0.72);
    const o = attachInkOutline(m, 0.005, [135, 240], 0x050508);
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
    track(new THREE.BoxGeometry(0.16, 0.22, 0.068)),
    track(createPs1Material({ color: 0x3b4045 })),
  );
  const o = attachInkOutline(body, 0.006, [135, 240], 0x09080c);
  track(o.material);
  group.add(body);

  const ant = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.007, 0.01, 0.2, 5)),
    track(createPs1Material({ color: 0x1b1d1f })),
  );
  ant.position.set(0.055, 0.20, 0);
  group.add(ant);

  const ledMat = track(new THREE.MeshBasicMaterial({ color: 0xff2b20 }));
  const led = new THREE.Mesh(track(new THREE.BoxGeometry(0.036, 0.036, 0.018)), ledMat);
  led.position.set(-0.04, 0.065, 0.038);
  group.add(led);

  const switchMesh = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.05, 0.028, 0.05)),
    track(new THREE.MeshBasicMaterial({ color: 0xd93829 })),
  );
  switchMesh.position.set(0.03, -0.02, 0.044);
  group.add(switchMesh);

  return { group, ledMat, switchMesh };
}

/**
 * Detailed dark corrugated metal outpost truck trailer (replaces plain box!):
 * ribbed siding, steel chassis & dual tires, rear double cargo doors with locking rods,
 * angled loading ramp onto mud, roof vent/beacon bar, recessed framed warm window + spill.
 */
function buildStormTrailer(
  rustMat: THREE.Material,
  darkSteelMat: THREE.Material,
  track: <T extends { dispose: () => void }>(item: T) => T,
): { group: THREE.Group; windowSpill: ReturnType<typeof createVolumetricShaft> } {
  const trailer = new THREE.Group();
  trailer.name = 'storm_corrugated_trailer';
  trailer.position.set(-1.72, 0, -2.55);

  // Steel chassis frame & undercarriage
  const chassis = new THREE.Mesh(track(new THREE.BoxGeometry(2.12, 0.20, 3.32)), darkSteelMat);
  chassis.position.y = 0.42;
  trailer.add(chassis);

  // Four heavy rubber truck wheels + steel hubs
  const tireGeo = track(new THREE.CylinderGeometry(0.32, 0.32, 0.24, 12));
  tireGeo.rotateZ(Math.PI * 0.5);
  const hubGeo = track(new THREE.CylinderGeometry(0.14, 0.14, 0.26, 8));
  hubGeo.rotateZ(Math.PI * 0.5);
  const wheelMat = track(createPs1Material({ color: 0x161719 }));
  for (const wx of [-0.94, 0.94]) {
    for (const wz of [-0.95, 0.65]) {
      const tire = new THREE.Mesh(tireGeo, wheelMat);
      tire.position.set(wx, 0.32, wz);
      trailer.add(tire);
      const hub = new THREE.Mesh(hubGeo, darkSteelMat);
      hub.position.set(wx, 0.32, wz);
      trailer.add(hub);
    }
  }

  // Main corrugated dark metal body shell
  const body = new THREE.Mesh(track(new THREE.BoxGeometry(2.08, 1.56, 3.24)), rustMat);
  body.position.y = 1.28;
  body.castShadow = true;
  body.receiveShadow = true;
  const bo = attachInkOutline(body, 0.011, [135, 240], 0x090b0f);
  track(bo.material);
  trailer.add(body);

  // Corrugated vertical steel ribs along right side (+X facing clearing) & roof trim
  const ribGeo = track(new THREE.BoxGeometry(0.055, 1.48, 0.08));
  for (let i = 0; i < 11; i++) {
    const rz = -1.42 + i * 0.284;
    // Skip rib directly across window opening
    if (rz > 0.22 && rz < 0.96) continue;
    const rib = new THREE.Mesh(ribGeo, darkSteelMat);
    rib.position.set(1.05, 1.28, rz);
    trailer.add(rib);
  }
  const roofCap = new THREE.Mesh(track(new THREE.BoxGeometry(2.18, 0.12, 3.36)), darkSteelMat);
  roofCap.position.y = 2.08;
  trailer.add(roofCap);

  // Roof AC unit + dim amber beacon light bar
  const acBox = new THREE.Mesh(track(new THREE.BoxGeometry(0.76, 0.26, 0.68)), darkSteelMat);
  acBox.position.set(-0.2, 2.24, -0.55);
  trailer.add(acBox);

  const beaconBar = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.84, 0.09, 0.18)),
    track(new THREE.MeshBasicMaterial({ color: 0xe68c2e })),
  );
  beaconBar.position.set(0.32, 2.18, 1.24);
  trailer.add(beaconBar);

  // Rear double cargo doors facing +Z with vertical locking bars & handles
  const doorSeam = new THREE.Mesh(track(new THREE.BoxGeometry(0.04, 1.44, 0.06)), wheelMat);
  doorSeam.position.set(0.0, 1.26, 1.63);
  trailer.add(doorSeam);
  const lockRodGeo = track(new THREE.CylinderGeometry(0.022, 0.022, 1.38, 6));
  for (const lx of [-0.28, 0.28]) {
    const rod = new THREE.Mesh(lockRodGeo, darkSteelMat);
    rod.position.set(lx, 1.26, 1.65);
    trailer.add(rod);
  }

  // Extended metal loading ramp descending from rear doors onto wet mud
  const ramp = new THREE.Mesh(track(new THREE.BoxGeometry(1.42, 0.065, 1.35)), darkSteelMat);
  ramp.position.set(0.0, 0.28, 2.16);
  ramp.rotation.x = 0.38;
  ramp.receiveShadow = true;
  trailer.add(ramp);

  // Framed recessed side window (+X side facing storm clearing) with mullion bars
  const winFrame = new THREE.Mesh(track(new THREE.BoxGeometry(0.11, 0.56, 0.80)), darkSteelMat);
  winFrame.position.set(1.03, 1.36, 0.58);
  trailer.add(winFrame);

  const tWindow = new THREE.Mesh(
    track(new THREE.PlaneGeometry(0.66, 0.42)),
    track(new THREE.MeshBasicMaterial({ color: 0xffb347 })),
  );
  tWindow.position.set(1.09, 1.36, 0.58);
  tWindow.rotation.y = Math.PI * 0.5;
  trailer.add(tWindow);

  // Window cross mullions so it reads unmistakably as an outpost window (never a flat yellow sticker!)
  const mullV = new THREE.Mesh(track(new THREE.BoxGeometry(0.04, 0.46, 0.045)), wheelMat);
  mullV.position.set(1.10, 1.36, 0.58);
  trailer.add(mullV);
  const mullH = new THREE.Mesh(track(new THREE.BoxGeometry(0.04, 0.045, 0.70)), wheelMat);
  mullH.position.set(1.10, 1.36, 0.58);
  trailer.add(mullH);

  // Subtle volumetric amber interior light spill across wet mud
  const windowSpill = createVolumetricShaft({
    topRadius: 0.24,
    bottomRadius: 1.25,
    height: 3.1,
    color: 0xffa633,
    opacity: 0.13,
  });
  windowSpill.mesh.position.set(2.35, 0.72, 0.58);
  windowSpill.mesh.rotation.z = -1.16;
  trailer.add(windowSpill.mesh);

  return { group: trailer, windowSpill };
}

// =========================================================================
// DYNAMIC SUB-SHOTS CHOREOGRAPHED ACROSS 10 BEATS (Episode 01 v3.1)
// =========================================================================
const BEAT_SUBSHOTS: Record<string, CameraSubShot[]> = {
  b01_hook: [
    {
      id: 'b01_intro',
      mode: 'dolly-in',
      from: 0,
      to: 0.72,
      start: INTRO_LOOP_SHOT.start,
      end: { pos: [0.05, 1.38, 2.58], look: [-0.02, 1.04, 0.0], fov: 44 },
      sway: 0.01,
    },
    {
      id: 'b01_eye_insert',
      mode: 'insert-cut',
      from: 0.72,
      to: 1.0,
      start: { pos: [-0.08, 1.44, 1.88], look: [0.0, 1.36, 0.25], fov: 38 },
      end: { pos: [-0.04, 1.44, 1.70], look: [0.0, 1.38, 0.25], fov: 36 },
      sway: 0.005,
    },
  ],
  b02_ring: [
    {
      id: 'b02_aerial_orbit',
      mode: 'orbit-arc',
      from: 0,
      to: 0.52,
      start: { pos: [3.8, 3.8, 4.2], look: [0.25, 0.78, -1.85], fov: 48 },
      orbitCenter: [0.35, 0.78, -1.85],
      orbitRadius: 5.2,
      orbitHeight: 3.1,
      orbitStartAngle: 0.72,
      orbitEndAngle: -0.22,
      sway: 0.014,
    },
    {
      id: 'b02_campfire_pov',
      mode: 'prop-pov',
      from: 0.52,
      to: 1.0,
      start: { pos: [2.05, 1.08, -3.15], look: [0.76, 0.66, -1.45], fov: 54, rollRad: -0.018 },
      end: { pos: [1.85, 1.12, -2.92], look: [0.76, 0.72, -1.45], fov: 50, rollRad: -0.01 },
      sway: 0.008,
    },
  ],
  b03_barrier: [
    {
      id: 'b03_diorama_wide',
      mode: 'dolly-in',
      from: 0,
      to: 0.52,
      start: { pos: [-0.12, 1.34, 4.45], look: [-0.06, 0.96, -0.15], fov: 50 },
      end: { pos: [-0.04, 1.34, 4.0], look: [-0.02, 0.98, -0.22], fov: 48 },
      sway: 0.01,
    },
    {
      id: 'b03_barrier_hit',
      mode: 'snap-zoom',
      from: 0.52,
      to: 0.82,
      start: { pos: [-0.22, 1.34, 3.55], look: [0.02, 1.02, -0.25], fov: 48 },
      end: { pos: [-0.10, 1.32, 3.0], look: [0.08, 1.04, -0.25], fov: 44 },
      impacts: [{ at: 0.65, duration: 0.14, amp: 0.07 }],
      sway: 0.012,
    },
    {
      id: 'b03_presenter_react',
      mode: 'shot-reverse-shot',
      from: 0.82,
      to: 1.0,
      start: { pos: [-0.22, 1.44, 1.48], look: [-0.56, 1.38, 0.22], fov: 38 },
      end: { pos: [-0.18, 1.44, 1.36], look: [-0.56, 1.40, 0.22], fov: 36 },
      sway: 0.008,
    },
  ],
  b04_truce: [
    {
      id: 'b04_solstice_entry',
      mode: 'low-dutch',
      from: 0,
      to: 0.64,
      start: { pos: [0.28, 1.42, 3.15], look: [0.18, 0.94, -1.62], fov: 52, rollRad: 0.02 },
      end: { pos: [0.18, 1.38, 2.75], look: [0.12, 0.98, -1.62], fov: 50, rollRad: 0.01 },
      sway: 0.01,
    },
    {
      id: 'b04_whisper_lean',
      mode: 'dolly-in',
      from: 0.64,
      to: 1.0,
      start: { pos: [0.04, 1.42, 1.92], look: [0.0, 1.34, 0.25], fov: 39 },
      end: { pos: [0.02, 1.42, 1.72], look: [0.0, 1.36, 0.25], fov: 37 },
      sway: 0.006,
    },
  ],
  b05_eras: [
    {
      id: 'b05_gaul_duel',
      mode: 'dolly-in',
      from: 0,
      to: 0.35,
      start: { pos: [0.1, 1.38, 3.85], look: [0.1, 1.02, -1.65], fov: 54 },
      end: { pos: [0.1, 1.36, 3.55], look: [0.1, 1.04, -1.65], fov: 52 },
      sway: 0.01,
    },
    {
      id: 'b05_knight_whip',
      mode: 'whip-pan',
      from: 0.35,
      to: 0.69,
      start: { pos: [-0.25, 1.36, 3.72], look: [0.1, 1.04, -1.65], fov: 54, rollRad: -0.02 },
      end: { pos: [0.1, 1.36, 3.55], look: [0.1, 1.06, -1.65], fov: 52, rollRad: 0.01 },
      impacts: [{ at: 0.52, duration: 0.1, amp: 0.04 }],
      sway: 0.01,
    },
    {
      id: 'b05_modern_standoff',
      mode: 'low-dutch',
      from: 0.69,
      to: 1.0,
      start: { pos: [0.1, 1.32, 3.75], look: [0.1, 1.04, -1.65], fov: 54, rollRad: 0.015 },
      end: { pos: [0.08, 1.30, 3.45], look: [0.1, 1.06, -1.65], fov: 52, rollRad: 0.01 },
      sway: 0.01,
    },
  ],
  b06_rifle: [
    {
      id: 'b06_split_reveal',
      mode: 'dolly-in',
      from: 0,
      to: 0.68,
      start: { pos: [-0.14, 1.36, 4.18], look: [-0.08, 1.18, -0.22], fov: 52 },
      end: { pos: [-0.10, 1.36, 3.88], look: [-0.04, 1.20, -0.22], fov: 50 },
      sway: 0.006,
    },
    {
      id: 'b06_thorn_macro',
      mode: 'low-dutch',
      from: 0.68,
      to: 1.0,
      start: { pos: [0.04, 1.38, 3.55], look: [0.06, 1.34, -0.25], fov: 48, rollRad: -0.015 },
      end: { pos: [-0.06, 1.38, 3.32], look: [0.08, 1.34, -0.25], fov: 46, rollRad: 0.015 },
      sway: 0.006,
    },
  ],
  b07_robot: [
    {
      id: 'b07_switch_insert',
      mode: 'insert-cut',
      from: 0,
      to: 0.24,
      start: { pos: [-0.62, 1.36, 1.56], look: [-1.25, 1.24, -0.15], fov: 44 },
      end: { pos: [-0.68, 1.34, 1.36], look: [-1.25, 1.24, -0.15], fov: 40 },
      sway: 0.008,
    },
    {
      id: 'b07_cctv_approach',
      mode: 'dolly-in',
      from: 0.24,
      to: 0.68,
      start: { pos: [0.68, 0.96, -0.05], look: [-0.12, 0.96, -1.68], fov: 56 },
      end: { pos: [0.46, 0.94, -0.25], look: [0.06, 0.96, -1.55], fov: 56 },
      sway: 0.014,
    },
    {
      id: 'b07_smash_shake',
      mode: 'snap-zoom',
      from: 0.68,
      to: 1.0,
      start: { pos: [0.28, 1.38, 1.35], look: [0.14, 1.06, -1.32], fov: 56, rollRad: 0.025 },
      end: { pos: [0.22, 1.26, 0.98], look: [0.14, 1.02, -1.22], fov: 58, rollRad: -0.04 },
      impacts: [{ at: 0.84, duration: 0.2, amp: 0.1 }],
      sway: 0.016,
    },
  ],
  b08_storm: [
    {
      id: 'b08_construct_dutch',
      mode: 'low-dutch',
      from: 0,
      to: 0.66,
      start: { pos: [2.85, 1.54, 3.85], look: [-0.14, 1.02, -2.25], fov: 52, rollRad: -0.025 },
      end: { pos: [2.55, 1.58, 3.25], look: [-0.10, 1.05, -2.18], fov: 50, rollRad: -0.012 },
      impacts: [{ at: 0.24, duration: 0.09, amp: 0.06 }],
      sway: 0.014,
    },
    {
      id: 'b08_water_pov',
      mode: 'prop-pov',
      from: 0.66,
      to: 1.0,
      start: { pos: [0.58, 1.56, 1.28], look: [0.0, 0.96, -1.12], fov: 50, rollRad: 0.012 },
      end: { pos: [-0.28, 1.52, 1.38], look: [0.0, 0.98, -1.14], fov: 46, rollRad: -0.01 },
      sway: 0.008,
    },
  ],
  b09_echoes: [
    {
      id: 'b09_betrayal',
      mode: 'low-dutch',
      from: 0,
      to: 0.26,
      start: { pos: [-0.22, 1.50, 3.75], look: [-0.46, 1.04, -0.52], fov: 58, rollRad: 0.02 },
      end: { pos: [-0.20, 1.46, 3.45], look: [-0.46, 1.06, -0.55], fov: 56, rollRad: 0.01 },
      impacts: [{ at: 0.14, duration: 0.12, amp: 0.08 }],
      sway: 0.012,
    },
    {
      id: 'b09_collapse_mid',
      mode: 'dolly-in',
      from: 0.26,
      to: 0.46,
      start: { pos: [2.65, 1.56, 3.15], look: [0.55, 0.72, -2.55], fov: 52 },
      end: { pos: [2.35, 1.48, 2.75], look: [0.58, 0.64, -2.55], fov: 50 },
      impacts: [{ at: 0.34, duration: 0.12, amp: 0.07 }],
      sway: 0.012,
    },
    {
      id: 'b09_sink_echoes',
      mode: 'orbit-arc',
      from: 0.46,
      to: 1.0,
      start: { pos: [0.42, 1.48, 1.75], look: [-0.15, 0.88, -1.95], fov: 48 },
      orbitCenter: [-0.15, 0.85, -2.0],
      orbitRadius: 3.15,
      orbitHeight: 1.48,
      orbitStartAngle: 0.36,
      orbitEndAngle: -0.34,
      sway: 0.012,
    },
  ],
  b10_dice_loop: [
    {
      id: 'b10_dice_pov',
      mode: 'prop-pov',
      from: 0,
      to: 0.78,
      start: { pos: [0.42, 0.78, 0.68], look: [0.14, 0.10, -0.45], fov: 46 },
      end: { pos: [0.46, 0.56, 0.36], look: [0.14, 0.08, -0.45], fov: 44, rollRad: -0.015 },
      sway: 0.008,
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

  const camera = new THREE.PerspectiveCamera(46, viewWidth / viewHeight, 0.08, 80);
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

  // Shared 3-point + tightly localized campfire bounce + storm lightning lights
  const hemi = new THREE.HemisphereLight(0xcdd0ba, 0x26241f, 0.96);
  scene.add(hemi);
  const keyLight = new THREE.DirectionalLight(0xfff1d4, 1.44);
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

  const rimLight = new THREE.DirectionalLight(0x8aa2c8, 0.6);
  rimLight.position.set(-4, 4, -5);
  scene.add(rimLight);

  const lightningLight = new THREE.DirectionalLight(0xeef6ff, 0);
  lightningLight.position.set(-2, 10, 4);
  scene.add(lightningLight);

  // Tightly localized campfire light (distance=3.8, decay=2.0 -> preserves RE4 olive fog!)
  const fireLight = new THREE.PointLight(0xff9b38, 1.15, 3.8, 2.0);
  fireLight.position.set(CAMPFIRE_POS.x, 0.48, CAMPFIRE_POS.z);
  scene.add(fireLight);

  const lampLight = new THREE.PointLight(0xffb347, 0, 5.2, 2.0);
  lampLight.position.set(-0.45, 1.38, -1.95);
  scene.add(lampLight);

  const soldierFill = new THREE.PointLight(0x9fb8dc, 0, 8.5, 1.8);
  soldierFill.position.set(1.6, 2.2, 0.2);
  scene.add(soldierFill);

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
      edgeWear: 0.22,
      edgeWearColor: 0xd8d3b8,
      cavityAo: 0.22,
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
      color: 0x565d63,
      shadowColor: 0x22262b,
      edgeWear: 0.26,
      edgeWearColor: 0x8a9299,
      cavityAo: 0.26,
    }),
  );
  const darkSteelMat = trackCel(
    createPs1CelMaterial({
      color: 0x2e3338,
      shadowColor: 0x14171a,
      edgeWear: 0.34,
      edgeWearColor: 0x6c747c,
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
      edgeWear: 0.38,
      edgeWearColor: 0x6a728c,
      celThreshold: 0.25,
      sssColor: 0x1b162a,
      sssStrength: 0.12,
    }),
  );
  const rifleWoodMat = trackCel(
    createPs1CelMaterial({
      map: barkTex,
      color: 0xdba974,
      shadowColor: 0x6e4724,
      edgeWear: 0.22,
      edgeWearColor: 0xf2d2a4,
      cavityAo: 0.22,
      fogDensity: 0.025,
    }),
  );
  const heartwoodMat = trackCel(
    createPs1CelMaterial({
      map: plankTex,
      color: 0xc28f5b,
      shadowColor: 0x7d5530,
      edgeWear: 0.14,
      fogDensity: 0.025,
    }),
  );
  const boneMat = trackCel(
    createPs1CelMaterial({
      color: 0xe6dcc4,
      shadowColor: 0x8a7e68,
      edgeWear: 0.24,
      edgeWearColor: 0xf8f3e6,
      cavityAo: 0.26,
    }),
  );
  const spiderStoneMat = trackCel(
    createPs1CelMaterial({
      map: sandstoneTex,
      color: 0x5c665d,
      shadowColor: 0x262c28,
      edgeWear: 0.32,
      edgeWearColor: 0x9aa89c,
      cavityAo: 0.28,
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

  // Hero 1:1 FEMALE Gothic Y2K/PS1 Presenter (mounted to scene root, toggled strictly by beat)
  const presenter = createPresenterV2();
  scene.add(presenter.group);

  // Exclusive monumental text overlay group (visible ONLY during Beat 5 & Beat 10 transition!)
  const stageMonumentalText = new THREE.Group();
  stageMonumentalText.name = 'stageMonumentalText';
  stageMonumentalText.visible = false;
  scene.add(stageMonumentalText);
  const yearSpriteOld = createMonumentalYearSprite('2500 a.C.', '#d7d1ba', 0.34);
  yearSpriteOld.sprite.scale.set(7.4, 2.3, 1);
  yearSpriteOld.sprite.position.set(0, 3.3, -9.0);
  stageMonumentalText.add(yearSpriteOld.sprite);
  const yearSpriteNow = createMonumentalYearSprite('HOJE', '#f4c542', 0.38);
  yearSpriteNow.sprite.scale.set(7.8, 2.4, 1);
  yearSpriteNow.sprite.position.set(0, 3.5, -8.5);
  yearSpriteNow.sprite.visible = false;
  stageMonumentalText.add(yearSpriteNow.sprite);

  // =========================================================================
  // STAGE 1: stageForestCircle (Forest + Campfire + Cask + Water Mirror + Ghost Echoes)
  // =========================================================================
  const forestRoot = new THREE.Group();
  forestRoot.name = 'stageForestCircle';
  scene.add(forestRoot);

  const forestTerrainCfg: TerrainConfig = {
    size: 32,
    segments: 34,
    mood: 'sepia',
    circleCenterX: CASK_POS.x,
    circleCenterZ: CASK_POS.z,
    circleRadius: 4.6,
    ridgeAmp: 0.24,
    fogColor: 0x5c5d49,
    fogDensity: 0.082,
    warmLightPos: [CAMPFIRE_POS.x, 0.38, CAMPFIRE_POS.z],
    warmLightColor: 0xff9b38,
    warmLightIntensity: 0.85,
  };
  const forestTerrain = createDisplacedSplatTerrain(forestTerrainCfg);
  forestRoot.add(forestTerrain.mesh);

  // Wide camera-corridor clutter exclusion (>= 0.9u around every camera track -> zero lens clipping!)
  const forestClutter = buildEnvironmentClutter({
    mood: 'sepia',
    terrainConfig: forestTerrainCfg,
    barkMat,
    stoneMat,
    seed: 107,
    exclusionZones: [
      { kind: 'circle', x: 0.0, z: 0.25, radius: 2.15 },
      { kind: 'circle', x: CASK_POS.x, z: CASK_POS.z, radius: 2.25 },
      { kind: 'circle', x: CAMPFIRE_POS.x, z: CAMPFIRE_POS.z, radius: 1.5 },
      { kind: 'circle', x: SITTING_ROCK_POS.x, z: SITTING_ROCK_POS.z, radius: 1.2 },
      { kind: 'rect', minX: -1.85, maxX: 1.85, minZ: -1.25, maxZ: 4.5 },
    ],
  });
  forestRoot.add(forestClutter.group);

  // Flat mossy sitting stone beside campfire (where prisoner sits cleanly in Beat 1/2!)
  const sittingRock = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.32, 0.38, 0.44, 7)),
    stoneMat,
  );
  sittingRock.position.set(SITTING_ROCK_POS.x, 0.21, SITTING_ROCK_POS.z);
  sittingRock.rotation.y = 0.4;
  sittingRock.castShadow = true;
  sittingRock.receiveShadow = true;
  const sro = attachInkOutline(sittingRock, 0.008, [180, 320], 0x0a090d);
  track(sro.material);
  forestRoot.add(sittingRock);

  // Background forked dead trees (pushed safely clear of camera corridor)
  const fgBranchL = createForkedDeadTree(barkMat, 7.1, 3.8);
  fgBranchL.position.set(-3.45, sampleTerrainHeight(-3.45, 0.85, forestTerrainCfg), 0.85);
  fgBranchL.rotation.y = 0.6;
  forestRoot.add(fgBranchL);

  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + 0.18;
    const r = 6.4 + (i % 3) * 1.45;
    const tx = Math.cos(a) * r;
    const tz = Math.sin(a) * r - 1.9;
    const tree = createForkedDeadTree(barkMat, i * 1.9 + 0.4, 4.2 + (i % 3) * 1.15);
    tree.position.set(tx, sampleTerrainHeight(tx, tz, forestTerrainCfg), tz);
    forestRoot.add(tree);
  }

  const shaftA = createVolumetricShaft({ topRadius: 0.35, bottomRadius: 1.85, height: 6.0, color: 0xe6dfb8, opacity: 0.095 });
  shaftA.mesh.position.set(-1.35, 2.75, -2.15);
  shaftA.mesh.rotation.set(0.18, 0.1, -0.34);
  forestRoot.add(shaftA.mesh);

  const shaftB = createVolumetricShaft({ topRadius: 0.28, bottomRadius: 1.45, height: 5.6, color: 0xd9d4ad, opacity: 0.075 });
  shaftB.mesh.position.set(1.8, 2.65, -3.4);
  shaftB.mesh.rotation.set(0.12, 0, -0.28);
  forestRoot.add(shaftB.mesh);

  const caskMount = new THREE.Group();
  caskMount.position.copy(CASK_POS);
  forestRoot.add(caskMount);

  const campfireGroup = new THREE.Group();
  campfireGroup.position.copy(CAMPFIRE_POS);
  forestRoot.add(campfireGroup);
  const campfireLogsMount = new THREE.Group();
  campfireGroup.add(campfireLogsMount);
  const campfireFx = createCampfireFx(505);
  campfireGroup.add(campfireFx.group);

  const menhirRingGroup = new THREE.Group();
  menhirRingGroup.position.copy(CASK_POS);
  forestRoot.add(menhirRingGroup);

  const crows = createCrowFlock(2);
  forestRoot.add(crows.group);
  const forestMotes = createDriftingMotes(84, 0xd8d2b8);
  forestRoot.add(forestMotes.points);
  const solsticeSnow = createDriftingMotes(120, 0xeef4fa);
  solsticeSnow.points.visible = false;
  forestRoot.add(solsticeSnow.points);
  const forestGrit = createDriftingGritParticles(96, 0xbdb193, 3041);
  forestRoot.add(forestGrit.points);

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

  // Stage 1 NPCs (all using real rightHandSocket grip parenting!)
  const prisoner = createPs1Npc('prisoner');
  prisoner.group.position.set(SITTING_ROCK_POS.x, 0, SITTING_ROCK_POS.z);
  forestRoot.add(prisoner.group);

  const oakCopyMount = new THREE.Group();
  oakCopyMount.visible = false;
  const smashRockMount = new THREE.Group();
  smashRockMount.visible = false;
  const prisonerPropRoot = new THREE.Group();
  prisonerPropRoot.add(oakCopyMount, smashRockMount);
  prisoner.attachWeapon(prisonerPropRoot);

  const gaul = createPs1Npc('gaul-spearman');
  const knight = createPs1Npc('medieval-knight');
  const agent = createPs1Npc('modern-agent');
  const duelists: Ps1NpcRig[] = [gaul, knight, agent];
  for (const d of duelists) {
    d.group.position.set(1.35, 0, -1.65);
    d.group.rotation.y = -Math.PI * 0.5;
    d.group.visible = false;
    forestRoot.add(d.group);
  }

  // Engineer insert-cut rig holding remote control switch for Beat 7!
  const insertEngineer = createPs1Npc('engineer');
  insertEngineer.group.position.set(-1.32, 0, -0.22);
  insertEngineer.group.rotation.y = 0.36;
  insertEngineer.group.visible = false;
  const remoteCtrl = buildRemoteControl(track);
  remoteCtrl.group.scale.setScalar(0.95);
  remoteCtrl.group.position.set(0.0, -0.02, 0.04);
  insertEngineer.attachWeapon(remoteCtrl.group);
  forestRoot.add(insertEngineer.group);

  // Sculta tracked bomb-disposal drone robot mount for Beat 7 CCTV
  const cctvRobot = new THREE.Group();
  cctvRobot.position.set(0.45, 0.0, -1.15);
  cctvRobot.visible = false;
  const cctvRedEye = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.075, 0.055, 0.055)),
    track(new THREE.MeshBasicMaterial({ color: 0xff2d20 })),
  );
  cctvRedEye.position.set(0, 0.80, -0.25);
  cctvRobot.add(cctvRedEye);
  forestRoot.add(cctvRobot);

  const smashBurst = createPixelBurst(0xffffff, 26, 777, 1.35);
  smashBurst.group.position.set(0.22, 0.82, -1.05);
  forestRoot.add(smashBurst.group);

  // Beat 8b floating water mirror + planar reflector + proportionate lotuses (INSIDE stageForestCircle!)
  const floatingWater = createFloatingWaterMirror(1.52);
  floatingWater.group.position.set(0.0, 0.92, -0.78);
  floatingWater.group.visible = false;
  forestRoot.add(floatingWater.group);

  const waterReflector = createPlanarReflectionSurface({
    planeY: 0.935,
    width: 1.48,
    height: 1.48,
    rtWidth: 180,
    rtHeight: 320,
    tintColor: 0x1e4a6e,
    waveStrength: 0.014,
    reflectivity: 0.74,
    opacity: 0.92,
    fogColor: 0x18212c,
    fogDensity: 0.055,
    ignore: [floatingWater.group],
  });
  waterReflector.mesh.position.set(0.0, 0.935, -0.78);
  waterReflector.mesh.visible = false;
  forestRoot.add(waterReflector.mesh);

  const buoyantLotuses: Array<{ group: THREE.Group; ox: number; oz: number }> = [];
  const lotusOffsets: Array<[number, number]> = [
    [-0.36, -0.24],
    [0.28, -0.32],
    [0.08, 0.28],
    [-0.24, 0.34],
  ];
  for (const [ox, oz] of lotusOffsets) {
    const holder = new THREE.Group();
    holder.position.set(ox, 0.95, -0.78 + oz);
    holder.visible = false;
    forestRoot.add(holder);
    buoyantLotuses.push({ group: holder, ox, oz });
  }

  // Beat 9b ghost echoes (INSIDE stageForestCircle — ZERO trailer or construct wreckage!)
  const ghostEchoes: Ps1NpcRig[] = [];
  for (let i = 0; i < 3; i++) {
    const ghost = createPs1Npc('prisoner', true);
    ghost.setOpacity(0.45 - i * 0.12);
    ghost.group.visible = false;
    forestRoot.add(ghost.group);
    ghostEchoes.push(ghost);
  }
  const sinkBurst = createPixelBurst(0xcde6ff, 22, 512, 1.3);
  sinkBurst.group.position.set(-0.48, 0.55, -1.78);
  forestRoot.add(sinkBurst.group);

  // Beat 10 realistically scaled pair of ancient bone dice (~0.09m each, NOT fridge-sized!)
  const diceHolder = new THREE.Group();
  diceHolder.position.set(0.14, 0.06, -0.45);
  diceHolder.visible = false;
  forestRoot.add(diceHolder);
  const diceDieA = new THREE.Group();
  const diceDieB = new THREE.Group();
  diceDieA.position.set(-0.085, 0.0, 0.015);
  diceDieB.position.set(0.085, 0.0, -0.025);
  diceHolder.add(diceDieA, diceDieB);

  // =========================================================================
  // STAGE 2: stageStarryDiorama (500m Diorama + Horizontal Oak Rifle Cutaway)
  // =========================================================================
  const dioramaRoot = new THREE.Group();
  dioramaRoot.name = 'stageStarryDiorama';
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

  // Horizontal 3/4 diagonal Sculta wooden oak rifle cutaway assembly (Beat 6!)
  const rifleCutaway = new THREE.Group();
  rifleCutaway.position.set(0.18, 1.48, -0.35);
  rifleCutaway.rotation.set(0.06, -Math.PI * 0.5 + 0.30, 0.05);
  rifleCutaway.scale.setScalar(0.86);
  rifleCutaway.visible = false;
  dioramaRoot.add(rifleCutaway);

  const rifleLeftGroup = new THREE.Group();
  const rifleRightGroup = new THREE.Group();

  // Horizontal solid heartwood grain cross-section backing strips flush along X = 0 seam
  const corePlateGeo = track(new THREE.PlaneGeometry(0.84, 0.105));
  const corePlateL = new THREE.Mesh(corePlateGeo, heartwoodMat);
  corePlateL.position.set(-0.002, 0.048, -0.02);
  corePlateL.rotation.y = Math.PI * 0.5;
  rifleLeftGroup.add(corePlateL);

  const corePlateR = new THREE.Mesh(corePlateGeo, heartwoodMat);
  corePlateR.position.set(0.002, 0.048, -0.02);
  corePlateR.rotation.y = -Math.PI * 0.5;
  rifleRightGroup.add(corePlateR);

  // Embedded obsidian thorns anchored right inside the solid heartwood cavity!
  const obsidianCore = buildEmbeddedObsidianThorns(obsidianMat, track);
  rifleLeftGroup.add(obsidianCore);

  rifleCutaway.add(rifleLeftGroup, rifleRightGroup);

  const dioShaft = createVolumetricShaft({ topRadius: 0.4, bottomRadius: 1.5, height: 3.8, color: 0x6f8cc8, opacity: 0.08 });
  dioShaft.mesh.position.set(0.2, 1.4, -0.9);
  dioramaRoot.add(dioShaft.mesh);

  // =========================================================================
  // STAGE 3: stageStormTrailer (Corrugated Trailer + 12-Legged Construct + Engineer/Commander)
  // =========================================================================
  const stormRoot = new THREE.Group();
  stormRoot.name = 'stageStormTrailer';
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
    fogDensity: 0.068,
    warmLightPos: [-0.45, 1.25, -1.9],
    warmLightColor: 0xffb347,
    warmLightIntensity: 1.15,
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
      { kind: 'circle', x: -1.72, z: -2.55, radius: 2.35 },
      { kind: 'circle', x: 0.65, z: -2.55, radius: 1.75 },
      { kind: 'rect', minX: -1.45, maxX: 1.45, minZ: -0.2, maxZ: 4.0 },
    ],
  });
  stormRoot.add(stormClutter.group);

  const puddleRipples = createPuddleRipples(stormClutter.puddlePositions, 811);
  stormRoot.add(puddleRipples.group);

  const builtTrailer = buildStormTrailer(rustMat, darkSteelMat, track);
  stormRoot.add(builtTrailer.group);

  const stakeGeo = track(new THREE.CylinderGeometry(0.03, 0.055, 1.1, 4));
  for (let i = 0; i < 6; i++) {
    const sx = -0.1 + i * 0.72;
    const sz = -0.9 - (i % 2) * 1.1;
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

  // Slender translucent pale-grey angled rain streaks (ZERO thick blue bars!)
  const diagRain = createDiagonalRainStreaks(220, 10.5, 7.5, 0xb8c4cc);
  stormRoot.add(diagRain.group);
  const stormGrit = createDriftingGritParticles(90, 0x8ea0b2, 5113);
  stormRoot.add(stormGrit.points);

  const boltA = createBranchingLightning([-1.9, 6.2, -7.2], 701);
  const boltB = createBranchingLightning([2.2, 6.6, -7.8], 809);
  stormRoot.add(boltA.group, boltB.group);

  const cableMat = track(new THREE.MeshBasicMaterial({ color: 0x16191e }));
  const trailerCableA = createVerletRopeMesh(
    { nodes: 12, segmentLength: 0.34, gravity: -9.2, damping: 0.91, groundY: 0.4 },
    0.018,
    cableMat,
    () => [-0.66, 2.02, -1.65],
    () => [2.65, 2.35, -3.45],
    (t, i) => [Math.sin(t * 4.2 + i * 0.5) * 6.5, Math.cos(t * 3.1) * 1.2, Math.cos(t * 3.6 + i * 0.4) * 5.2],
    'trailer_power_cable_a',
  );
  const trailerCableB = createVerletRopeMesh(
    { nodes: 10, segmentLength: 0.32, gravity: -9.2, damping: 0.91, groundY: 0.4 },
    0.015,
    cableMat,
    () => [-0.66, 1.98, -2.85],
    () => [2.15, 2.15, -4.65],
    (t, i) => [Math.cos(t * 3.8 + i * 0.6) * 5.8, 0, Math.sin(t * 4.1 + i * 0.5) * 4.8],
    'trailer_power_cable_b',
  );
  stormRoot.add(trailerCableA.line, trailerCableB.line);

  // Jagged megalithic 12-legged construct positioned clearly mid-wide away from lens
  const constructGroup = new THREE.Group();
  constructGroup.position.set(0.68, 0.96, -2.55);
  stormRoot.add(constructGroup);
  const spiderBodyGroup = new THREE.Group();
  constructGroup.add(spiderBodyGroup);
  const spiderLegs = buildTwelveStoneLegs(spiderStoneMat, track);
  for (const leg of spiderLegs) constructGroup.add(leg.hip);

  const spiderRagdollSpec: RagdollPartSpec = {
    id: 'spider_torso',
    initialPos: [0.68, 0.96, -2.55],
    initialRot: [0, -0.62, 0],
    impulse: [0.18, 0.25, -0.15],
    spin: [0.65, 0.35, -0.85],
    restRot: [0.22, -0.78, -0.28],
    restRadius: 0.42,
    seed: 19,
  };
  const legRagdollSpecs: RagdollPartSpec[] = spiderLegs.map((leg, idx) => ({
    id: `leg_${idx}`,
    initialPos: [leg.side * 0.54, 0.02, -0.46 + Math.floor(idx / 2) * 0.185],
    initialRot: [0, 0, 0],
    impulse: [leg.side * 0.15, 0.08, 0.05],
    spin: [leg.side * 0.45, 0.2, leg.side * 0.65],
    restRot: [0.12 * (idx % 2 === 0 ? 1 : -1), 0, leg.side * 0.62],
    restRadius: -0.05,
    seed: 41 + idx * 7,
  }));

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
    fogDensity: 0.068,
  });
  puddleReflector.mesh.position.set(0.45, 0.018, -1.55);
  stormRoot.add(puddleReflector.mesh);

  // Engineer & Commander cleanly spaced 1.93m apart inside stageStormTrailer (ZERO rifle clipping!)
  const engineer = createPs1Npc('engineer');
  engineer.group.position.set(0.45, 0, -0.82);
  engineer.group.rotation.y = -1.25;
  stormRoot.add(engineer.group);

  const commander = createPs1Npc('commander');
  commander.group.position.set(-1.35, 0, -0.15);
  commander.group.rotation.y = 1.25;
  stormRoot.add(commander.group);

  // Load ALL 14 Sculta .glb assets asynchronously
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
    loader.loadAsync('/models/smash-rock.glb'),
  ])
    .then(([
      menhirGltf, rifleLGltf, rifleRGltf, modernRifleGltf, swordGltf, spearGltf,
      campfireGltf, caskGltf, spiderGltf, droneGltf, lotusGltf, beeGltf, diceGltf, smashRockGltf,
    ]) => {
      const styleMeshes = (root: THREE.Object3D, resolveMat: (name: string) => THREE.Material, outline = 0.008): void => {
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
      styleMeshes(menhirGltf.scene, () => stoneMat, 0.011);
      for (let i = 0; i < 8; i++) {
        const a = Math.PI * 0.72 + (i / 7) * Math.PI * 1.56;
        const r = 4.6;
        const clone = menhirGltf.scene.clone(true);
        const mx = Math.cos(a) * r;
        const mz = Math.sin(a) * r;
        clone.position.set(mx, sampleTerrainHeight(mx, mz + CASK_POS.z, forestTerrainCfg) - 0.08, mz);
        clone.rotation.y = -a + Math.PI * 0.5;
        clone.scale.set(0.85 + (i % 3) * 0.12, 0.8 + (i % 2) * 0.22, 0.85);
        menhirRingGroup.add(clone);
      }

      // Soil cask & campfire logs
      styleMeshes(caskGltf.scene, (n) => (n.includes('iron') || n.includes('hoop') ? darkSteelMat : n.includes('soil') ? barkMat : plankMat), 0.009);
      caskMount.add(caskGltf.scene);

      styleMeshes(campfireGltf.scene, (n) => (n.includes('stone') ? stoneMat : n.includes('ash') ? darkPolymerMat : barkMat), 0.008);
      campfireLogsMount.add(campfireGltf.scene);

      // Horizontal wooden oak rifle cutaway halves (stay horizontal along Z — NO rotation.x = PI/2!)
      styleMeshes(rifleLGltf.scene, () => rifleWoodMat, 0.0085);
      styleMeshes(rifleRGltf.scene, () => rifleWoodMat, 0.0085);
      rifleLeftGroup.add(rifleLGltf.scene);
      rifleRightGroup.add(rifleRGltf.scene);

      // Prisoner's gnarled wooden copy rifle (full joined rifle sprouted inside rightHandSocket!)
      const oakCopyL = rifleLGltf.scene.clone(true);
      const oakCopyR = rifleRGltf.scene.clone(true);
      const oakCopyWhole = new THREE.Group();
      oakCopyWhole.add(oakCopyL, oakCopyR);
      oakCopyMount.add(wrapWeaponForHandSocket(oakCopyWhole, [0, 0.09, -0.22], 0.12));

      // Prisoner's real sculpted jagged granite smashing stone inside rightHandSocket (Beat 7!)
      styleMeshes(smashRockGltf.scene, () => stoneMat, 0.007);
      smashRockGltf.scene.scale.setScalar(1.05);
      smashRockMount.add(smashRockGltf.scene);

      // Hand-socket mounted Sculta weapons (verified local grip alignment, ZERO floating!)
      styleMeshes(spearGltf.scene, (n) => (n.includes('head') ? bronzeMat : plankMat), 0.007);
      gaul.attachWeapon(wrapWeaponForHandSocket(spearGltf.scene, [0, 0, -0.1], 0.14));

      styleMeshes(swordGltf.scene, (n) => (n.includes('hilt') ? plankMat : n.includes('guard') ? darkSteelMat : metalWeaponMat), 0.007);
      knight.attachWeapon(wrapWeaponForHandSocket(swordGltf.scene, [0, 0, 0.02], 0.08));

      styleMeshes(modernRifleGltf.scene, (n) => (n.includes('steel') ? metalWeaponMat : darkPolymerMat), 0.007);
      modernRifleGltf.scene.scale.setScalar(0.82);
      agent.attachWeapon(wrapWeaponForHandSocket(modernRifleGltf.scene, [0, 0.09, -0.22], 0.1));

      const cmdRifle = modernRifleGltf.scene.clone(true);
      commander.attachWeapon(wrapWeaponForHandSocket(cmdRifle, [0, 0.09, -0.22], 0.1));

      // Bomb-disposal drone robot (Beat 7)
      styleMeshes(droneGltf.scene, (n) => (n.includes('track') || n.includes('optic') ? darkPolymerMat : rustMat), 0.009);
      droneGltf.scene.rotation.y = Math.PI;
      cctvRobot.add(droneGltf.scene);

      // Upgraded jagged megalithic 12-legged construct (Beat 8a & 9a)
      styleMeshes(spiderGltf.scene, (n) => (n.includes('wood') ? barkMat : spiderStoneMat), 0.009);
      spiderGltf.scene.scale.setScalar(1.06);
      spiderBodyGroup.add(spiderGltf.scene);

      // Proportionate lotus flowers & small bees on floating water mirror (Beat 8b)
      const lotusMat = trackCel(
        createPs1CelMaterial({
          color: 0xe87b9a,
          shadowColor: 0x8a3b58,
          sssColor: 0xffc2d4,
          sssStrength: 0.42,
          edgeWear: 0.2,
        }),
      );
      const stamenMat = trackCel(
        createPs1CelMaterial({ color: 0xf4c542, shadowColor: 0x996e14, emissive: 0x553b08, emissiveIntensity: 0.4 }),
      );
      styleMeshes(lotusGltf.scene, (n) => (n.includes('center') ? stamenMat : lotusMat), 0.005);
      for (const bl of buoyantLotuses) {
        const clone = lotusGltf.scene.clone(true);
        clone.scale.setScalar(0.36);
        bl.group.add(clone);
      }

      const beeBlackMat = trackCel(createPs1CelMaterial({ color: 0x16141a, shadowColor: 0x070609 }));
      const beeGoldMat = trackCel(createPs1CelMaterial({ color: 0xf4c542, shadowColor: 0x9e7410 }));
      styleMeshes(beeGltf.scene, (n) => (n.includes('yellow') ? beeGoldMat : beeBlackMat), 0.004);
      floatingWater.setTemplates({ flower: lotusGltf.scene, bee: beeGltf.scene });

      // Realistic carved ancient bone dice pair (~0.095m each, scale=0.34 of 0.28m Sculta die!)
      styleMeshes(diceGltf.scene, () => boneMat, 0.005);
      diceGltf.scene.scale.setScalar(0.34);
      diceDieA.add(diceGltf.scene);
      const diceClone = diceGltf.scene.clone(true);
      diceDieB.add(diceClone);
    })
    .catch((err) => {
      console.warn('[ep01] GLB load warning:', err);
    });

  const stages: StageDescriptor[] = [
    { id: 'forest-fog', root: forestRoot, backgroundHex: 0x5c5d49, fogColorHex: 0x5c5d49, fogDensity: 0.082 },
    { id: 'diorama', root: dioramaRoot, backgroundHex: 0x090d1b, fogColorHex: 0x090d1b, fogDensity: 0.028 },
    { id: 'storm-night', root: stormRoot, backgroundHex: 0x161f2b, fogColorHex: 0x161f2b, fogDensity: 0.068 },
  ];

  const lookTarget = new THREE.Vector3(0, 1.4, 3);
  const labelWorld = new THREE.Vector3();
  const allActorsWithEnv = [presenter, prisoner, ...duelists, insertEngineer, miniPrisoner, engineer, commander];

  const getPostEffects = (
    state: TimelineFrameState,
  ): { grade: ColorGradePreset; glitch: number; bloomIntensity: number } => {
    const beatId = state.beat.id;
    const isWaterCut = beatId === 'b08_storm' && state.beatProgress >= 0.66;
    const isStormActive = (beatId === 'b08_storm' && !isWaterCut) || (beatId === 'b09_echoes' && state.beatProgress < 0.46) || isWaterCut;
    const grade: ColorGradePreset =
      state.stage === 'diorama'
        ? 'starry-diorama'
        : isStormActive
          ? 're4-storm'
          : 're4-sepia';
    const glitch =
      state.overlay === 'cctv' && state.beatProgress > 0.78
        ? Math.min(1, (state.beatProgress - 0.78) * 4.2)
        : 0;
    const bloomIntensity = isStormActive ? 0.36 : state.stage === 'diorama' ? 0.32 : 0.24;
    return { grade, glitch, bloomIntensity };
  };

  const preRender = (renderer: THREE.WebGLRenderer, timeSec: number): void => {
    if (forestRoot.visible && waterReflector.mesh.visible) {
      waterReflector.updateReflection(renderer, scene, camera, timeSec);
    }
    if (stormRoot.visible && puddleReflector.mesh.visible) {
      puddleReflector.updateReflection(renderer, scene, camera, timeSec);
    }
  };

  const update = (state: TimelineFrameState): ProjectedCallout[] => {
    const t = state.timeSec;
    const bp = state.beatProgress;
    const beatId = state.beat.id;

    // IRONCLAD stage routing: Beat 8b (water mirror) & Beat 9b (ghost echoes) STRICTLY use forest-fog!
    const isBeat8Water = beatId === 'b08_storm' && bp >= 0.66;
    const isBeat9Echoes = beatId === 'b09_echoes' && bp >= 0.46;
    const activeStage =
      isBeat8Water || isBeat9Echoes
        ? 'forest-fog'
        : state.stage === 'studio'
          ? 'forest-fog'
          : state.stage;

    activateStage(scene, fog, stages, activeStage);

    // Override night-storm fog tint cleanly inside forest-fog during Beat 8b water mirror & Beat 4 solstice chill
    if (isBeat8Water) {
      scene.background = new THREE.Color(0x18212c);
      fog.color.setHex(0x18212c);
      fog.density = 0.072;
      forestTerrain.material.uniforms.uFogColor!.value.setHex(0x18212c);
      forestTerrain.material.uniforms.uFogDensity!.value = 0.072;
      forestTerrain.material.uniforms.uWarmLightIntensity!.value = 0;
    } else if (beatId === 'b04_truce') {
      scene.background = new THREE.Color(0x4b5452);
      fog.color.setHex(0x4b5452);
      fog.density = 0.088;
      forestTerrain.material.uniforms.uFogColor!.value.setHex(0x4b5452);
      forestTerrain.material.uniforms.uFogDensity!.value = 0.088;
    } else {
      forestTerrain.material.uniforms.uFogColor!.value.setHex(0x5c5d49);
      forestTerrain.material.uniforms.uFogDensity!.value = 0.082;
    }

    // Tightly controlled cel-shader warm light bounce (preserves RE4 olive fog!)
    const fireFlick = 1.0 + Math.sin(t * 11.5) * 0.18 + Math.cos(t * 17.3) * 0.1;
    const envPayload =
      activeStage === 'diorama'
        ? {
            fogColor: 0x090d1b,
            fogDensity: 0.028,
            warmLightPos: [0.3, 1.8, 1.9] as [number, number, number],
            warmLightColor: 0xffe4cc,
            warmLightIntensity: beatId === 'b06_rifle' ? 0.52 : 0.35,
            bounceSkyColor: 0x8ea6d8,
            bounceGroundColor: 0x16192c,
          }
        : activeStage === 'storm-night' || isBeat8Water
          ? {
              fogColor: 0x161f2b,
              fogDensity: 0.068,
              warmLightPos: [-0.45, 1.25, -1.9] as [number, number, number],
              warmLightColor: 0xffb347,
              warmLightIntensity: isBeat8Water ? 0.0 : 0.55 + Math.sin(t * 13) * 0.12,
              bounceSkyColor: 0x6f8eb5,
              bounceGroundColor: 0x171d24,
            }
          : {
              fogColor: beatId === 'b04_truce' ? 0x4b5452 : 0x5c5d49,
              fogDensity: 0.082,
              warmLightPos: [CAMPFIRE_POS.x, 0.48, CAMPFIRE_POS.z] as [number, number, number],
              warmLightColor: 0xff9b38,
              warmLightIntensity: 0.48 * fireFlick,
              bounceSkyColor: 0xaab094,
              bounceGroundColor: 0x26231c,
            };

    updateCelEnvironment(stageCelMats, envPayload);
    for (const actor of allActorsWithEnv) actor.setEnvironment(envPayload);

    forestTerrain.material.uniforms.uTimeSec!.value = t;
    if (!isBeat8Water) {
      forestTerrain.material.uniforms.uWarmLightIntensity!.value = fireFlick * 0.65;
    }
    stormTerrain.material.uniforms.uTimeSec!.value = t;

    // Hard per-frame resets (ZERO cross-beat ghost props!)
    caskMount.visible = beatId !== 'b07_robot';
    campfireGroup.visible = !isBeat8Water && beatId !== 'b05_eras';
    sittingRock.visible = !isBeat8Water && beatId !== 'b05_eras' && beatId !== 'b07_robot';
    solsticeSnow.points.visible = false;
    presenter.group.visible = false;
    prisoner.group.visible = false;
    oakCopyMount.visible = false;
    smashRockMount.visible = false;
    duelists.forEach((d) => (d.group.visible = false));
    insertEngineer.group.visible = false;
    cctvRobot.visible = false;
    diceHolder.visible = false;
    floatingWater.group.visible = false;
    waterReflector.mesh.visible = false;
    for (const bl of buoyantLotuses) bl.group.visible = false;
    for (const g of ghostEchoes) g.group.visible = false;

    // Monumental background text ONLY during Beat 5 (odometer) & Beat 10 intro (< 0.32)!
    const showOldYear = beatId === 'b05_eras' && bp < 0.62;
    const showNowYear = (beatId === 'b05_eras' && bp >= 0.62) || (beatId === 'b10_dice_loop' && bp < 0.32);
    stageMonumentalText.visible = showOldYear || showNowYear;
    yearSpriteOld.sprite.visible = showOldYear;
    yearSpriteNow.sprite.visible = showNowYear;

    smashBurst.update(0);
    barrierBurst.update(0);
    sinkBurst.update(0);
    lightningLight.intensity = 0;
    lampLight.intensity = 0;
    soldierFill.intensity = activeStage === 'storm-night' ? 1.55 : 0;
    dioramaFill.intensity = 0;
    fireLight.intensity = activeStage === 'forest-fog' && !isBeat8Water && beatId !== 'b05_eras' ? 1.05 * fireFlick : 0;
    keyLight.intensity = 1.44;
    keyLight.color.setHex(0xfff1d4);

    // Continuous ambient updates
    campfireFx.update(t);
    shaftA.update(t);
    shaftB.update(t);
    dioShaft.update(t);
    builtTrailer.windowSpill.update(t);
    crows.update(t);
    forestMotes.update(t);
    forestGrit.update(t, 1.1);
    if (activeStage === 'forest-fog') {
      ritualCordA.update(t);
      ritualCordB.update(t);
    }
    boltA.update(t, 0);
    boltB.update(t, 0);
    puddleReflector.mesh.visible = false;

    // Female presenter base expression + lip sync + pose
    presenter.setExpression(EXPRESSION_MAP[beatId] ?? 'calm');
    presenter.setPose(state.activePose, state.poseBlend, state.previousPose, t);
    presenter.setMouthOpen(state.mouthOpen);

    // Evaluate multi-subshot dynamic camera!
    const subshots = BEAT_SUBSHOTS[beatId] ?? [INTRO_LOOP_SHOT];
    const camState = evaluateCameraShot(subshots, bp, t, state.isGoldCaption);
    applyDirectedCamera(camera, camState);

    // -----------------------------------------------------------------
    // BEAT-BY-BEAT NARRATION-ACCURATE BLOCKING (v3.1)
    // -----------------------------------------------------------------
    if (beatId === 'b01_hook') {
      presenter.group.visible = true;
      presenter.group.position.set(0.0, 0, 0.25);
      presenter.group.rotation.y = 0;
      presenter.setAct(bp < 0.7 ? 'weightShift' : 'leanIntoLens', t, Math.max(0, (bp - 0.7) / 0.3));
      prisoner.group.visible = true;
      prisoner.group.position.set(SITTING_ROCK_POS.x, 0.14, SITTING_ROCK_POS.z);
      prisoner.group.rotation.y = 2.45;
      prisoner.setAction('sitByFire', t);
      lookTarget.set(camera.position.x, camera.position.y, camera.position.z);
      presenter.lookAt(lookTarget);
    } else if (beatId === 'b02_ring') {
      prisoner.group.visible = true;
      const inPov = camState.subshotId === 'b02_campfire_pov';
      if (inPov) {
        // Seated cleanly on top of flat mossy stone right beside campfire (NEVER inside cask or rock!)
        prisoner.group.position.set(SITTING_ROCK_POS.x, 0.14, SITTING_ROCK_POS.z);
        prisoner.group.rotation.y = 2.48;
        prisoner.setAction('sitByFire', t);
      } else {
        // Walks cleanly toward the sitting stone beside the campfire
        const wp = Math.min(1, bp / 0.50);
        prisoner.group.position.set(
          -0.18 + wp * (SITTING_ROCK_POS.x + 0.18),
          0,
          -1.45 + wp * (SITTING_ROCK_POS.z + 1.45),
        );
        prisoner.group.rotation.y = 1.25;
        prisoner.setAction('walk', t);
      }
    } else if (beatId === 'b03_barrier') {
      presenter.group.visible = true;
      const walkP = Math.min(1, bp / 0.38);
      const px = -0.78 + walkP * 0.22;
      presenter.group.position.set(px, 0, 0.25 - walkP * 0.04);
      presenter.setWalkVelocity(bp < 0.38 ? 0.9 : 0, 0);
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
      solsticeSnow.points.visible = true;
      solsticeSnow.update(t * 1.35);
      if (camState.subshotId === 'b04_whisper_lean') {
        presenter.group.visible = true;
        presenter.group.position.set(0.0, 0, 0.25);
        presenter.group.rotation.y = 0;
        presenter.setAct('leanIntoLens', t, camState.localProgress);
        lookTarget.set(camera.position.x, camera.position.y, camera.position.z);
        presenter.lookAt(lookTarget);
      } else {
        // Modern tactical agent ACTUALLY marches into the stone circle holding rifle cleanly!
        prisoner.group.visible = true;
        prisoner.group.position.set(-0.62, 0, -1.62);
        prisoner.group.rotation.y = 1.48;
        prisoner.setAction('idle', t);

        const enterP = Math.min(1, camState.localProgress);
        agent.group.visible = true;
        agent.group.position.set(1.95 - enterP * 1.35, 0, -1.62);
        agent.group.rotation.y = -Math.PI * 0.5;
        agent.setAction(enterP < 0.82 ? 'walk' : 'aim', t, enterP);
      }
    } else if (beatId === 'b05_eras') {
      caskMount.visible = false;
      prisoner.group.visible = true;
      prisoner.group.position.set(-0.88, 0, -1.65);
      prisoner.group.rotation.y = Math.PI * 0.5;
      // Oak branch sprouts matching wooden copy rifle cleanly right into prisoner's gripping hands!
      const sprout = Math.min(1, camState.localProgress * 3.0);
      oakCopyMount.visible = sprout > 0.05;
      oakCopyMount.scale.setScalar(0.35 + sprout * 0.50);
      prisoner.setAction(bp > 0.45 && bp < 0.58 ? 'recoilBack' : 'guardWeapon', t, camState.localProgress);

      const duelistIdx = bp < 0.35 ? 0 : bp < 0.69 ? 1 : 2;
      const activeDuelist = duelists[duelistIdx]!;
      activeDuelist.group.visible = true;
      const lungeP = camState.localProgress;
      activeDuelist.group.position.set(1.05 - Math.sin(lungeP * Math.PI) * 0.14, 0, -1.65);
      activeDuelist.group.rotation.y = -Math.PI * 0.5;
      activeDuelist.setAction(duelistIdx === 2 ? 'aim' : 'lungeStrike', t, lungeP);
    } else if (beatId === 'b06_rifle') {
      // Female presenter framed cleanly in lower-left third pointing up at horizontal oak rifle!
      presenter.group.visible = true;
      presenter.group.position.set(-0.78, 0, 0.42);
      presenter.group.rotation.y = 0.48;
      presenter.setAct('pointAtProp', t, bp);
      lookTarget.set(0.18, 1.48, -0.35);
      presenter.lookAt(lookTarget);

      miniCircle.visible = false;
      rifleCutaway.visible = true;
      dioramaFill.intensity = 4.4;
      keyLight.intensity = 2.8;
      keyLight.color.setHex(0xffe9cc);

      const xf = computeCutawayTransform(state.cutaway.progress, 0.28, 0.85);
      const sb = evaluateSoftBodySquash(t, 0.015, 3.2);
      rifleCutaway.scale.set(0.86 * sb.sx, 0.86 * sb.sy, 0.86 * sb.sz);
      // Rear half rises slightly exposing straight-facing interior; front half tilts down like an open case
      rifleLeftGroup.position.set(-0.04 * xf.eased, 0.22 * xf.eased, 0);
      rifleLeftGroup.rotation.set(0, 0, 0);
      rifleRightGroup.position.set(0.16 * xf.eased, -0.28 * xf.eased, 0);
      rifleRightGroup.rotation.set(0, 0, -0.95 * xf.eased);
      obsidianCore.visible = state.cutaway.progress > 0.08;
    } else if (beatId === 'b07_robot') {
      if (camState.subshotId === 'b07_switch_insert') {
        insertEngineer.group.visible = true;
        insertEngineer.setAction('flipSwitch', t, camState.localProgress);
        remoteCtrl.ledMat.color.setHex(Math.floor(t * 6) % 2 === 0 ? 0xff2b20 : 0x551010);
        remoteCtrl.switchMesh.rotation.x = camState.localProgress > 0.45 ? -0.45 : 0.35;
      } else {
        cctvRobot.visible = true;
        const drive = Math.min(1, (bp - 0.24) * 1.4);
        cctvRobot.position.set(0.62 - drive * 0.28, 0.0, -1.18);
        cctvRedEye.visible = Math.floor(t * 5) % 2 === 0;

        prisoner.group.visible = true;
        smashRockMount.visible = true;
        if (bp < 0.68) {
          const approach = (bp - 0.24) / 0.44;
          prisoner.group.position.set(-0.75 + approach * 0.65, 0, -1.85 + approach * 0.32);
          prisoner.group.rotation.y = 0.55;
          prisoner.setAction('walk', t);
        } else {
          // Prisoner LEAPS straight up onto the drone and swings sculpted rock DOWN into CCTV lens!
          const slamP = Math.min(1, (bp - 0.68) / 0.32);
          const leapArc = Math.sin(slamP * Math.PI) * 0.42;
          prisoner.group.position.set(0.10 + slamP * 0.16, 0.12 + leapArc, -1.52 + slamP * 0.32);
          prisoner.group.rotation.y = 0.22;
          prisoner.setAction('smash', t, slamP);
          if (slamP > 0.45) {
            smashBurst.update((slamP - 0.45) / 0.52);
          }
        }
      }
    } else if (beatId === 'b08_storm') {
      if (!isBeat8Water) {
        // Beat 8a: stageStormTrailer — jagged megalithic 12-legged construct + corrugated trailer!
        diagRain.update(t);
        stormGrit.update(t, 2.8);
        puddleRipples.update(t);
        trailerCableA.update(t);
        trailerCableB.update(t);
        lampLight.intensity = 2.4 + Math.sin(t * 14) * 0.35;
        keyLight.intensity = 0.96;
        keyLight.color.setHex(0xb4c8e4);

        const flashA = Math.max(0, 1 - Math.abs(bp - 0.24) * 24);
        const flashB = Math.max(0, 1 - Math.abs(bp - 0.52) * 22);
        lightningLight.intensity = (flashA + flashB) * 4.8;
        boltA.update(t, flashA);
        boltB.update(t, flashB);

        puddleReflector.mesh.visible = true;
        constructGroup.visible = true;
        constructGroup.position.set(0.68, 0.96 + Math.sin(t * 4) * 0.03, -2.55 + bp * 0.32);
        constructGroup.rotation.set(0, -0.62, 0);
        for (let i = 0; i < spiderLegs.length; i++) {
          const leg = spiderLegs[i]!;
          const spec = legRagdollSpecs[i]!;
          leg.hip.position.set(...spec.initialPos);
          leg.hip.rotation.set(Math.sin(t * 4.8 + leg.phase) * 0.26, 0, 0);
          leg.knee.rotation.z = leg.side * (Math.abs(Math.sin(t * 4.8 + leg.phase)) * 0.32);
        }
        engineer.group.visible = true;
        engineer.setAction('flipSwitch', t, bp);
        commander.group.visible = true;
        commander.setAction('aim', t);
      } else {
        // Beat 8b: STRICTLY stageForestCircle (ZERO trailer wall or yellow window behind prisoner!)
        caskMount.visible = false;
        floatingWater.group.visible = true;
        waterReflector.mesh.visible = true;
        floatingWater.update(t);
        for (const bl of buoyantLotuses) {
          bl.group.visible = true;
          applyBuoyancy(bl.group, bl.ox, -0.78 + bl.oz, 0.942, t, 0.022, 2.7);
        }
        prisoner.group.visible = true;
        prisoner.group.position.set(0.0, 0, -1.52);
        prisoner.group.rotation.y = 0;
        prisoner.setAction('handOverWater', t);
      }
    } else if (beatId === 'b09_echoes') {
      if (!isBeat9Echoes) {
        // Beat 9a: stageStormTrailer — Commander aims rifle cleanly at Engineer, then clean mid-wide construct collapse!
        diagRain.update(t);
        stormGrit.update(t, 2.4);
        puddleRipples.update(t);
        trailerCableA.update(t);
        trailerCableB.update(t);
        puddleReflector.mesh.visible = true;
        lampLight.intensity = 1.9 + Math.sin(t * 9) * 0.25;
        keyLight.intensity = 0.92;
        keyLight.color.setHex(0xb4c8e4);

        engineer.group.visible = bp < 0.28;
        engineer.group.position.set(0.45, 0, -0.82);
        engineer.group.rotation.y = -1.25;
        engineer.setAction('recoilBack', t, Math.min(1, bp / 0.28));

        commander.group.visible = true;
        commander.group.position.set(-1.35, 0, -0.15);
        commander.group.rotation.y = 1.25;
        commander.setAction(bp > 0.12 && bp < 0.20 ? 'recoilBack' : 'aim', t, Math.max(0, (bp - 0.12) / 0.08));

        constructGroup.visible = true;
        const collapseSec = Math.max(0, (bp - 0.24) * 3.0);
        if (collapseSec <= 0) {
          constructGroup.position.set(0.68, 0.96, -2.55);
          constructGroup.rotation.set(0, -0.62, 0);
        } else {
          // Clamped mid-wide collapse onto mud (ZERO grey pipes clipping the lens!)
          applySemiRagdoll(constructGroup, spiderRagdollSpec, collapseSec, 0.42);
          for (let i = 0; i < spiderLegs.length; i++) {
            applySemiRagdoll(spiderLegs[i]!.hip, legRagdollSpecs[i]!, collapseSec, -0.05);
          }
        }
      } else {
        // Beat 9b: STRICTLY stageForestCircle (ZERO construct wreckage, ZERO trailer, ZERO floating rifle!)
        const echoP = (bp - 0.46) / 0.54;
        prisoner.group.visible = true;
        if (echoP < 0.62) {
          const sinkP = echoP / 0.62;
          prisoner.group.position.set(-0.48, 0, -1.78);
          prisoner.group.rotation.y = 0.25;
          prisoner.setAction('sinkIntoSoil', t, sinkP);
          if (sinkP > 0.08 && sinkP < 0.92) {
            sinkBurst.update(sinkP);
          }
        } else {
          // Re-emerges cleanly over central iron-hooped soil cask!
          const riseP = (echoP - 0.62) / 0.38;
          prisoner.group.position.set(CASK_POS.x, 0.18 + riseP * 0.46, CASK_POS.z);
          prisoner.group.rotation.y = 0;
          prisoner.setAction('idle', t);
        }
        for (let i = 0; i < ghostEchoes.length; i++) {
          const g = ghostEchoes[i]!;
          g.group.visible = true;
          g.group.position.set(-0.32 + i * 0.34, Math.max(0, echoP * 0.18) - i * 0.08, -1.95 - i * 0.28);
          g.setAction('ghostEcho', t - i * 0.28);
        }
      }
    } else if (beatId === 'b10_dice_loop') {
      if (camState.subshotId === 'b10_dice_pov') {
        diceHolder.visible = true;
        const rollP = Math.min(1, bp / 0.65);
        const tumble = 1 - Math.pow(1 - rollP, 3);
        diceDieA.rotation.set(tumble * Math.PI * 3.0, tumble * Math.PI * 2.2, tumble * Math.PI * 1.1);
        diceDieB.rotation.set(tumble * Math.PI * 2.4, -tumble * Math.PI * 3.1, tumble * Math.PI * 0.8);
        diceDieA.position.y = Math.abs(Math.sin(rollP * Math.PI * 3)) * 0.14 * (1 - rollP);
        diceDieB.position.y = Math.abs(Math.cos(rollP * Math.PI * 2.5)) * 0.12 * (1 - rollP);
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
        prisoner.group.position.set(SITTING_ROCK_POS.x, 0.14, SITTING_ROCK_POS.z);
        prisoner.group.rotation.y = 2.45;
        prisoner.setAction('sitByFire', 0);
        applyDirectedCamera(camera, evaluateCameraShot([INTRO_LOOP_SHOT], 0, 0, false));
        lookTarget.set(camera.position.x, camera.position.y, camera.position.z);
        presenter.lookAt(lookTarget);
      }
    }

    // Project safe-area clamped 3D callouts on horizontal rifle cutaway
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
    builtTrailer.windowSpill.dispose();
    crows.dispose();
    forestMotes.dispose();
    solsticeSnow.dispose();
    yearSpriteOld.dispose();
    yearSpriteNow.dispose();
    barrier.dispose();
    smashBurst.dispose();
    barrierBurst.dispose();
    sinkBurst.dispose();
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
