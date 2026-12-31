import * as THREE from 'three';
import { createEarthCrustTexture } from '../engine/canvasTextures.ts';
import { createPs1Material } from '../engine/ps1Materials.ts';
import type { ActiveLabelState } from '../engine/timeline.ts';

export interface CutawayProp {
  readonly group: THREE.Group;
  setProgress(progress: number, timeSec?: number): void;
  projectLabels(
    labels: ActiveLabelState[],
    camera: THREE.Camera,
    viewWidth: number,
    viewHeight: number,
  ): Array<{ id: string; text: string; x: number; y: number; opacity: number }>;
  dispose(): void;
}

/**
 * Reusable slice-in-half 3D cutaway prop (planet/core demo) with animated halves and callout pins.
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
  const capMat = track(createPs1Material({ color: 0x8d2b1c, side: THREE.DoubleSide }));

  // Outer left & right hemispheres
  const leftGeo = track(new THREE.SphereGeometry(radius, 12, 10, Math.PI * 0.5, Math.PI));
  const rightGeo = track(new THREE.SphereGeometry(radius, 12, 10, -Math.PI * 0.5, Math.PI));
  const capGeo = track(new THREE.CircleGeometry(radius, 12));

  const leftHalf = new THREE.Group();
  const leftShell = new THREE.Mesh(leftGeo, outerMat);
  const leftCap = new THREE.Mesh(capGeo, capMat);
  leftCap.rotation.y = Math.PI * 0.5;
  leftHalf.add(leftShell, leftCap);
  group.add(leftHalf);

  const rightHalf = new THREE.Group();
  const rightShell = new THREE.Mesh(rightGeo, outerMat);
  const rightCap = new THREE.Mesh(capGeo, capMat);
  rightCap.rotation.y = -Math.PI * 0.5;
  rightHalf.add(rightShell, rightCap);
  group.add(rightHalf);

  // Glowing inner mantle & core revealed as halves slide apart
  const mantleGeo = track(new THREE.IcosahedronGeometry(radius * 0.62, 0));
  const mantleMesh = new THREE.Mesh(mantleGeo, mantleMat);
  group.add(mantleMesh);

  const coreGeo = track(new THREE.IcosahedronGeometry(radius * 0.34, 0));
  const coreMesh = new THREE.Mesh(coreGeo, innerCoreMat);
  group.add(coreMesh);

  const worldPos = new THREE.Vector3();

  const setProgress = (progress: number, timeSec = 0): void => {
    const p = Math.max(0, Math.min(1, progress));
    const offset = p * 0.56;
    leftHalf.position.x = -offset;
    rightHalf.position.x = offset;
    leftHalf.rotation.y = -p * 0.28;
    rightHalf.rotation.y = p * 0.28;

    mantleMesh.rotation.y = timeSec * 0.45;
    mantleMesh.scale.setScalar(0.85 + p * 0.18);
    coreMesh.rotation.y = -timeSec * 0.9;
    coreMesh.rotation.x = timeSec * 0.35;
    coreMesh.scale.setScalar(0.8 + p * 0.32 + Math.sin(timeSec * 4) * 0.04 * p);
  };

  const projectLabels = (
    labels: ActiveLabelState[],
    camera: THREE.Camera,
    viewWidth: number,
    viewHeight: number,
  ): Array<{ id: string; text: string; x: number; y: number; opacity: number }> => {
    return labels.map((label) => {
      worldPos.set(label.anchor[0], label.anchor[1], label.anchor[2]);
      group.localToWorld(worldPos);
      worldPos.project(camera);
      const sx = (worldPos.x * 0.5 + 0.5) * viewWidth + (label.offsetPx?.[0] ?? 0);
      const sy = (-worldPos.y * 0.5 + 0.5) * viewHeight + (label.offsetPx?.[1] ?? 0);
      return {
        id: label.id,
        text: label.text,
        x: sx,
        y: sy,
        opacity: label.opacity,
      };
    });
  };

  const dispose = (): void => {
    for (const d of disposables) d.dispose();
  };

  return { group, setProgress, projectLabels, dispose };
}

/**
 * DOM overlay for crisp retro callout pins tied to 3D cutaway anchors.
 */
export class CalloutOverlay {
  private readonly root: HTMLElement;

  constructor(container: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className = 'ps1-callouts';
    container.appendChild(this.root);
  }

  public update(items: Array<{ id: string; text: string; x: number; y: number; opacity: number }>): void {
    this.root.replaceChildren();
    for (const item of items) {
      if (item.opacity <= 0.02) continue;
      const el = document.createElement('div');
      el.className = 'ps1-callout-pin';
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
