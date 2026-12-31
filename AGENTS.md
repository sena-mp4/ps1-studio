# AGENTS.md — PS1 Studio

## Stack & Layout
- Vertical 9:16 PS1-style 3D explainer studio (Three.js + TypeScript + Vite + Playwright + FFmpeg).
- Internal render resolution: `270x480` (`antialias: false`, `NearestFilter`), upscaled 4x crisp to `1080x1920` MP4.
- `src/engine/` — pure-core timeline (`timeline.ts`), procedural 64x64 textures, PS1 vertex-snap materials, Bayer dither renderer, DOM captions.
- `src/actors/` — swappable `Ps1ActorRig` interface + placeholder presenter.
- `src/props/` — reusable slice-in-half cutaway props + 3D-to-2D callout pins.
- `src/audio/` — ElevenLabs `/with-timestamps` TTS client (SHA-256 cached) + free `--draft` cadence & retro SFX WAV synth.
- `episodes/<id>/` — `script.json` + `scene.ts`.

## Commands
- `npm run dev` — interactive studio preview with scrubber (`?episode=ep01-demo`).
- `npm run verify` — `tsc --noEmit && vitest run && vite build`.
- `npm run render -- <episodeId> [--draft] [--fps=30]` — deterministic Playwright + FFmpeg render to `output/<episodeId>.mp4`.
- `npm run tts:voices` — list ElevenLabs voices using `.env`.

## Invariants
- Keep `src/engine/timeline.ts` pure (zero Three.js/DOM imports).
- Keep all animations deterministic as a pure function of `window.seek(tSec)`.
- Never use `innerHTML` for captions or callout pins.
- Never commit `.env`, `output/`, `episodes/*/.cache/`, `*.mp4`, `*.wav`, or `*.mp3`.
- Hard cap: max 1 fix retry on verify failure before reporting exact 3-line error.
