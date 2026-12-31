# AGENTS.md — PS1 Studio

## Stack & Layout
- Vertical 9:16 PS1/Y2K gothic 3D explainer studio (Three.js + TypeScript + Vite + Playwright + FFmpeg + Sculta).
- Internal render: `270x480` (`antialias: false`, `NearestFilter`, hard `BasicShadowMap`) with optional Light CRT post-pass, upscaled 4x crisp to `1080x1920` MP4.
- `assets/sculta/` & `public/models/` — parametric `.sculta` scripts and watertight (`WT=ok`) low-poly `.glb` assets.
- `src/engine/` — pure-core timeline (`timeline.ts`), Light CRT renderer (`ps1Renderer.ts`), gritty 64/128px textures, pixel FX, storyboard helper, overlays & UTF-8 PT-BR captions.
- `src/actors/` — `Ps1ActorRig` + lofted anatomical `presenterV2.ts` (female), `ps1Npc.ts` (male variants), legacy `archivistActor.ts`.
- `src/props/` — Sculta-backed cutaway prop with symmetric split + safe-area clamped 3D-to-2D callouts.
- `src/audio/` — ElevenLabs `/with-timestamps` TTS client (gender/name resolver, `anullsrc` exact pause stitch, SHA-256 cached) + dark ambient & procedural foley synth.
- `episodes/<id>/` — auto-discovered (`import.meta.glob`) `script.json` + `scene.ts`.

## Commands
- `npm run dev` — interactive studio preview with scrubber (`?episode=ep01-o-homem-do-circulo`).
- `npm run verify` — `tsc --noEmit && vitest run && vite build`.
- `npm run render -- <episodeId> [--draft] [--fps=30]` — deterministic Playwright + FFmpeg render to `output/<episodeId>.mp4`.
- `npm run tts:voices` — list ElevenLabs voices using env / `.env`.

## Invariants
- Keep `src/engine/timeline.ts` pure (zero Three.js/DOM imports).
- Use lofted anatomical PS1/PS2 edge-loop topology for all characters (distinct refined female and male silhouettes; zero crude box-stack humanoids).
- Keep all animations deterministic as a pure function of `window.seek(tSec)`.
- Never use `innerHTML` for captions, overlays, or callout pins.
- Never commit `.env`, `output/`, `episodes/*/.cache/`, `*.mp4`, `*.wav`, or `*.mp3`.
- Hard cap: max 1 fix retry on verify failure before reporting exact 3-line error.
