import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { samplePoissonDisk } from '../src/core/poissonDisk.ts';
import { activateStage, type StageDescriptor } from '../src/engine/storyboard.ts';

describe('v3.1 staging, clutter exclusion & asset contracts', () => {
  it('enforces strict mutual exclusivity across all 3 stage roots', () => {
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x000000);
    const fog = new THREE.FogExp2(0x000000, 0.05);
    const stages: StageDescriptor[] = [
      { id: 'forest-fog', root: new THREE.Group(), backgroundHex: 0x5c5d49, fogColorHex: 0x5c5d49, fogDensity: 0.082 },
      { id: 'diorama', root: new THREE.Group(), backgroundHex: 0x090d1b, fogColorHex: 0x090d1b, fogDensity: 0.028 },
      { id: 'storm-night', root: new THREE.Group(), backgroundHex: 0x161f2b, fogColorHex: 0x161f2b, fogDensity: 0.068 },
    ];

    for (const target of ['forest-fog', 'diorama', 'storm-night'] as const) {
      activateStage(scene, fog, stages, target);
      const visibleStages = stages.filter((s) => s.root.visible);
      expect(visibleStages).toHaveLength(1);
      expect(visibleStages[0]!.id).toBe(target);
      expect((scene.background as THREE.Color).getHex()).toBe(visibleStages[0]!.backgroundHex);
    }
  });

  it('keeps Poisson clutter strictly outside the camera near-clip corridor', () => {
    const corridor = { kind: 'rect' as const, minX: -1.85, maxX: 1.85, minZ: -1.25, maxZ: 4.5 };
    const pts = samplePoissonDisk({
      width: 15,
      depth: 15,
      minDist: 0.65,
      seed: 107,
      maxSamples: 148,
      centerZ: -1.6,
      exclusionZones: [
        { kind: 'circle', x: 0.0, z: 0.25, radius: 2.15 },
        corridor,
      ],
    });
    expect(pts.length).toBeGreaterThan(20);
    for (const p of pts) {
      const insideCorridor =
        p.x >= corridor.minX && p.x <= corridor.maxX && p.z >= corridor.minZ && p.z <= corridor.maxZ;
      expect(insideCorridor).toBe(false);
    }
  });

  it('enforces rightHandSocket/leftHandSocket and bans detached zombie/tower regressions', () => {
    const npcSrc = readFileSync(resolve('src/actors/ps1Npc.ts'), 'utf8');
    expect(npcSrc).toContain('rightHandSocket');
    expect(npcSrc).toContain('leftHandSocket');
    expect(npcSrc).toContain('guardWeapon');

    const sceneSrc = readFileSync(resolve('episodes/ep01-o-homem-do-circulo/scene.ts'), 'utf8');
    expect(sceneSrc).toContain('stageMonumentalText');
    expect(sceneSrc).toContain('wrapWeaponForHandSocket');
    expect(sceneSrc).toContain('buildStormTrailer');
    expect(sceneSrc).not.toContain('rifleLGltf.scene.rotation.x = Math.PI * 0.5');

    const matSrc = readFileSync(resolve('src/engine/ps1Materials.ts'), 'utf8');
    expect(matSrc).toContain('#ifdef USE_INSTANCING');

    const script = JSON.parse(readFileSync(resolve('episodes/ep01-o-homem-do-circulo/script.json'), 'utf8'));
    expect(script.voice.voiceGender).toBe('female');
    expect(script.voice.voiceName).toBeUndefined();
  });
});
