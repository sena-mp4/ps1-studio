import * as THREE from 'three';
import { createPlaceholderPresenter } from '../../src/actors/placeholderPresenter.ts';
import { createCheckerFloorTexture, createSkyBackdropTexture } from '../../src/engine/canvasTextures.ts';
import { createPs1Material } from '../../src/engine/ps1Materials.ts';
import type { CameraPreset, TimelineFrameState } from '../../src/engine/timeline.ts';
import { createCutawayPlanetProp } from '../../src/props/cutawayProp.ts';

export interface EpisodeSceneController {
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  update(state: TimelineFrameState): Array<{ id: string; text: string; x: number; y: number; opacity: number }>;
  dispose(): void;
}

const CAMERA_PRESETS: Partial<Record<CameraPreset, { pos: [number, number, number]; target: [number, number, number] }>> & { hero: { pos: [number, number, number]; target: [number, number, number] } } = {
  hero: { pos: [0.15, 1.55, 4.35], target: [0.05, 1.25, 0] },
  closeup: { pos: [-0.45, 1.72, 2.75], target: [-0.55, 1.48, 0] },
  cutaway: { pos: [0.65, 1.52, 3.05], target: [0.48, 1.42, 0] },
  wide: { pos: [0.0, 2.0, 5.1], target: [0.0, 1.15, 0] },
};

export function createDemoScene(viewWidth = 270, viewHeight = 480): EpisodeSceneController {
  const scene = new THREE.Scene();
  const skyTex = createSkyBackdropTexture();
  scene.background = skyTex;
  scene.fog = new THREE.FogExp2(0x1f213d, 0.085);

  const camera = new THREE.PerspectiveCamera(42, viewWidth / viewHeight, 0.1, 40);
  camera.position.set(0.15, 1.55, 4.35);

  // Retro crisp 3-point lighting
  const hemi = new THREE.HemisphereLight(0xffe8cc, 0x26294a, 1.25);
  const key = new THREE.DirectionalLight(0xfff1d6, 1.4);
  key.position.set(2.5, 4.5, 3.5);
  const rim = new THREE.DirectionalLight(0x5da9ff, 0.75);
  rim.position.set(-3.0, 2.2, -2.5);
  scene.add(hemi, key, rim);

  // Checkered PS1 studio floor
  const floorTex = createCheckerFloorTexture('#313452', '#22253b', 4);
  const floorGeo = new THREE.PlaneGeometry(14, 14, 8, 8);
  const floorMat = createPs1Material({ map: floorTex, snapResolution: [120, 213] });
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.rotation.x = -Math.PI * 0.5;
  scene.add(floor);

  // Pedestal for the cutaway planet
  const pedGeo = new THREE.CylinderGeometry(0.45, 0.58, 0.78, 8);
  const pedMat = createPs1Material({ color: 0x4b5173 });
  const pedestal = new THREE.Mesh(pedGeo, pedMat);
  pedestal.position.set(0.62, 0.39, -0.1);
  scene.add(pedestal);

  // Placeholder presenter implementing swappable Ps1ActorRig
  const actor = createPlaceholderPresenter();
  actor.group.position.set(-0.62, 0, 0.15);
  actor.group.rotation.y = 0.28;
  scene.add(actor.group);

  // Reusable cutaway planet prop
  const planet = createCutawayPlanetProp(0.62);
  planet.group.position.set(0.62, 1.48, -0.1);
  scene.add(planet.group);

  const lookTarget = new THREE.Vector3();

  const update = (state: TimelineFrameState) => {
    actor.setPose(state.activePose, state.poseBlend, state.previousPose, state.timeSec);
    actor.setMouthOpen(state.mouthOpen);

    // Subtle floating bob on the cutaway prop
    planet.group.position.y = 1.48 + Math.sin(state.timeSec * 2.1) * 0.045;
    planet.setProgress(state.cutaway.progress, state.timeSec);

    // Smooth camera preset framing with slight deterministic sway
    const preset = CAMERA_PRESETS[state.cameraPreset] ?? CAMERA_PRESETS.hero;
    const swayX = Math.sin(state.timeSec * 0.8) * 0.08;
    const swayY = Math.cos(state.timeSec * 0.6) * 0.03;
    camera.position.set(preset.pos[0] + swayX, preset.pos[1] + swayY, preset.pos[2]);
    lookTarget.set(preset.target[0], preset.target[1], preset.target[2]);
    camera.lookAt(lookTarget);

    // Presenter subtly glances at the camera or prop
    actor.lookAt(state.cameraPreset === 'cutaway' ? planet.group.position : camera.position);

    return planet.projectLabels(state.labels, camera, viewWidth, viewHeight);
  };

  const dispose = (): void => {
    actor.dispose();
    planet.dispose();
    floorGeo.dispose();
    floorMat.dispose();
    floorTex.dispose();
    pedGeo.dispose();
    pedMat.dispose();
    skyTex.dispose();
  };

  return { scene, camera, update, dispose };
}
