# PS1 Studio

Code-driven **PlayStation 1 / Y2K gothic vertical 3D explainer video studio** (`9:16`, `1080x1920` MP4 for TikTok, Reels, and Shorts).

Instead of screen recording, scenes expose a deterministic `window.seek(tSec)` hook. Headless Playwright captures crisp `270x480` frames and FFmpeg upscales 4x using nearest-neighbor (`flags=neighbor`) into razor-sharp `1080x1920` video mixed with narration, subtle ambient bed, and warm retro SFX.

## Pillars
- **Authentic Raw PS1/Y2K Look** — faceted low-poly silhouettes (`flatShading: true`), hard `BasicShadowMap` shadows, gritty `64x64`/`128x128` pixel-art canvas textures (`NearestFilter`, zero mipmaps), optional ink outlines for legacy demos
- **Light CRT Post-Processing** — subtle rounded corners, matte-black TV bezel, delicate horizontal scanlines, edge vignette, Bayer 4x4 ordered dithering, and per-stage color grading (`re4-sepia`, `starry-diorama`, `re4-storm`)
- **Lofted Anatomical PS1/PS2 Characters** — edge-loop `BufferGeometry` rigs (`presenterV2.ts` female, `ps1Npc.ts` male cast with 6 historical/tactical variants, legacy `archivistActor.ts`)
- **Watertight Sculta Assets** — `.sculta` -> `.glb` hero props (`wooden-rifle-left/right.glb`, `stone-spider-robot.glb`, `menhir-stone.glb`, `bone-dice.glb`, plus demo assets)
- **3-Stage Storyboard, FX & Overlays** — rapid camera cuts, pixel bursts, barrier grid, ghost echoes, rain sheets, lightning, floating water mirror + orbiting bees, Title Card, CCTV HUD, Golden Era Odometer, Climax Flood, and gold-emphasis UTF-8 PT-BR captions
- **3-Layer Audio Engine** — ElevenLabs `/with-timestamps` TTS with `voiceGender` / `preferredVoiceNames` / `voiceName` auto-resolve, SHA-256 beat caching, sample-accurate FFmpeg `anullsrc` pause stitching, multi-act dark ambient + minor piano bed, and procedural foley SFX
- Auto-discovered episodes via `import.meta.glob` (`ep01-o-homem-do-circulo`, `ep01-demo`, `ep02-demo`)

## Setup

```bash
npm install
npx playwright install chromium
```

Ensure `ffmpeg` and `ffprobe` are installed and available on `PATH`.

### ElevenLabs TTS (optional for `--draft` mode)
Set `ELEVENLABS_API_KEY` in your Windows environment or `.env` (see `.env.example`).
You can specify either `ELEVENLABS_VOICE_ID` or `"voiceName": "Sena"` inside `episodes/<id>/script.json` to auto-resolve your voice via `/v1/voices`.

List available voices:

```bash
npm run tts:voices
```

Audio and character-level word alignments are cached by SHA-256 hash inside `episodes/<id>/.cache/` so repeated renders never spend credits twice.

## Usage

Interactive browser preview (with play/pause and timeline scrubber):

```bash
npm run dev
```

Free local draft render (quiet lo-fi pad + muted cadence tap, zero API credits):

```bash
npm run render -- ep01-o-homem-do-circulo --draft
```

Production render with cached ElevenLabs narration:

```bash
npm run render -- ep01-o-homem-do-circulo
```

Verification gate:

```bash
npm run verify
```

Output is written to `output/<episodeId>.mp4`.
