# PS1 Studio

Code-driven **PlayStation 1-style vertical 3D explainer video studio** (`9:16`, `1080x1920` MP4 for TikTok, Reels, and Shorts).

Instead of screen recording, scenes expose a deterministic `window.seek(tSec)` hook. Headless Playwright captures crisp `270x480` frames and FFmpeg upscales 4x using nearest-neighbor (`flags=neighbor`) into razor-sharp `1080x1920` video mixed with narration and procedural retro SFX.

## Pillars
- Faceted low-poly geometry (`flatShading: true`) + crisp retro 3-point lighting
- Procedural `64x64` pixel-art `<canvas>` textures (`NearestFilter`, zero mipmaps)
- Internal `270x480` render target upscaled 4x crisp with `image-rendering: pixelated`
- Clip-space **PS1 vertex snapping** + **4x4 Bayer ordered dithering** & color quantization
- Reusable **Cutaway ("slice-in-half")** prop system with 3D-to-2D callout labels
- Swappable **`Ps1ActorRig`** interface for custom mascots

## Setup

```bash
npm install
npx playwright install chromium
```

Ensure `ffmpeg` and `ffprobe` are installed and available on `PATH`.

### ElevenLabs TTS (optional for `--draft` mode)
Copy `.env.example` to `.env` and fill in your credentials:

```env
ELEVENLABS_API_KEY=your_api_key
ELEVENLABS_VOICE_ID=your_voice_id
ELEVENLABS_MODEL_ID=eleven_multilingual_v2
```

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

Free local draft render (no API credits required):

```bash
npm run render -- ep01-demo --draft
```

Production render with ElevenLabs narration:

```bash
npm run render -- ep01-demo
```

Verification gate:

```bash
npm run verify
```

Output is written to `output/<episodeId>.mp4`.
