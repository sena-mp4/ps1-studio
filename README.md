# PS1 Studio

Code-driven **PlayStation 1 / Y2K gothic vertical 3D explainer video studio** (`9:16`, `1080x1920` MP4 for TikTok, Reels, and Shorts).

Instead of screen recording, scenes expose a deterministic `window.seek(tSec)` hook. Headless Playwright captures crisp `270x480` frames and FFmpeg upscales 4x using nearest-neighbor (`flags=neighbor`) into razor-sharp `1080x1920` video mixed with narration, subtle ambient bed, and warm retro SFX.

## Pillars
- Faceted low-poly geometry (`flatShading: true`), hard `BasicShadowMap` shadows, and high-contrast 3-point lighting
- **Inverted-hull ink outlines** locked to the exact PS1 clip-space vertex-snapping grid
- Watertight **Sculta** (`.sculta` -> `.glb`) cutaway hemispheres, core, and brutalist pedestal assets
- Original Y2K / PS1 / RE4 gothic **Archivist** mascot (`Ps1ActorRig`) with `64x64` pixel-art face, periodic blinking, and lip-sync
- **4x4 Bayer ordered dithering**, color quantization, and safe-area clamped UTF-8 Portuguese captions & callout pins
- Auto-discovered episodes via `import.meta.glob` (`ep01-demo`, `ep02-demo`, and future episodes)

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
npm run render -- ep02-demo --draft
```

Production render with cached ElevenLabs narration:

```bash
npm run render -- ep02-demo
```

Verification gate:

```bash
npm run verify
```

Output is written to `output/<episodeId>.mp4`.
