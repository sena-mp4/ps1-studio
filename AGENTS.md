# AGENTS.md — PS1 Studio (v3.0)

## Paradigm & Stack
- **PS1 Aesthetic != Ugly 1996 Models:** Characters, weapons & props use smooth spline sculpting (`src/actors/meshSculpt.ts`, 4.5k–9.5k tris female hero, 2.5k–5.5k male NPCs, smooth normals, `256x256` crisp textures, watertight Sculta `.glb` up to `1.2 MB`). The retro PS1 feel comes from the rendering lens (`270x480` internal -> 4x nearest-neighbor `1080x1920`, pre-CRT selective bloom, Bayer 4x4 dithering, face-safe `[180,320]` vertex snap, Light CRT rounded bezel & scanlines).
- Stack: Three.js + TypeScript + Vite + Vitest + Playwright + FFmpeg + Sculta `0.6.0`.

## Layout
- `assets/sculta/` & `public/models/` — parametric `.sculta` scripts & watertight (`WT=ok NM=0 B=0`, `<=1.2 MB`) `.glb` heroes, weapons, props.
- `src/core/` — pure `poissonDisk.ts` & deterministic `physics.ts` (spring-damper secondary action, Verlet cloth & ropes, analytical buoyancy, soft-body squash, semi-ragdoll collapse — zero Three.js/DOM).
- `src/actors/` — `meshSculpt.ts` (Catmull-Rom lofter + Bishop-frame tubes + articulated hands), `acting.ts` (biomechanical walk cycles), 1:1 gothic female `presenterV2.ts` (~5.3 heads, `256x256` face, spring hair, Verlet skirt), sculpted masculine `ps1Npc.ts` (Verlet cloaks, 3D hair/helmets, weapon mounts).
- `src/engine/` — pure `timeline.ts`, `cameraDirector.ts` (24+ dynamic sub-shots, tracking, prop-POV, snap-zoom), `ps1Renderer.ts` (pre-CRT bloom + Bayer + CRT), `planarReflection.ts` (low-res water/puddle reflections), `ps1Materials.ts` (2-band cel, albedo-correct bounce/warm light, AO, edge wear, SSS, thin ink outline), `terrainShader.ts`, `clutter.ts` (value variation), `pixelFx.ts` (3D branching lightning, diagonal rain, drifting grit, campfire, volumetric shafts), `overlays.ts`, `captions.ts`.
- `src/audio/` — ElevenLabs `/with-timestamps` TTS (female resolver for ep01, never "Sena"; `anullsrc` stitch, SHA-256 cached) + ambient/foley synth.
- `episodes/<id>/` — auto-discovered `script.json` + `scene.ts`.

## Commands
- `npm run dev` — preview with scrubber (`?episode=ep01-o-homem-do-circulo`).
- `npm run verify` — `tsc --noEmit && vitest run && vite build`.
- `npm run render -- <episodeId> [--draft] [--fps=30]` — deterministic Playwright + FFmpeg render to `output/<episodeId>.mp4`.

## Invariants
- Keep `src/engine/timeline.ts`, `src/core/poissonDisk.ts`, and `src/core/physics.ts` pure (zero Three.js/DOM imports).
- Keep all animations, physics, and camera shots deterministic as a pure function of `window.seek(tSec)`.
- Never use `innerHTML` for captions, overlays, or callout pins.
- Never commit `.env`, `output/`, `episodes/*/.cache/`, `*.mp4`, `*.wav`, or `*.mp3`.
- Hard cap: max 1 fix retry on verify failure before reporting exact 3-line error.
