# PS1 Studio

Code-driven vertical 9:16 PS1/Y2K gothic 3D explainer video studio built with Three.js, TypeScript, Vite, Playwright, FFmpeg, and Rust `sculta`.

## Features (v2.5)
- **Internal crisp PS1 pipeline:** renders at `270x480` (`antialias: false`, `NearestFilter`, `BasicShadowMap`, Bayer 4x4 dithering, clip-space vertex snapping, Light CRT post-pass) and upscales 4x nearest-neighbor to `1080x1920 @ 30fps` MP4.
- **Sculta `.glb` asset forge:** 13 validated watertight (`WT=ok NM=0 B=0`, `<120 KB`) parametric props and weapons (`modern-rifle`, `wooden-rifle-left/right`, `medieval-sword`, `gaul-spear`, `campfire-logs`, `menhir-stone`, `soil-cask`, `stone-spider-robot`, `drone-robot`, `lotus-flower`, `stylized-bee`, `bone-dice`).
- **Poisson-disk clutter & 10 shader upgrades:** pure Bridson sampler (`src/core/poissonDisk.ts`), alpha-masked dry grass/fences/wings, displaced fBM/turbulence splat terrain, cavity AO, Fresnel edge wear, volumetric light shafts, animated campfire flames/sparks/smoke, flow-map reflective water, rain puddle ripples, bounce fill, and wrap SSS.
- **1:1 Gothic Y2K/PS1 cast & acting:** reverse-engineered female presenter (`presenterV2.ts`, ~5.3 heads, wing-spike notched bangs, cool-grey cel shading, bold BackSide ink outlines, 6 expressions, 4 lip-sync mouths) + sculpted masculine NPC variants (`ps1Npc.ts`, weapon mounts) with anticipation/overshoot and stepped `15fps` character motion.
- **Dynamic camera director (`src/engine/cameraDirector.ts`):** multi-subshot choreography per beat with `dolly-in`, `orbit-arc`, `whip-pan`, `prop-pov`, `insert-cut`, `shot-reverse-shot`, `low-dutch`, gold-phrase `snap-zoom`, and deterministic impact shakes.
- **SHA-256 cached ElevenLabs TTS:** `/with-timestamps` word sync, gender/name resolver, exact `anullsrc` pause stitch, plus procedural dark ambient & foley synth.

## Quick Start
```bash
npm install
npm run verify
npm run dev
# Preview: http://localhost:5173/?episode=ep01-o-homem-do-circulo
```

## Render Video
```bash
# Draft preview (zero TTS API cost)
npm run render -- ep01-o-homem-do-circulo --draft

# Final MP4 (reuses SHA-256 cached ElevenLabs audio at apiCalls=0)
npm run render -- ep01-o-homem-do-circulo
```
Output is written to `output/<episodeId>.mp4`.

## Structure
- `assets/sculta/` & `public/models/` — `.sculta` scripts and watertight `.glb` models
- `src/core/` — pure `poissonDisk.ts` sampler
- `src/engine/` — `timeline.ts`, `cameraDirector.ts`, `ps1Materials.ts`, `terrainShader.ts`, `clutter.ts`, `pixelFx.ts`, `ps1Renderer.ts`, `storyboard.ts`, `overlays.ts`, `captions.ts`
- `src/actors/` — `acting.ts`, `presenterV2.ts`, `ps1Npc.ts`, `actorRig.ts`
- `src/props/` — cutaway prop & safe-area clamped 3D-to-2D callouts
- `src/audio/` — ElevenLabs TTS client & procedural SFX synth
- `episodes/<id>/` — auto-discovered `script.json` + `scene.ts`
