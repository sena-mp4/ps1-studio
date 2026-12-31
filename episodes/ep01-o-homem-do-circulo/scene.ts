import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { createPresenterV2 } from '../../src/actors/presenterV2.ts';
import { createPs1Npc, type Ps1NpcRig } from '../../src/actors/ps1Npc.ts';
import {
  createOakBarkTexture,
  createRustedMetalTexture,
  createSandstoneMossTexture,
  createWetMudTexture,
  createWoodPlankTexture,
} from '../../src/engine/canvasTextures.ts';
import {
  createBarrierGridCylinder,
  createCrowFlock,
  createDriftingMotes,
  createFloatingWaterMirror,
  createMonumentalYearSprite,
  createPixelBurst,
  createPixelRainSheet,
} from '../../src/engine/pixelFx.ts';
import { createPs1Material } from '../../src/engine/ps1Materials.ts';
import type { ColorGradePreset } from '../../src/engine/ps1Renderer.ts';
import {
  activateStage,
  applyCameraShot,
  interpolateCameraShot,
  type CameraShot,
  type StageDescriptor,
} from '../../src/engine/storyboard.ts';
import type { TimelineFrameState } from '../../src/engine/timeline.ts';
import type { EpisodeSceneController } from '../../src/main.ts';
import { clampCalloutPosition, computeCutawayTransform, type ProjectedCallout } from '../../src/props/cutawayProp.ts';

// Exact canonical loop shot used for BOTH t=0.0 and final loop-outro frames
const INTRO_LOOP_SHOT: CameraShot = { pos: [0.0, 1.56, 3.05], look: [0.0, 1.16, 0.0], fov: 44 };

function createDeadTree(
  barkMat: THREE.Material,
  seed: number,
  height = 4.2,
): THREE.Group {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.22, height, 5),
    barkMat,
  );
  trunk.position.y = height * 0.5;
  trunk.rotation.z = Math.sin(seed) * 0.08;
  trunk.castShadow = true;
  g.add(trunk);

  for (let i = 0; i < 4; i++) {
    const h = height * (0.45 + i * 0.13);
    const len = 1.2 + (i % 2) * 0.65;
    const br = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.065, len, 4), barkMat);
    const yaw = seed * 1.7 + i * 1.65;
    br.position.set(Math.cos(yaw) * 0.35, h, Math.sin(yaw) * 0.35);
    br.rotation.set(Math.sin(yaw) * 0.85, 0, Math.cos(yaw) * 0.85);
    g.add(br);
  }
  return g;
}

function createStarfield(count = 140): THREE.Points {
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const a = (i * 2.39996) % (Math.PI * 2);
    const r = 8 + (i % 7) * 1.4;
    positions[i * 3] = Math.cos(a) * r;
    positions[i * 3 + 1] = -2 + ((i * 1.73) % 10);
    positions[i * 3 + 2] = -6 - ((i * 0.91) % 12);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.PointsMaterial({ color: 0xe6ecff, size: 0.085, sizeAttenuation: true });
  return new THREE.Points(geo, mat);
}

/** Builds 12 articulated deer-like stone legs arranged radially around the spider construct. */
function buildTwelveStoneLegs(mat: THREE.Material): Array<{ hip: THREE.Group; knee: THREE.Group; phase: number; side: number }> {
  const legs: Array<{ hip: THREE.Group; knee: THREE.Group; phase: number; side: number }> = [];
  const upperGeo = new THREE.BoxGeometry(0.11, 0.88, 0.11);
  const lowerGeo = new THREE.BoxGeometry(0.075, 1.02, 0.075);

  for (let i = 0; i < 6; i++) {
    for (const side of [-1, 1]) {
      const zOff = -0.45 + i * 0.18;
      const hip = new THREE.Group();
      hip.position.set(side * 0.56, 0.05, zOff);

      const upper = new THREE.Mesh(upperGeo, mat);
      upper.position.set(side * 0.24, 0.22, 0);
      upper.rotation.z = side * -0.95;
      upper.castShadow = true;
      hip.add(upper);

      const knee = new THREE.Group();
      knee.position.set(side * 0.52, 0.42, 0);
      hip.add(knee);

      const lower = new THREE.Mesh(lowerGeo, mat);
      lower.position.set(side * 0.18, -0.5, 0);
      lower.rotation.z = side * 0.34;
      lower.castShadow = true;
      knee.add(lower);

      legs.push({ hip, knee, phase: i * 0.85 + (side < 0 ? Math.PI : 0), side });
    }
  }
  return legs;
}

export function createScene(viewWidth = 270, viewHeight = 480): EpisodeSceneController {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x5d5e4c);
  const fog = new THREE.FogExp2(0x5d5e4c, 0.095);
  scene.fog = fog;

  const camera = new THREE.PerspectiveCamera(44, viewWidth / viewHeight, 0.1, 80);
  camera.position.set(...INTRO_LOOP_SHOT.pos);
  camera.lookAt(...INTRO_LOOP_SHOT.look);

  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  // Shared lighting (key + hemisphere + storm lightning flash)
  const hemi = new THREE.HemisphereLight(0xd2d4c0, 0x26241f, 0.95);
  scene.add(hemi);
  const keyLight = new THREE.DirectionalLight(0xfff1d4, 1.55);
  keyLight.position.set(4, 7.5, 5);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(512, 512);
  keyLight.shadow.camera.near = 0.5;
  keyLight.shadow.camera.far = 28;
  keyLight.shadow.camera.left = -8;
  keyLight.shadow.camera.right = 8;
  keyLight.shadow.camera.top = 8;
  keyLight.shadow.camera.bottom = -8;
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(0x889ec4, 0.65);
  rimLight.position.set(-4, 4, -5);
  scene.add(rimLight);

  const lightningLight = new THREE.DirectionalLight(0xeef6ff, 0);
  lightningLight.position.set(-2, 10, 4);
  scene.add(lightningLight);

  const lampLight = new THREE.PointLight(0xffb347, 0, 7);
  lampLight.position.set(-1.3, 1.8, -1.6);
  scene.add(lampLight);

  const dioramaFill = new THREE.PointLight(0xffe7c2, 0, 9);
  dioramaFill.position.set(0.3, 2.0, 2.2);
  scene.add(dioramaFill);

  // Gritty PS1 pixel textures
  const sepiaMudTex = track(createWetMudTexture('sepia', 8));
  const stormMudTex = track(createWetMudTexture('storm', 8));
  const sandstoneTex = track(createSandstoneMossTexture());
  const barkTex = track(createOakBarkTexture('#3d2b1e'));
  const rustTex = track(createRustedMetalTexture());
  const plankTex = track(createWoodPlankTexture('#5c452d'));

  const sepiaGroundMat = track(createPs1Material({ map: sepiaMudTex }));
  const stormGroundMat = track(createPs1Material({ map: stormMudTex }));
  const stoneMat = track(createPs1Material({ map: sandstoneTex }));
  const barkMat = track(createPs1Material({ map: barkTex }));
  const rustMat = track(createPs1Material({ map: rustTex }));
  const plankMat = track(createPs1Material({ map: plankTex }));
  const obsidianMat = track(createPs1Material({ color: 0x1e2438, emissive: 0x2a3558, emissiveIntensity: 0.65 }));
  const rifleWoodMat = track(createPs1Material({ map: barkTex, color: 0xe8bc8c, emissive: 0x5c3718, emissiveIntensity: 0.62 }));
  const boneMat = track(createPs1Material({ color: 0xd8ceb4, emissive: 0x221d14, emissiveIntensity: 0.15 }));
  const spiderStoneMat = track(createPs1Material({ color: 0x565c5e, emissive: 0x0b0e12, emissiveIntensity: 0.2 }));

  // Hero female presenter (shared across forest-fog intro/outro & diorama)
  const presenter = createPresenterV2();
  scene.add(presenter.group);

  // =========================================================================
  // STAGE 1: RE4 Sickly Fog Forest & 500m Stone Circle
  // =========================================================================
  const forestRoot = new THREE.Group();
  scene.add(forestRoot);

  const forestFloor = new THREE.Mesh(
    track(new THREE.PlaneGeometry(34, 34, 18, 18)),
    sepiaGroundMat,
  );
  forestFloor.rotation.x = -Math.PI * 0.5;
  forestFloor.receiveShadow = true;
  // Subtle uneven mud displacement
  const fp = forestFloor.geometry.getAttribute('position');
  for (let i = 0; i < fp.count; i++) {
    const x = fp.getX(i);
    const y = fp.getY(i);
    const dist = Math.hypot(x, y);
    if (dist > 3.2) {
      fp.setZ(i, Math.sin(x * 0.55) * Math.cos(y * 0.45) * 0.24);
    }
  }
  forestFloor.geometry.computeVertexNormals();
  forestRoot.add(forestFloor);

  // Central wooden soil cask
  const soilCask = new THREE.Mesh(track(new THREE.CylinderGeometry(0.46, 0.52, 0.62, 7)), plankMat);
  soilCask.position.set(0, 0.31, -2.1);
  soilCask.castShadow = true;
  soilCask.receiveShadow = true;
  forestRoot.add(soilCask);

  // Subtle campfire glow beside cask
  const fireCore = new THREE.Mesh(
    track(new THREE.ConeGeometry(0.18, 0.34, 5)),
    track(new THREE.MeshBasicMaterial({ color: 0xffa633 })),
  );
  fireCore.position.set(1.05, 0.16, -2.4);
  forestRoot.add(fireCore);

  // Dead leafless trees around perimeter
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + 0.22;
    const r = 6.2 + (i % 3) * 1.6;
    const tree = createDeadTree(barkMat, i * 1.9, 4.0 + (i % 3) * 1.1);
    tree.position.set(Math.cos(a) * r, 0, Math.sin(a) * r - 1.5);
    forestRoot.add(tree);
  }

  // Ring of Sculta sandstone menhirs (filled with loaded GLB in async ready)
  const menhirRingGroup = new THREE.Group();
  menhirRingGroup.position.set(0, 0, -2.1);
  forestRoot.add(menhirRingGroup);

  const crows = createCrowFlock(2);
  forestRoot.add(crows.group);
  const forestMotes = createDriftingMotes(64, 0xd8d2b8);
  forestRoot.add(forestMotes.points);

  // Giant misty monumental year sprites towering behind the fog
  const yearSpriteOld = createMonumentalYearSprite('2500 a.C.', '#d7d1ba', 0.34);
  yearSpriteOld.sprite.position.set(0, 3.3, -9.0);
  forestRoot.add(yearSpriteOld.sprite);
  const yearSpriteNow = createMonumentalYearSprite('HOJE', '#f4c542', 0.38);
  yearSpriteNow.sprite.position.set(0, 3.5, -8.5);
  yearSpriteNow.sprite.visible = false;
  forestRoot.add(yearSpriteNow.sprite);

  // NPC cast inside Stage 1
  const prisoner = createPs1Npc('prisoner');
  prisoner.group.position.set(-0.35, 0, -2.1);
  forestRoot.add(prisoner.group);

  const gaul = createPs1Npc('gaul-spearman');
  const knight = createPs1Npc('medieval-knight');
  const agent = createPs1Npc('modern-agent');
  const duelists: Ps1NpcRig[] = [gaul, knight, agent];
  for (const d of duelists) {
    d.group.position.set(1.45, 0, -1.8);
    d.group.rotation.y = -1.3;
    d.group.visible = false;
    forestRoot.add(d.group);
  }

  // Remote-controlled drone robot in Beat 7 (CCTV)
  const cctvRobot = new THREE.Group();
  cctvRobot.position.set(0.35, 0.25, -1.25);
  const chassis = new THREE.Mesh(track(new THREE.BoxGeometry(0.62, 0.24, 0.72)), rustMat);
  const turret = new THREE.Mesh(track(new THREE.BoxGeometry(0.36, 0.22, 0.38)), spiderStoneMat);
  turret.position.set(0, 0.22, 0);
  const camEye = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.14, 0.1, 0.1)),
    track(new THREE.MeshBasicMaterial({ color: 0xff3b30 })),
  );
  camEye.position.set(0, 0.24, 0.22);
  cctvRobot.add(chassis, turret, camEye);
  cctvRobot.visible = false;
  forestRoot.add(cctvRobot);

  const smashBurst = createPixelBurst(0xffffff, 24, 777, 1.35);
  smashBurst.group.position.set(0.35, 0.45, -1.15);
  forestRoot.add(smashBurst.group);

  // Bone dice close-up pedestal for Beat 10
  const diceHolder = new THREE.Group();
  diceHolder.position.set(0, 0.85, -0.5);
  diceHolder.visible = false;
  forestRoot.add(diceHolder);

  // =========================================================================
  // STAGE 2: Dark Starry Diorama Stage
  // =========================================================================
  const dioramaRoot = new THREE.Group();
  dioramaRoot.visible = false;
  scene.add(dioramaRoot);

  const stars = createStarfield(160);
  dioramaRoot.add(stars);

  // Subtle dark slate disc floor under diorama
  const dioFloor = new THREE.Mesh(
    track(new THREE.CylinderGeometry(3.2, 3.4, 0.16, 18)),
    track(createPs1Material({ color: 0x151a2e })),
  );
  dioFloor.position.set(0, -0.08, 0);
  dioramaRoot.add(dioFloor);

  // (a) Miniature 500m Stone-Circle Diorama + glowing barrier grid
  const miniCircle = new THREE.Group();
  miniCircle.position.set(0.55, 0.92, -0.25);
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

  const barrierBurst = createPixelBurst(0xf4c542, 18, 303, 0.55);
  miniCircle.add(barrierBurst.group);

  // (b) Sculta wooden oak rifle cutaway assembly
  const rifleCutaway = new THREE.Group();
  rifleCutaway.position.set(0.22, 1.38, 0.12);
  rifleCutaway.rotation.y = 0.08;
  rifleCutaway.visible = false;
  dioramaRoot.add(rifleCutaway);

  const rifleLeftGroup = new THREE.Group();
  const rifleRightGroup = new THREE.Group();
  const obsidianCore = new THREE.Group();
  rifleCutaway.add(rifleLeftGroup, rifleRightGroup, obsidianCore);

  // Embedded obsidian thorn shards revealed inside solid boreless wood
  const shardGeo = track(new THREE.ConeGeometry(0.045, 0.24, 4));
  for (let i = 0; i < 6; i++) {
    const s = new THREE.Mesh(shardGeo, obsidianMat);
    s.position.set(0, -0.05 + (i % 3) * 0.06, -0.2 + i * 0.12);
    s.rotation.set(Math.PI * 0.48 + (i % 2) * 0.4, 0, i * 0.8);
    obsidianCore.add(s);
  }

  // =========================================================================
  // STAGE 3: Stormy Night Trailer, Rain, Lightning & 12-Legged Construct
  // =========================================================================
  const stormRoot = new THREE.Group();
  stormRoot.visible = false;
  scene.add(stormRoot);

  const stormFloor = new THREE.Mesh(track(new THREE.PlaneGeometry(34, 34)), stormGroundMat);
  stormFloor.rotation.x = -Math.PI * 0.5;
  stormFloor.receiveShadow = true;
  stormRoot.add(stormFloor);

  // Weathered research trailer + flickering warm amber lamp
  const trailer = new THREE.Group();
  trailer.position.set(-1.55, 0, -2.5);
  const tBody = new THREE.Mesh(track(new THREE.BoxGeometry(2.1, 1.65, 3.2)), rustMat);
  tBody.position.y = 1.05;
  tBody.castShadow = true;
  trailer.add(tBody);
  const tWindow = new THREE.Mesh(
    track(new THREE.PlaneGeometry(0.62, 0.42)),
    track(new THREE.MeshBasicMaterial({ color: 0xffb347 })),
  );
  tWindow.position.set(1.06, 1.25, 0.55);
  tWindow.rotation.y = Math.PI * 0.5;
  trailer.add(tWindow);
  stormRoot.add(trailer);

  // Crooked wooden stakes in mud
  const stakeGeo = track(new THREE.CylinderGeometry(0.03, 0.055, 1.1, 4));
  for (let i = 0; i < 6; i++) {
    const st = new THREE.Mesh(stakeGeo, barkMat);
    st.position.set(-0.2 + i * 0.72, 0.48, -0.7 - (i % 2) * 1.1);
    st.rotation.z = (i % 2 === 0 ? 1 : -1) * 0.14;
    stormRoot.add(st);
  }

  // Storm rain sheets
  const rain = createPixelRainSheet(150, 9, 7, 9);
  stormRoot.add(rain.group);

  // 12-legged stone-and-branch spider robot construct
  const constructGroup = new THREE.Group();
  constructGroup.position.set(0.65, 0.92, -2.35);
  stormRoot.add(constructGroup);
  const spiderBodyGroup = new THREE.Group();
  constructGroup.add(spiderBodyGroup);
  const spiderLegs = buildTwelveStoneLegs(spiderStoneMat);
  for (const leg of spiderLegs) {
    constructGroup.add(leg.hip);
  }

  // Floating square of shimmering water + orbiting pixel bees (Act 2 cut)
  const floatingWater = createFloatingWaterMirror(1.55);
  floatingWater.group.position.set(0.0, 0.88, -0.8);
  floatingWater.group.visible = false;
  stormRoot.add(floatingWater.group);

  // Storm NPCs (engineer, commander, prisoner + 3 fading ghost echoes!)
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

  // Load all 5 Sculta .glb hero assets asynchronously via ready promise
  const loader = new GLTFLoader();
  const ready = Promise.all([
    loader.loadAsync('/models/menhir-stone.glb'),
    loader.loadAsync('/models/wooden-rifle-left.glb'),
    loader.loadAsync('/models/wooden-rifle-right.glb'),
    loader.loadAsync('/models/stone-spider-robot.glb'),
    loader.loadAsync('/models/bone-dice.glb'),
  ])
    .then(([menhirGltf, rifleLGltf, rifleRGltf, spiderGltf, diceGltf]) => {
      // Populate 9 sandstone menhirs around the 500m stone circle (leave open +Z camera sightline!)
      const menhirTemplate = menhirGltf.scene;
      menhirTemplate.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.material = stoneMat;
          o.castShadow = true;
          o.receiveShadow = true;
          track(o.geometry);
        }
      });
      for (let i = 0; i < 8; i++) {
        // Arc spanning back/sides cleanly (skip front camera corridor near +Z)
        const a = Math.PI * 0.72 + (i / 7) * Math.PI * 1.56;
        const r = 4.6;
        const clone = menhirTemplate.clone(true);
        clone.position.set(Math.cos(a) * r, -0.05, Math.sin(a) * r);
        clone.rotation.y = -a + Math.PI * 0.5;
        clone.scale.set(0.85 + (i % 3) * 0.12, 0.8 + (i % 2) * 0.22, 0.85);
        menhirRingGroup.add(clone);
      }

      // Mount rifle cutaway halves (bright oak texture + outward inspection alignment)
      for (const [gltf, target] of [
        [rifleLGltf, rifleLeftGroup],
        [rifleRGltf, rifleRightGroup],
      ] as const) {
        gltf.scene.traverse((o) => {
          if (o instanceof THREE.Mesh) {
            o.material = rifleWoodMat;
            o.castShadow = true;
            track(o.geometry);
          }
        });
        gltf.scene.rotation.y = Math.PI * 0.5;
        gltf.scene.scale.setScalar(0.82);
        target.add(gltf.scene);
      }

      // Mount stone-and-branch spider robot body
      spiderGltf.scene.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          const isWood = o.name.toLowerCase().includes('wood');
          o.material = isWood ? barkMat : spiderStoneMat;
          o.castShadow = true;
          track(o.geometry);
        }
      });
      spiderGltf.scene.scale.setScalar(1.18);
      spiderBodyGroup.add(spiderGltf.scene);

      // Mount carved ancient bone dice
      diceGltf.scene.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.material = boneMat;
          o.castShadow = true;
          track(o.geometry);
        }
      });
      diceGltf.scene.scale.setScalar(1.85);
      diceHolder.add(diceGltf.scene);
    })
    .catch((err) => {
      console.warn('[ep01] GLB load warning:', err);
    });

  const stages: StageDescriptor[] = [
    { id: 'forest-fog', root: forestRoot, backgroundHex: 0x5c5d49, fogColorHex: 0x5c5d49, fogDensity: 0.085 },
    { id: 'diorama', root: dioramaRoot, backgroundHex: 0x090d1b, fogColorHex: 0x090d1b, fogDensity: 0.032 },
    { id: 'storm-night', root: stormRoot, backgroundHex: 0x161f2b, fogColorHex: 0x161f2b, fogDensity: 0.072 },
  ];

  const lookTarget = new THREE.Vector3(0, 1.5, 3);
  const labelWorld = new THREE.Vector3();

  const getPostEffects = (state: TimelineFrameState): { grade: ColorGradePreset; glitch: number } => {
    const grade: ColorGradePreset =
      state.stage === 'diorama'
        ? 'starry-diorama'
        : state.stage === 'storm-night'
          ? 're4-storm'
          : 're4-sepia';
    const glitch =
      state.overlay === 'cctv' && state.beatProgress > 0.78
        ? Math.min(1, (state.beatProgress - 0.78) * 4.2)
        : 0;
    return { grade, glitch };
  };

  const update = (state: TimelineFrameState): ProjectedCallout[] => {
    const t = state.timeSec;
    const bp = state.beatProgress;
    const beatId = state.beat.id;

    activateStage(scene, fog, stages, state.stage === 'studio' ? 'forest-fog' : state.stage);

    // Default visibility resets
    presenter.group.visible = false;
    duelists.forEach((d) => (d.group.visible = false));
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
    keyLight.intensity = 1.55;
    keyLight.color.setHex(0xfff1d4);

    // Presenter animation state
    presenter.setPose(state.activePose, state.poseBlend, state.previousPose, t);
    presenter.setMouthOpen(state.mouthOpen);

    // -----------------------------------------------------------------
    // BEAT-BY-BEAT 3-STAGE STORYBOARD DIRECTOR
    // -----------------------------------------------------------------
    if (beatId === 'b01_hook') {
      presenter.group.visible = true;
      presenter.group.position.set(0.0, 0, 0.25);
      presenter.group.rotation.y = 0;
      prisoner.group.visible = true;
      prisoner.group.position.set(-0.78, 0, -2.55);
      prisoner.setAction('idle', t);
      crows.update(t);
      forestMotes.update(t);
      applyCameraShot(camera, INTRO_LOOP_SHOT, t, 0.015);
      lookTarget.set(camera.position.x, camera.position.y - 0.1, camera.position.z);
      presenter.lookAt(lookTarget);
    } else if (beatId === 'b02_ring') {
      prisoner.group.visible = true;
      prisoner.group.position.set(-0.82, 0, -1.65);
      prisoner.setAction('walk', t);
      crows.update(t);
      forestMotes.update(t);
      const shot = interpolateCameraShot(
        { pos: [3.6, 4.1, 4.4], look: [0.0, 0.85, -2.1], fov: 48 },
        { pos: [0.95, 1.52, 0.7], look: [-0.5, 1.12, -1.85], fov: 44 },
        bp,
      );
      applyCameraShot(camera, shot, t, 0.02);
    } else if (beatId === 'b03_barrier') {
      presenter.group.visible = true;
      presenter.group.position.set(-0.72, 0, 0.15);
      presenter.group.rotation.y = 0.28;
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
      miniPrisoner.setAction('walk', t);
      const zapPulse = bp > 0.62 && bp < 0.86 ? 1.0 - (bp - 0.62) / 0.24 : 0;
      barrier.update(t, zapPulse);
      if (bp > 0.66) {
        barrierBurst.group.position.copy(miniPrisoner.group.position);
        barrierBurst.update((bp - 0.66) / 0.28);
      }

      const shot = interpolateCameraShot(
        { pos: [-0.3, 1.5, 4.45], look: [-0.15, 1.08, -0.1], fov: 48 },
        { pos: [-0.15, 1.55, 3.95], look: [-0.08, 1.05, -0.18], fov: 48 },
        bp,
      );
      applyCameraShot(camera, shot, t, 0.014);
      lookTarget.set(camera.position.x, camera.position.y, camera.position.z);
      presenter.lookAt(lookTarget);
    } else if (beatId === 'b04_truce') {
      prisoner.group.visible = true;
      prisoner.group.position.set(-0.78, 0, -1.75);
      prisoner.setAction('idle', t);
      crows.update(t);
      forestMotes.update(t);
      const shot = interpolateCameraShot(
        { pos: [-2.4, 0.92, 1.65], look: [-0.35, 1.25, -2.0], fov: 50 },
        { pos: [0.45, 1.38, 1.3], look: [-0.55, 1.18, -1.85], fov: 44 },
        bp,
      );
      applyCameraShot(camera, shot, t, 0.022);
    } else if (beatId === 'b05_eras') {
      prisoner.group.visible = true;
      prisoner.group.position.set(-0.62, 0, -2.0);
      prisoner.group.rotation.y = 0.85;
      prisoner.setAction('idle', t);
      yearSpriteNow.sprite.visible = bp > 0.66;
      yearSpriteOld.sprite.visible = bp <= 0.66;
      crows.update(t);
      forestMotes.update(t);

      // Swap historical duelist NPC matching era odometer progression facing prisoner
      const duelistIdx = bp < 0.36 ? 0 : bp < 0.7 ? 1 : 2;
      const activeDuelist = duelists[duelistIdx]!;
      activeDuelist.group.visible = true;
      activeDuelist.group.position.set(0.62, 0, -1.9);
      activeDuelist.group.rotation.y = -0.95;
      activeDuelist.setAction('aim', t);

      const shot = interpolateCameraShot(
        { pos: [0.0, 1.48, 2.75], look: [0.0, 1.15, -1.95], fov: 46 },
        { pos: [-0.08, 1.44, 2.15], look: [0.0, 1.12, -1.95], fov: 46 },
        bp,
      );
      applyCameraShot(camera, shot, t, 0.018);
    } else if (beatId === 'b06_rifle') {
      presenter.group.visible = false;
      miniCircle.visible = false;
      rifleCutaway.visible = true;
      rifleCutaway.position.set(0.0, 1.32, 0.0);
      rifleCutaway.rotation.y = 0.04;
      dioramaFill.intensity = 3.2;
      keyLight.intensity = 2.4;
      keyLight.color.setHex(0xffe9cc);

      const xf = computeCutawayTransform(state.cutaway.progress, 0.24, 0.24);
      rifleLeftGroup.position.x = xf.leftX;
      rifleRightGroup.position.x = xf.rightX;
      rifleLeftGroup.rotation.y = xf.leftRotY;
      rifleRightGroup.rotation.y = xf.rightRotY;
      obsidianCore.visible = state.cutaway.progress > 0.12;
      obsidianCore.scale.setScalar(0.6 + xf.eased * 0.7);

      const shot = interpolateCameraShot(
        { pos: [0.0, 1.46, 2.85], look: [0.0, 1.32, 0.0], fov: 46 },
        { pos: [0.0, 1.44, 2.45], look: [0.0, 1.32, 0.0], fov: 44 },
        bp,
      );
      applyCameraShot(camera, shot, t, 0.01);
    } else if (beatId === 'b07_robot') {
      cctvRobot.visible = true;
      cctvRobot.position.x = 1.0 - Math.min(1, bp * 1.45) * 0.65;
      prisoner.group.visible = true;
      prisoner.group.position.set(-0.42, 0, -1.65);
      prisoner.group.rotation.y = 0.45;
      prisoner.setAction(bp > 0.56 ? 'smash' : 'idle', t, Math.max(0, (bp - 0.56) / 0.35));
      crows.update(t);
      forestMotes.update(t);
      if (bp > 0.72) {
        smashBurst.update((bp - 0.72) / 0.26);
      }
      const shot = interpolateCameraShot(
        { pos: [0.1, 1.38, 1.95], look: [0.0, 0.88, -1.45], fov: 50 },
        { pos: [0.15, 1.25, 1.45], look: [0.0, 0.86, -1.5], fov: 48 },
        bp,
      );
      applyCameraShot(camera, shot, t, 0.025);
    } else if (beatId === 'b08_storm') {
      rain.update(t);
      lampLight.intensity = 2.6 + Math.sin(t * 14) * 0.45;
      keyLight.intensity = 0.9;
      keyLight.color.setHex(0xb4c8e4);

      const flashA = Math.max(0, 1 - Math.abs(bp - 0.16) * 24);
      const flashB = Math.max(0, 1 - Math.abs(bp - 0.58) * 22);
      lightningLight.intensity = (flashA + flashB) * 4.8;

      const showWaterCut = bp > 0.68;
      constructGroup.visible = !showWaterCut;
      engineer.group.visible = !showWaterCut;
      commander.group.visible = !showWaterCut;
      floatingWater.group.visible = showWaterCut;
      stormPrisoner.group.visible = showWaterCut;

      if (!showWaterCut) {
        constructGroup.position.set(0.55, 0.92 + Math.sin(t * 4) * 0.04, -2.15 + bp * 0.45);
        constructGroup.rotation.y = -0.52;
        for (const leg of spiderLegs) {
          const swing = Math.sin(t * 5.0 + leg.phase) * 0.28;
          leg.hip.rotation.x = swing;
          leg.knee.rotation.z = leg.side * (Math.abs(swing) * 0.35);
        }
        engineer.setAction('idle', t);
        commander.setAction('aim', t);

        const shot = interpolateCameraShot(
          { pos: [0.9, 1.72, 2.95], look: [0.15, 1.08, -2.0], fov: 48 },
          { pos: [1.55, 1.62, 1.8], look: [0.2, 1.06, -1.9], fov: 46 },
          Math.min(1, bp / 0.68),
        );
        applyCameraShot(camera, shot, t, 0.025);
      } else {
        floatingWater.update(t);
        stormPrisoner.group.position.set(0.0, 0, -1.6);
        stormPrisoner.setAction('idle', t);
        applyCameraShot(camera, { pos: [0.45, 1.72, 1.65], look: [0.0, 1.0, -1.2], fov: 46 }, t, 0.018);
      }
    } else if (beatId === 'b09_echoes') {
      rain.update(t);
      lampLight.intensity = 2.0 + Math.sin(t * 9) * 0.3;
      keyLight.intensity = 0.85;
      keyLight.color.setHex(0xb4c8e4);
      constructGroup.visible = bp < 0.45;
      if (constructGroup.visible) {
        constructGroup.position.set(0.65, 0.9 - Math.max(0, bp - 0.22) * 2.2, -2.2);
      }
      floatingWater.group.visible = false;
      engineer.group.visible = bp < 0.34;
      commander.group.visible = true;
      commander.setAction('aim', t);

      stormPrisoner.group.visible = true;
      stormPrisoner.group.position.set(0.2, 0, -1.55);
      const sinkP = bp > 0.42 ? Math.min(1, (bp - 0.42) / 0.45) : 0;
      stormPrisoner.setAction('sinkIntoSoil', t, sinkP);
      if (sinkP > 0.08 && sinkP < 0.92) {
        sinkBurst.group.position.set(0.2, 0.55, -1.55);
        sinkBurst.update(sinkP);
      }
      for (let i = 0; i < ghostEchoes.length; i++) {
        const g = ghostEchoes[i]!;
        g.group.visible = bp > 0.46;
        g.group.position.set(0.1 + i * 0.3, Math.max(0, (bp - 0.5) * 0.35) - i * 0.14, -1.75 - i * 0.38);
        g.setAction('ghostEcho', t - i * 0.28);
      }

      const shot = interpolateCameraShot(
        { pos: [0.35, 1.55, 2.05], look: [0.1, 1.05, -1.5], fov: 48 },
        { pos: [0.35, 1.48, 1.45], look: [0.18, 0.92, -1.65], fov: 46 },
        bp,
      );
      applyCameraShot(camera, shot, t, 0.02);
    } else if (beatId === 'b10_dice_loop') {
      crows.update(t);
      forestMotes.update(t);
      if (bp < 0.78) {
        diceHolder.visible = bp > 0.42;
        diceHolder.rotation.set(t * 1.4, t * 2.1, t * 0.8);
        yearSpriteNow.sprite.visible = bp < 0.45;
        const shot =
          bp < 0.45
            ? { pos: [0.0, 1.8, 3.8] as [number, number, number], look: [0.0, 1.5, -2.5] as [number, number, number], fov: 50 }
            : { pos: [0.0, 1.15, 1.45] as [number, number, number], look: [0.0, 0.85, -0.5] as [number, number, number], fov: 44 };
        applyCameraShot(camera, shot, t, 0.014);
      } else {
        // TRUE SEAMLESS LOOP: exact match of t=0.0 framing, presenter pose, position, lighting & fog!
        presenter.group.visible = true;
        presenter.group.position.set(0.0, 0, 0.25);
        presenter.group.rotation.y = 0;
        presenter.setPose('explain', 1, 'explain', t);
        prisoner.group.visible = true;
        prisoner.group.position.set(-0.78, 0, -2.55);
        prisoner.setAction('idle', t);
        applyCameraShot(camera, INTRO_LOOP_SHOT, 0, 0);
        lookTarget.set(camera.position.x, camera.position.y - 0.1, camera.position.z);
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
    miniPrisoner.dispose();
    stormPrisoner.dispose();
    engineer.dispose();
    commander.dispose();
    duelists.forEach((d) => d.dispose());
    ghostEchoes.forEach((g) => g.dispose());
    crows.dispose();
    forestMotes.dispose();
    yearSpriteOld.dispose();
    yearSpriteNow.dispose();
    barrier.dispose();
    smashBurst.dispose();
    barrierBurst.dispose();
    sinkBurst.dispose();
    rain.dispose();
    floatingWater.dispose();
    for (const d of disposables) d.dispose();
  };

  return { scene, camera, ready, getPostEffects, update, dispose };
}
