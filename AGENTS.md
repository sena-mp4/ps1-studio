# AGENTS.md — PS1 Studio

## Stack & Layout
- Vertical 9:16 PS1/Y2K gothic 3D explainer studio (Three.js + TypeScript + Vite + Playwright + FFmpeg + Sculta `0.6.0`).
- Internal render: `270x480` (`antialias: false`, `NearestFilter`, hard `BasicShadowMap`) + Light CRT post-pass, upscaled 4x crisp to `1080x1920` MP4.
- `assets/sculta/` & `public/models/` — parametric `.sculta` scripts & watertight (`WT=ok NM=0 B=0`, `<120 KB`) `.glb` heroes, weapons, props.
- `src/core/poissonDisk.ts` — pure Bridson Poisson-disk clutter sampler with exclusion zones (zero Three.js/DOM).
- `src/engine/` — pure `timeline.ts`, `cameraDirector.ts` (multi-subshot, prop-POV, insert-cut, snap-zoom, impacts), `ps1Materials.ts` (2-band cel, AO, edge wear, SSS, ink outline), `terrainShader.ts` (displaced fBM splat + Fresnel puddles), `clutter.ts` (alpha-masked grass/fences/forked trees), `pixelFx.ts` (campfire flames/sparks/smoke, god-ray shafts, flow-map water, rain ripples), overlays & PT-BR captions.
- `src/actors/` — `acting.ts`, 1:1 gothic female `presenterV2.ts` (~5.3 heads, wing-spike bangs, cel `#b2afb5`, ink outline, 6 expressions, 4 lip-sync mouths), sculpted masculine `ps1Npc.ts` (~5.8 heads, weapon mounts).
- `src/audio/` — ElevenLabs `/with-timestamps` TTS client (gender/name resolver, `anullsrc` stitch, SHA-256 cached) + ambient/foley synth.
- `episodes/<id>/` — auto-discovered (`import.meta.glob`) `script.json` + `scene.ts`.

## Commands
- `npm run dev` — studio preview with scrubber (`?episode=ep01-o-homem-do-circulo`).
- `npm run verify` — `tsc --noEmit && vitest run && vite build`.
- `npm run render -- <episodeId> [--draft] [--fps=30]` — deterministic Playwright + FFmpeg render to `output/<episodeId>.mp4`.
- `npm run tts:voices` — list ElevenLabs voices using env / `.env`.

## Invariants
- Keep `src/engine/timeline.ts` and `src/core/poissonDisk.ts` pure (zero Three.js/DOM imports).
- Use lofted anatomical PS1/PS2 topology (distinct 1:1 female presenter & sculpted male NPCs; zero box-stack humanoids or orange-cone props).
- Keep all animations & camera sub-shots deterministic as a pure function of `window.seek(tSec)`.
- Never use `innerHTML` for captions, overlays, or callout pins.
- Never commit `.env`, `output/`, `episodes/*/.cache/`, `*.mp4`, `*.wav`, or `*.mp3`.
- Hard cap: max 1 fix retry on verify failure before reporting exact 3-line error.
