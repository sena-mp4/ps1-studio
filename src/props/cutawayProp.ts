import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { createEarthCrustTexture } from '../engine/canvasTextures.ts';
import { attachInkOutline, createPs1Material } from '../engine/ps1Materials.ts';
import type { ActiveLabelState } from '../engine/timeline.ts';

export interface ProjectedCallout {
  id: string;
  text: string;
  x: number;
  y: number;
  opacity: number;
  alignRight?: boolean;
}

export interface CutawayTransform {
  eased: number;
  leftX: number;
  rightX: number;
  leftRotY: number;
  rightRotY: number;
}

export interface CutawayProp {
  readonly group: THREE.Group;
  readonly ready?: Promise<void>;
  setProgress(progress: number, timeSec?: number): void;
  projectLabels(
    labels: ActiveLabelState[],
    camera: THREE.Camera,
    viewWidth: number,
    viewHeight: number,
  ): ProjectedCallout[];
  dispose(): void;
}

/**
 * Pure smoothstep cubic easing for symmetric horizontal cutaway opening.
 * Rotates left (-theta) and right (+theta) outward so flat cross-section faces angle toward +Z viewer.
 */
export function computeCutawayTransform(
  progress: number,
  maxSlide = 0.44,
  maxYawRad = 0.244, // ~14 deg outward inspection angle
): CutawayTransform {
  const p = Math.max(0, Math.min(1, progress));
  const eased = p * p * (3 - 2 * p);
  const slide = eased * maxSlide;
  const yaw = eased * maxYawRad;
  return {
    eased,
    leftX: slide === 0 ? 0 : -slide,
    rightX: slide,
    leftRotY: yaw === 0 ? 0 : -yaw,
    rightRotY: yaw,
  };
}

/**
 * Strictly clamps projected 3D callout pin coordinates inside safe 9:16 margins (12%..88% X, 14%..76% Y).
 */
export function clampCalloutPosition(
  x: number,
  y: number,
  viewWidth: number,
  viewHeight: number,
): { x: number; y: number } {
  const minX = viewWidth * 0.26;
  const maxX = viewWidth * 0.74;
  const minY = viewHeight * 0.14;
  const maxY = viewHeight * 0.76;
  return {
    x: Math.max(minX, Math.min(maxX, x)),
    y: Math.max(minY, Math.min(maxY, y)),
  };
}

/**
 * Generates clean equirectangular spherical UVs on an imported mesh lacking UVs.
 */
function applySphericalUvs(geo: THREE.BufferGeometry): void {
  const pos = geo.getAttribute('position');
  if (!pos) return;
  const uvs = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const len = Math.hypot(x, y, z) || 1;
    const u = 0.5 + Math.atan2(z, x) / (2 * Math.PI);
    const v = 0.5 + Math.asin(Math.max(-1, Math.min(1, y / len))) / Math.PI;
    uvs[i * 2] = u;
    uvs[i * 2 + 1] = v;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
}

/**
 * Builds crisp layered concentric cross-section bands (Crust, Mantle, Outer Core) flush on a hemisphere cut face.
 * Stepped offsets (0.004, 0.007, 0.010) completely eliminate z-fighting.
 */
function buildCrossSectionBands(
  radius: number,
  facingSign: 1 | -1,
  track: <T extends { dispose: () => void }>(item: T) => T,
): THREE.Group {
  const bandGroup = new THREE.Group();
  const layers = [
    { r: radius * 0.99, color: 0x5c473e, emissive: 0x160f0c, offset: 0.018 }, // Crust rim
    { r: radius * 0.85, color: 0x9b3922, emissive: 0x260b04, offset: 0.032 }, // Upper mantle
    { r: radius * 0.66, color: 0xd95f24, emissive: 0x421806, offset: 0.046 }, // Lower mantle
    { r: radius * 0.43, color: 0xf4a127, emissive: 0x6b3a05, offset: 0.06 },  // Outer core
  ];

  for (const layer of layers) {
    const geo = track(new THREE.CircleGeometry(layer.r, 14));
    const mat = track(
      createPs1Material({
        color: layer.color,
        emissive: layer.emissive,
        emissiveIntensity: 0.42,
        side: THREE.FrontSide,
      }),
    );
    const disc = new THREE.Mesh(geo, mat);
    disc.position.x = facingSign * layer.offset;
    disc.rotation.y = facingSign > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
    bandGroup.add(disc);
  }

  return bandGroup;
}

/**
 * Sculta-backed low-poly cutaway planet prop with flush interior layers, ink outlines, and safe callout projection.
 */
export function createScultaCutawayPlanetProp(radius = 0.62): CutawayProp {
  const group = new THREE.Group();
  group.name = 'sculta_cutaway_planet';
  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const crustTex = track(createEarthCrustTexture());
  const outerMat = track(
    createPs1Material({
      map: crustTex,
      emissive: 0x0b1628,
      emissiveIntensity: 0.25,
    }),
  );
  const coreMat = track(
    createPs1Material({
      color: 0xffd642,
      emissive: 0xc26e06,
      emissiveIntensity: 0.72,
    }),
  );
  const ringMat = track(
    createPs1Material({
      color: 0xff6e2e,
      emissive: 0x6a1c06,
      emissiveIntensity: 0.5,
    }),
  );

  const leftHalf = new THREE.Group();
  const rightHalf = new THREE.Group();
  const coreGroup = new THREE.Group();
  let ringMesh: THREE.Object3D | null = null;

  // Flush concentric cross-section bands always present on exact x=0 planes
  leftHalf.add(buildCrossSectionBands(radius, 1, track));
  rightHalf.add(buildCrossSectionBands(radius, -1, track));
  group.add(leftHalf, rightHalf, coreGroup);

  const attachMeshWithOutline = (mesh: THREE.Mesh, mat: THREE.Material, thickness = 0.014): void => {
    mesh.material = mat;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    const outline = attachInkOutline(mesh, thickness, [135, 240], 0x09060b);
    track(outline.material);
  };

  const loader = new GLTFLoader();
  const ready = Promise.all([
    loader.loadAsync('/models/planet-half-left.glb'),
    loader.loadAsync('/models/planet-half-right.glb'),
    loader.loadAsync('/models/planet-core.glb'),
  ])
    .then(([leftGltf, rightGltf, coreGltf]) => {
      const collectMeshes = (root: THREE.Object3D): THREE.Mesh[] => {
        const list: THREE.Mesh[] = [];
        root.traverse((obj) => {
          if (obj instanceof THREE.Mesh) list.push(obj);
        });
        return list;
      };
      for (const obj of collectMeshes(leftGltf.scene)) {
        applySphericalUvs(obj.geometry);
        obj.geometry.computeVertexNormals();
        track(obj.geometry);
        attachMeshWithOutline(obj, outerMat, 0.015);
      }
      for (const obj of collectMeshes(rightGltf.scene)) {
        applySphericalUvs(obj.geometry);
        obj.geometry.computeVertexNormals();
        track(obj.geometry);
        attachMeshWithOutline(obj, outerMat, 0.015);
      }
      for (const obj of collectMeshes(coreGltf.scene)) {
        obj.geometry.computeVertexNormals();
        track(obj.geometry);
        const isRing = obj.name.toLowerCase().includes('ring');
        attachMeshWithOutline(obj, isRing ? ringMat : coreMat, isRing ? 0.008 : 0.011);
        if (isRing) ringMesh = obj;
      }
      leftHalf.add(leftGltf.scene);
      rightHalf.add(rightGltf.scene);
      coreGroup.add(coreGltf.scene);
    })
    .catch((err) => {
      console.warn('[PS1 Studio] Cutaway GLB load fallback:', err);
      // Deterministic procedural fallback if GLB fetch is unavailable (left: -X, right: +X)
      const fallbackLeft = track(new THREE.SphereGeometry(radius, 12, 10, -Math.PI * 0.5, Math.PI));
      const fallbackRight = track(new THREE.SphereGeometry(radius, 12, 10, Math.PI * 0.5, Math.PI));
      const lMesh = new THREE.Mesh(fallbackLeft, outerMat);
      const rMesh = new THREE.Mesh(fallbackRight, outerMat);
      attachMeshWithOutline(lMesh, outerMat, 0.015);
      attachMeshWithOutline(rMesh, outerMat, 0.015);
      leftHalf.add(lMesh);
      rightHalf.add(rMesh);

      const coreGeo = track(new THREE.IcosahedronGeometry(radius * 0.34, 1));
      const cMesh = new THREE.Mesh(coreGeo, coreMat);
      attachMeshWithOutline(cMesh, coreMat, 0.011);
      coreGroup.add(cMesh);
    });

  const worldPos = new THREE.Vector3();

  const setProgress = (progress: number, timeSec = 0): void => {
    const xf = computeCutawayTransform(progress, 0.38, 0.244);
    leftHalf.position.x = xf.leftX;
    rightHalf.position.x = xf.rightX;
    leftHalf.rotation.y = xf.leftRotY;
    rightHalf.rotation.y = xf.rightRotY;

    // Gentle core reveal pulse
    const coreScale = 0.72 + xf.eased * 0.36 + Math.sin(timeSec * 3.8) * 0.03 * xf.eased;
    coreGroup.scale.setScalar(coreScale);
    coreGroup.rotation.y = timeSec * 0.65;
    if (ringMesh) {
      ringMesh.rotation.z = timeSec * 0.9;
    }
  };

  const projectLabels = (
    labels: ActiveLabelState[],
    camera: THREE.Camera,
    viewWidth: number,
    viewHeight: number,
  ): ProjectedCallout[] => {
    return labels.map((label) => {
      worldPos.set(label.anchor[0], label.anchor[1], label.anchor[2]);
      group.localToWorld(worldPos);
      worldPos.project(camera);
      const rawX = (worldPos.x * 0.5 + 0.5) * viewWidth + (label.offsetPx?.[0] ?? 0);
      const rawY = (-worldPos.y * 0.5 + 0.5) * viewHeight + (label.offsetPx?.[1] ?? 0);
      const clamped = clampCalloutPosition(rawX, rawY, viewWidth, viewHeight);
      return {
        id: label.id,
        text: label.text.normalize('NFC'),
        x: clamped.x,
        y: clamped.y,
        opacity: label.opacity,
        alignRight: clamped.x > viewWidth * 0.5,
      };
    });
  };

  const dispose = (): void => {
    for (const d of disposables) d.dispose();
  };

  return { group, ready, setProgress, projectLabels, dispose };
}

/**
 * Legacy procedural slice-in-half cutaway prop retained for ep01-demo backwards compatibility.
 */
export function createCutawayPlanetProp(radius = 0.72): CutawayProp {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const crustTex = track(createEarthCrustTexture());
  const outerMat = track(createPs1Material({ map: crustTex }));
  const mantleMat = track(createPs1Material({ color: 0xe65c2e, emissive: 0x421406, emissiveIntensity: 0.4 }));
  const innerCoreMat = track(createPs1Material({ color: 0xffd23f, emissive: 0xb87000, emissiveIntensity: 0.55 }));

  const leftGeo = track(new THREE.SphereGeometry(radius, 12, 10, Math.PI * 0.5, Math.PI));
  const rightGeo = track(new THREE.SphereGeometry(radius, 12, 10, -Math.PI * 0.5, Math.PI));

  const leftHalf = new THREE.Group();
  leftHalf.add(new THREE.Mesh(leftGeo, outerMat), buildCrossSectionBands(radius, 1, track));
  group.add(leftHalf);

  const rightHalf = new THREE.Group();
  rightHalf.add(new THREE.Mesh(rightGeo, outerMat), buildCrossSectionBands(radius, -1, track));
  group.add(rightHalf);

  const mantleGeo = track(new THREE.IcosahedronGeometry(radius * 0.62, 0));
  const mantleMesh = new THREE.Mesh(mantleGeo, mantleMat);
  group.add(mantleMesh);

  const coreGeo = track(new THREE.IcosahedronGeometry(radius * 0.34, 0));
  const coreMesh = new THREE.Mesh(coreGeo, innerCoreMat);
  group.add(coreMesh);

  const worldPos = new THREE.Vector3();

  const setProgress = (progress: number, timeSec = 0): void => {
    const xf = computeCutawayTransform(progress, 0.52, 0.24);
    leftHalf.position.x = xf.leftX;
    rightHalf.position.x = xf.rightX;
    leftHalf.rotation.y = xf.leftRotY;
    rightHalf.rotation.y = xf.rightRotY;

    mantleMesh.rotation.y = timeSec * 0.45;
    mantleMesh.scale.setScalar(0.85 + xf.eased * 0.18);
    coreMesh.rotation.y = -timeSec * 0.9;
    coreMesh.rotation.x = timeSec * 0.35;
    coreMesh.scale.setScalar(0.8 + xf.eased * 0.32 + Math.sin(timeSec * 4) * 0.04 * xf.eased);
  };

  const projectLabels = (
    labels: ActiveLabelState[],
    camera: THREE.Camera,
    viewWidth: number,
    viewHeight: number,
  ): ProjectedCallout[] => {
    return labels.map((label) => {
      worldPos.set(label.anchor[0], label.anchor[1], label.anchor[2]);
      group.localToWorld(worldPos);
      worldPos.project(camera);
      const rawX = (worldPos.x * 0.5 + 0.5) * viewWidth + (label.offsetPx?.[0] ?? 0);
      const rawY = (-worldPos.y * 0.5 + 0.5) * viewHeight + (label.offsetPx?.[1] ?? 0);
      const clamped = clampCalloutPosition(rawX, rawY, viewWidth, viewHeight);
      return {
        id: label.id,
        text: label.text.normalize('NFC'),
        x: clamped.x,
        y: clamped.y,
        opacity: label.opacity,
        alignRight: clamped.x > viewWidth * 0.5,
      };
    });
  };

  const dispose = (): void => {
    for (const d of disposables) d.dispose();
  };

  return { group, setProgress, projectLabels, dispose };
}

/**
 * DOM overlay for crisp retro callout pins tied to 3D cutaway anchors (no innerHTML).
 */
export class CalloutOverlay {
  private readonly root: HTMLElement;

  constructor(container: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className = 'ps1-callouts';
    container.appendChild(this.root);
  }

  public update(items: ProjectedCallout[]): void {
    this.root.replaceChildren();
    for (const item of items) {
      if (item.opacity <= 0.02) continue;
      const el = document.createElement('div');
      el.className = item.alignRight ? 'ps1-callout-pin align-right' : 'ps1-callout-pin';
      el.style.left = `${Math.round(item.x)}px`;
      el.style.top = `${Math.round(item.y)}px`;
      el.style.opacity = item.opacity.toFixed(2);
      el.textContent = item.text;
      this.root.appendChild(el);
    }
  }

  public dispose(): void {
    this.root.remove();
  }
}
