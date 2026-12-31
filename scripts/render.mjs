import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { generateAmbientBedWav, generateSfxWav } from '../src/audio/sfxSynth.ts';
import { generateEpisodeAudio } from '../src/audio/ttsClient.ts';
import { deriveBeatSpans } from '../src/engine/timeline.ts';

function parseArgs(argv) {
  let episodeId = 'ep01-demo';
  let draft = false;
  let fpsOverride;

  for (const arg of argv) {
    if (arg === '--draft') {
      draft = true;
    } else if (arg.startsWith('--fps=')) {
      const val = Number(arg.slice('--fps='.length));
      if (Number.isFinite(val) && val > 0 && val <= 60) {
        fpsOverride = Math.round(val);
      }
    } else if (!arg.startsWith('-')) {
      episodeId = arg;
    }
  }
  return { episodeId, draft, fpsOverride };
}

async function waitForServer(url, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Timed out waiting for Vite server at ${url}`);
}

async function main() {
  const { episodeId, draft, fpsOverride } = parseArgs(process.argv.slice(2));
  const rootDir = process.cwd();
  const episodeDir = path.join(rootDir, 'episodes', episodeId);
  const scriptPath = path.join(episodeDir, 'script.json');
  const outDir = path.join(rootDir, 'output');
  const outMp4 = path.join(outDir, `${episodeId}.mp4`);
  const framesDir = path.join(outDir, `.tmp-${episodeId}-frames`);

  if (!fs.existsSync(scriptPath)) {
    throw new Error(`Episode script not found: ${scriptPath}`);
  }

  const script = JSON.parse(fs.readFileSync(scriptPath, 'utf8'));
  const fps = fpsOverride ?? script.fps ?? 30;

  console.log(`[1/5] Generating audio (${draft ? 'draft' : script.voice.provider}) for "${episodeId}"...`);
  const audioResult = await generateEpisodeAudio(episodeDir, script, { forceDraft: draft });
  const voiceTag = audioResult.resolvedVoiceName
    ? `, voice=${audioResult.resolvedVoiceName} (${audioResult.resolvedVoiceId})`
    : '';
  console.log(
    `      Audio ready (${audioResult.durationSec.toFixed(2)}s, ${audioResult.words.length} words, cacheHits=${audioResult.cacheHits}, apiCalls=${audioResult.apiCalls}${voiceTag})`,
  );

  // Build SFX cues aligned to beat starts + subtle moody studio ambient bed
  const sfxDir = path.join(episodeDir, '.cache', 'sfx');
  fs.mkdirSync(sfxDir, { recursive: true });
  const ambientPath = path.join(sfxDir, 'ambient-bed.wav');
  generateAmbientBedWav(audioResult.durationSec, ambientPath);

  const spans = deriveBeatSpans(script.beats, audioResult.words);
  const sfxInputs = [];
  for (const span of spans) {
    const cues = [];
    if (span.beat.sfx) {
      cues.push({ name: span.beat.sfx, offsetSec: 0, volume: 0.22 });
    }
    if (Array.isArray(span.beat.sfxCues)) {
      for (const item of span.beat.sfxCues) {
        cues.push({
          name: item.name,
          offsetSec: item.offsetSec ?? 0,
          volume: item.volume ?? 0.22,
        });
      }
    }
    for (let c = 0; c < cues.length; c++) {
      const cue = cues[c];
      const wavPath = path.join(sfxDir, `${span.beat.id}-${c}-${cue.name}.wav`);
      generateSfxWav(cue.name, wavPath);
      const delayMs = Math.max(0, Math.round((span.startSec + cue.offsetSec) * 1000));
      sfxInputs.push({ path: wavPath, delayMs, volume: cue.volume });
    }
  }

  // Start ephemeral Vite dev server
  const port = 4310 + Math.floor(Math.random() * 400);
  const viteBin = path.join(rootDir, 'node_modules', 'vite', 'bin', 'vite.js');
  console.log(`[2/5] Starting local Vite server on port ${port}...`);
  const viteProc = spawn(process.execPath, [viteBin, '--port', String(port), '--strictPort', '--host', '127.0.0.1'], {
    cwd: rootDir,
    stdio: 'pipe',
  });

  const serverUrl = `http://127.0.0.1:${port}/?episode=${encodeURIComponent(episodeId)}&render=1`;
  let browser = null;

  try {
    await waitForServer(`http://127.0.0.1:${port}/`);

    fs.rmSync(framesDir, { recursive: true, force: true });
    fs.mkdirSync(framesDir, { recursive: true });
    fs.mkdirSync(outDir, { recursive: true });

    console.log('[3/5] Capturing deterministic 270x480 frames via headless Chromium...');
    browser = await chromium.launch({
      headless: true,
      args: [
        '--use-gl=angle',
        '--use-angle=swiftshader',
        '--enable-unsafe-swiftshader',
        '--ignore-gpu-blocklist',
      ],
    });
    const page = await browser.newPage({
      viewport: { width: 270, height: 480 },
      deviceScaleFactor: 1,
    });
    await page.addInitScript((timings) => {
      window.__PS1_TIMINGS__ = timings;
    }, audioResult.words);

    await page.goto(serverUrl, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__PS1_STUDIO_READY__ === true, {
      timeout: 20000,
    });

    const totalFrames = Math.max(1, Math.ceil(audioResult.durationSec * fps));
    for (let i = 0; i < totalFrames; i++) {
      const tSec = i / fps;
      await page.evaluate((t) => window.seek(t), tSec);
      const frameFile = path.join(framesDir, `frame_${String(i).padStart(5, '0')}.png`);
      await page.screenshot({ path: frameFile, animations: 'disabled' });
    }
    console.log(`      Captured ${totalFrames} frames @ ${fps} fps.`);

    console.log('[4/5] Upscaling 4x nearest-neighbor to 1080x1920 MP4 + mixing audio...');
    const ffArgs = [
      '-y',
      '-framerate',
      String(fps),
      '-i',
      path.join(framesDir, 'frame_%05d.png'),
      '-i',
      audioResult.audioPath,
      '-i',
      ambientPath,
    ];
    for (const sfx of sfxInputs) {
      ffArgs.push('-i', sfx.path);
    }

    const totalAudioInputs = 2 + sfxInputs.length;
    const filterParts = [
      '[1:a]volume=1.0[narr]',
      '[2:a]volume=0.095[amb]',
    ];
    const mixLabels = ['[narr]', '[amb]'];
    for (let i = 0; i < sfxInputs.length; i++) {
      const sfx = sfxInputs[i];
      const idx = i + 3;
      const vol = (sfx.volume ?? 0.22).toFixed(2);
      filterParts.push(`[${idx}:a]adelay=${sfx.delayMs}|${sfx.delayMs},volume=${vol}[sfx${i}]`);
      mixLabels.push(`[sfx${i}]`);
    }
    filterParts.push(
      `${mixLabels.join('')}amix=inputs=${totalAudioInputs}:duration=first:dropout_transition=2:normalize=0,alimiter=limit=0.95[aout]`,
    );
    ffArgs.push('-filter_complex', filterParts.join(';'), '-map', '0:v:0', '-map', '[aout]');

    ffArgs.push(
      '-vf',
      'scale=1080:1920:flags=neighbor',
      '-c:v',
      'libx264',
      '-pix_fmt',
      'yuv420p',
      '-crf',
      '18',
      '-r',
      String(fps),
      '-c:a',
      'aac',
      '-b:a',
      '192k',
      '-shortest',
      '-movflags',
      '+faststart',
      outMp4,
    );

    execFileSync('ffmpeg', ffArgs, { stdio: 'pipe' });
    const stat = fs.statSync(outMp4);
    console.log(`[5/5] Done! ${outMp4} (${(stat.size / (1024 * 1024)).toFixed(2)} MB, ${audioResult.durationSec.toFixed(2)}s)`);
  } finally {
    if (browser) {
      await browser.close().catch(() => {});
    }
    viteProc.kill();
    fs.rmSync(framesDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
