# AGENTS.md — PS1 Studio

## Stack & Layout
- Vertical 9:16 PS1/Y2K gothic 3D explainer studio (Three.js + TypeScript + Vite + Playwright + FFmpeg + Sculta).
- Internal render resolution: `270x480` (`antialias: false`, `NearestFilter`, hard `BasicShadowMap`), upscaled 4x crisp to `1080x1920` MP4.
- `assets/sculta/` & `public/models/` — parametric `.sculta` scripts and watertight (`WT=ok`) low-poly `.glb` assets.
- `src/engine/` — pure-core timeline (`timeline.ts`), procedural 64x64 textures, PS1 vertex-snap + ink-outline materials, Bayer dither renderer, UTF-8 PT-BR DOM captions.
- `src/actors/` — swappable `Ps1ActorRig` interface + Y2K/RE4 gothic `archivistActor.ts` & legacy placeholder.
- `src/props/` — Sculta-backed cutaway prop with symmetric split + safe-area clamped 3D-to-2D callouts.
- `src/audio/` — ElevenLabs `/with-timestamps` TTS client (`voiceName` auto-resolve, SHA-256 cached) + warm RE4-style retro SFX & quiet draft cadence WAV synth.
- `episodes/<id>/` — auto-discovered (`import.meta.glob`) `script.json` + `scene.ts`.

## Commands
- `npm run dev` — interactive studio preview with scrubber (`?episode=ep02-demo`).
- `npm run verify` — `tsc --noEmit && vitest run && vite build`.
- `npm run render -- <episodeId> [--draft] [--fps=30]` — deterministic Playwright + FFmpeg render to `output/<episodeId>.mp4`.
- `npm run tts:voices` — list ElevenLabs voices using env / `.env`.

## Invariants
- Keep `src/engine/timeline.ts` pure (zero Three.js/DOM imports).
- Keep all animations deterministic as a pure function of `window.seek(tSec)`.
- Never use `innerHTML` for captions or callout pins.
- Never commit `.env`, `output/`, `episodes/*/.cache/`, `*.mp4`, `*.wav`, or `*.mp3`.
- Hard cap: max 1 fix retry on verify failure before reporting exact 3-line error.
