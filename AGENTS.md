# AGENTS.md — PS1 Studio (v3.1)

## Paradigm & Stack
- **PS1 Aesthetic != Ugly 1996 Models:** Characters, weapons & props use smooth spline sculpting (`src/actors/meshSculpt.ts`, 4.5k–9.5k tris female hero, 2.5k–5.5k male NPCs, smooth normals, `256x256` crisp textures, watertight Sculta `.glb` up to `1.2 MB`). Retro feel comes from the lens (`270x480` internal -> 4x nearest `1080x1920`, pre-CRT bloom, Bayer 4x4, face-safe `[180,320]` snap, Light CRT).
- Stack: Three.js + TypeScript + Vite + Vitest + Playwright + FFmpeg + Sculta `0.6.0` (`sculta-mcp`).

## Layout
- `assets/sculta/` & `public/models/` — versioned `.sculta` recipes & watertight (`WT=ok NM=0 B=0`, `<=1.2 MB`) `.glb` exports.
- `docs/STUDIO-UPGRADE-RESEARCH.md` — modeling, rigging, lip-sync & shader upgrade blueprint.
- `src/core/` — pure `poissonDisk.ts` & deterministic `physics.ts` (zero Three.js/DOM).
- `src/actors/` — `meshSculpt.ts`, `acting.ts`, 1:1 gothic female `presenterV2.ts` (A-line bob, skirt clearance, unoutlined joint caps), sculpted male `ps1Npc.ts` (`rightHandSocket` / `leftHandSocket` grips, zero zombie poses).
- `src/engine/` — pure `timeline.ts`, `cameraDirector.ts`, `ps1Renderer.ts`, `planarReflection.ts`, `ps1Materials.ts` (2-band cel, `#ifdef USE_INSTANCING`, albedo-correct bounce), `terrainShader.ts`, `clutter.ts`, `pixelFx.ts`, `overlays.ts`, `captions.ts`.
- `src/audio/` — ElevenLabs `/with-timestamps` TTS (female resolver for ep01, never "Sena"; `anullsrc` stitch, SHA-256 cached).
- `episodes/<id>/` — auto-discovered `script.json` + `scene.ts`.

## Sculta MCP Workflow
- Native `C:\Users\casa\.local\bin\sculta-mcp.exe` (`--root C:\dev\ps1-studio`) registered in `~/.gemini/config/mcp_config.json` (backup `.bak`).
- Always save parametric `.sculta` sources in `assets/sculta/` before exporting `.glb` to `public/models/` (`eval` -> `inspect` -> `export`).

## Commands
- `npm run dev` — preview with scrubber (`?episode=ep01-o-homem-do-circulo`).
- `npm run verify` — `tsc --noEmit && vitest run && vite build`.
- `npm run render -- <episodeId> [--draft] [--fps=30]` — deterministic Playwright + FFmpeg render to `output/<episodeId>.mp4`.

## Permanent v3.1 Invariants
- Keep `src/engine/timeline.ts`, `src/core/poissonDisk.ts`, and `src/core/physics.ts` pure (zero Three.js/DOM imports).
- Keep all animations, physics & cameras deterministic functions of `window.seek(tSec)`.
- Keep `#ifdef USE_INSTANCING` active in `CEL_VERT` (`src/engine/ps1Materials.ts`) so instanced clutter never collapses to origin.
- Enforce strict per-stage root exclusivity (`forest-fog`, `diorama`, `storm-night`, `stageMonumentalText`) and camera-corridor clutter exclusion (`>= 0.9u`).
- Mount all held weapons strictly inside `rightHandSocket`/`leftHandSocket`; inspect 12 regression keyframes (zero dress clipping) before final MP4 renders.
- Never use `innerHTML` for captions/overlays/callouts; never commit `.env`, `output/`, `episodes/*/.cache/`, `*.mp4`, `*.wav`, or `*.mp3`.
- Hard cap: max 1 fix retry on verify failure before reporting exact 3-line error.
