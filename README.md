# PS1 Studio

Code-driven vertical 9:16 PS1/Y2K gothic 3D explainer video studio built with Three.js, TypeScript, Vite, Playwright, FFmpeg, and Rust `sculta`.

## Features (v3.0)
- **High-craft models + PS1 rendering lens:** smooth spline-sculpted characters (`src/actors/meshSculpt.ts`, smooth normals, `256x256` crisp face canvases, watertight Sculta `.glb` up to `1.2 MB`) rendered through a `270x480` internal target with pre-CRT selective bloom, Bayer 4x4 dithering, face-safe `[180,320]` vertex snap, Light CRT rounded bezel/scanlines, and 4x nearest-neighbor upscale to `1080x1920 @ 30fps` MP4.
- **Deterministic physics & motion (`src/core/physics.ts` + `src/engine/physicsSim.ts`):** 100% pure function of `window.seek(tSec)` powering spring-damper secondary action (hair bangs/wings), Verlet cloth (dress hem, cloaks, surcoats), Verlet ropes (overhead cables, menhir cords), analytical buoyancy (floating lotus flowers), soft-body harmonic squash, and deterministic semi-ragdoll collapse (12-legged stone construct).
- **Planar reflections, bloom & weather:** low-res mirrored `PlanarReflectionSurface` for the floating water mirror and storm puddles, pre-CRT half-res Gaussian bloom, seeded instance color value variation, 3D branching lightning bolts, diagonal rain streaks, drifting grit particles, volumetric light shafts, campfire flames/sparks/smoke, displaced fBM splat terrain, and cavity AO/edge wear/wrap SSS.
- **Sculta `.glb` asset forge:** 13 validated watertight (`WT=ok NM=0 B=0`) high-detail models (`modern-rifle`, `wooden-rifle-left/right`, `medieval-sword`, `gaul-spear`, `campfire-logs`, `menhir-stone`, `soil-cask`, `stone-spider-robot`, `drone-robot`, `lotus-flower`, `stylized-bee`, `bone-dice`).
- **1:1 Gothic female presenter & sculpted male NPCs:** `presenterV2.ts` (~5.3 heads, wing-spike bob, left-notched bangs on spring pivots, Verlet mini-dress, sculpted hands, heeled Mary-Jane shoes, `256x256` face with 6 expressions & 4 lip-sync mouths) + `ps1Npc.ts` (3D sculpted hair/helmets, Verlet cloaks, weapon mounts) + biomechanical walk cycles (`acting.ts`).
- **Dynamic camera director (`src/engine/cameraDirector.ts`):** 24 dynamic sub-shots per episode (`dolly-in/out`, `tracking-shot`, `orbit-arc`, `whip-pan`, `prop-pov`, `insert-cut`, `shot-reverse-shot`, `low-dutch`, gold-phrase `snap-zoom`, impact shakes).
- **SHA-256 cached ElevenLabs TTS:** `/with-timestamps` word sync, female voice resolver, exact `anullsrc` pause stitch, plus procedural dark ambient & foley synth.

## Quick Start
```bash
npm install
npm run verify
npm run dev
# Preview: http://localhost:5173/?episode=ep01-o-homem-do-circulo
```

## Render Video
```bash
npm run render -- ep01-o-homem-do-circulo --draft
npm run render -- ep01-o-homem-do-circulo
```
Output is written to `output/<episodeId>.mp4`.

## Structure
- `assets/sculta/` & `public/models/` — `.sculta` scripts and watertight `.glb` models
- `src/core/` — pure `poissonDisk.ts` & deterministic `physics.ts`
- `src/actors/` — `meshSculpt.ts`, `acting.ts`, `presenterV2.ts`, `ps1Npc.ts`, `actorRig.ts`
- `src/engine/` — `timeline.ts`, `cameraDirector.ts`, `ps1Materials.ts`, `planarReflection.ts`, `physicsSim.ts`, `terrainShader.ts`, `clutter.ts`, `pixelFx.ts`, `ps1Renderer.ts`, `storyboard.ts`, `overlays.ts`, `captions.ts`
- `src/props/` — cutaway prop & safe-area clamped 3D-to-2D callouts
- `src/audio/` — ElevenLabs TTS client & procedural SFX synth
- `episodes/<id>/` — auto-discovered `script.json` + `scene.ts`
