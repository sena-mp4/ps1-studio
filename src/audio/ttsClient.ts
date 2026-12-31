import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import 'dotenv/config';
import {
  buildDraftWordTimings,
  convertElevenLabsAlignmentToWords,
  type ElevenLabsAlignment,
  type EpisodeScript,
  type WordTiming,
} from '../engine/timeline.ts';
import { generateDraftCadenceWav } from './sfxSynth.ts';

export interface ElevenLabsVoiceEntry {
  voice_id: string;
  name: string;
  category?: string;
}

export interface GeneratedAudioResult {
  audioPath: string;
  words: WordTiming[];
  durationSec: number;
  provider: 'elevenlabs' | 'draft';
  resolvedVoiceId?: string;
  resolvedVoiceName?: string;
  cacheHits: number;
  apiCalls: number;
}

interface CachedBeatMeta {
  words: WordTiming[];
  durationSec: number;
}

interface CachedVoiceResolution {
  voiceId: string;
  voiceName: string;
}

interface ElevenLabsTimestampResponse {
  audio_base64: string;
  alignment?: ElevenLabsAlignment;
  normalized_alignment?: ElevenLabsAlignment;
}

function sha256(input: string): string {
  return crypto.createHash('sha256').update(input).digest('hex').slice(0, 20);
}

/**
 * Pure helper: resolves an ElevenLabs voice by case-insensitive exact name match.
 */
export function matchVoiceByName(
  voices: ElevenLabsVoiceEntry[],
  targetName: string,
): ElevenLabsVoiceEntry | null {
  const needle = targetName.trim().toLowerCase();
  if (!needle) return null;
  const exact = voices.find((v) => v.name.trim().toLowerCase() === needle);
  if (exact) return exact;
  return voices.find((v) => v.name.trim().toLowerCase().startsWith(needle)) ?? null;
}

function getAudioDurationSec(filePath: string): number {
  const out = execFileSync(
    'ffprobe',
    [
      '-v',
      'error',
      '-show_entries',
      'format=duration',
      '-of',
      'default=noprint_wrappers=1:nokey=1',
      filePath,
    ],
    { encoding: 'utf8' },
  ).trim();
  const parsed = Number(out);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0.8;
}

/**
 * Resolves a voice_id from explicit config, env, or ElevenLabs /v1/voices lookup by voiceName.
 * Never logs or persists API keys.
 */
async function resolveVoiceId(
  apiKey: string,
  cacheDir: string,
  script: EpisodeScript,
): Promise<{ voiceId: string; voiceName: string }> {
  const explicitId = (script.voice.voiceId ?? process.env.ELEVENLABS_VOICE_ID ?? '').trim();
  const targetName = script.voice.voiceName?.trim();

  if (explicitId && !targetName) {
    return { voiceId: explicitId, voiceName: explicitId };
  }

  const desiredName = targetName || 'Sena';
  const cacheFile = path.join(cacheDir, `voice-${sha256(desiredName.toLowerCase())}.json`);
  if (fs.existsSync(cacheFile)) {
    const cached = JSON.parse(fs.readFileSync(cacheFile, 'utf8')) as CachedVoiceResolution;
    if (cached.voiceId) return cached;
  }

  const res = await fetch('https://api.elevenlabs.io/v1/voices', {
    headers: { 'xi-api-key': apiKey },
  });
  if (!res.ok) {
    throw new Error(`ElevenLabs voice lookup failed (${res.status}).`);
  }

  const data = (await res.json()) as { voices?: ElevenLabsVoiceEntry[] };
  const voices = Array.isArray(data?.voices) ? data.voices : [];
  const matched = matchVoiceByName(voices, desiredName);

  if (matched) {
    const entry: CachedVoiceResolution = {
      voiceId: matched.voice_id,
      voiceName: matched.name,
    };
    fs.writeFileSync(cacheFile, JSON.stringify(entry, null, 2));
    return entry;
  }

  if (explicitId) {
    return { voiceId: explicitId, voiceName: explicitId };
  }

  const available = voices.map((v) => v.name).slice(0, 12).join(', ');
  throw new Error(
    `ElevenLabs voice "${desiredName}" not found. Available sample: ${available || '(none)'}.`,
  );
}

/**
 * Generates or reuses cached narration audio and exact word timings for an episode.
 */
export async function generateEpisodeAudio(
  episodeDir: string,
  script: EpisodeScript,
  options?: { forceDraft?: boolean },
): Promise<GeneratedAudioResult> {
  const cacheDir = path.join(episodeDir, '.cache');
  fs.mkdirSync(cacheDir, { recursive: true });

  const provider = options?.forceDraft ? 'draft' : script.voice.provider;

  if (provider === 'draft') {
    const { words, durationSec } = buildDraftWordTimings(script.beats);
    const audioPath = path.join(cacheDir, 'draft-narration.wav');
    generateDraftCadenceWav(words, durationSec, audioPath);
    fs.writeFileSync(
      path.join(cacheDir, 'timings.json'),
      JSON.stringify({ provider: 'draft', durationSec, words }, null, 2),
    );
    return { audioPath, words, durationSec, provider: 'draft', cacheHits: 0, apiCalls: 0 };
  }

  const apiKey = process.env.ELEVENLABS_API_KEY?.trim();
  const modelId = (script.voice.modelId ?? process.env.ELEVENLABS_MODEL_ID ?? 'eleven_multilingual_v2').trim();

  if (!apiKey) {
    throw new Error(
      'ELEVENLABS_API_KEY is missing. Add it to .env / Windows env or run with --draft for a free local render.',
    );
  }

  const resolved = await resolveVoiceId(apiKey, cacheDir, script);
  const voiceId = resolved.voiceId;

  let cacheHits = 0;
  let apiCalls = 0;
  const beatFiles: string[] = [];
  const allWords: WordTiming[] = [];
  let offsetSec = 0;

  for (const beat of script.beats) {
    const keyHash = sha256(`${voiceId}|${modelId}|${beat.text}`);
    const mp3Path = path.join(cacheDir, `${beat.id}-${keyHash}.mp3`);
    const metaPath = path.join(cacheDir, `${beat.id}-${keyHash}.json`);

    let meta: CachedBeatMeta;
    if (fs.existsSync(mp3Path) && fs.existsSync(metaPath)) {
      cacheHits++;
      meta = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as CachedBeatMeta;
    } else {
      apiCalls++;
      const url = `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}/with-timestamps`;
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'xi-api-key': apiKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          text: beat.text,
          model_id: modelId,
        }),
      });

      if (!res.ok) {
        const detail = await res.text().catch(() => '');
        throw new Error(`ElevenLabs TTS failed (${res.status}): ${detail.slice(0, 240)}`);
      }

      const payload = (await res.json()) as ElevenLabsTimestampResponse;
      const audioBuf = Buffer.from(payload.audio_base64, 'base64');
      fs.writeFileSync(mp3Path, audioBuf);

      const alignment = payload.alignment ?? payload.normalized_alignment;
      const rawWords = alignment
        ? convertElevenLabsAlignmentToWords(alignment, beat.id, 0)
        : buildDraftWordTimings([beat]).words;
      const durationSec = getAudioDurationSec(mp3Path);

      meta = { words: rawWords, durationSec };
      fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2));
    }

    beatFiles.push(mp3Path);
    for (const w of meta.words) {
      allWords.push({
        word: w.word,
        beatId: beat.id,
        startSec: Number((w.startSec + offsetSec).toFixed(4)),
        endSec: Number((w.endSec + offsetSec).toFixed(4)),
      });
    }
    offsetSec += meta.durationSec + (beat.pauseAfterSec ?? 0.25);
  }

  // Stitch beat MP3s with FFmpeg into a single narration track
  const stitchedPath = path.join(cacheDir, 'narration.mp3');
  const concatListPath = path.join(cacheDir, 'concat.txt');
  const lines: string[] = [];

  for (let i = 0; i < beatFiles.length; i++) {
    const abs = beatFiles[i]!.replace(/\\/g, '/').replace(/'/g, "'\\''");
    lines.push(`file '${abs}'`);
  }
  fs.writeFileSync(concatListPath, lines.join('\n'));

  execFileSync(
    'ffmpeg',
    ['-y', '-f', 'concat', '-safe', '0', '-i', concatListPath, '-c:a', 'libmp3lame', '-q:a', '2', stitchedPath],
    { stdio: 'pipe' },
  );

  const durationSec = Number(Math.max(getAudioDurationSec(stitchedPath) + 0.3, offsetSec).toFixed(4));
  fs.writeFileSync(
    path.join(cacheDir, 'timings.json'),
    JSON.stringify(
      {
        provider: 'elevenlabs',
        voiceName: resolved.voiceName,
        voiceId: resolved.voiceId,
        durationSec,
        words: allWords,
      },
      null,
      2,
    ),
  );

  return {
    audioPath: stitchedPath,
    words: allWords,
    durationSec,
    provider: 'elevenlabs',
    resolvedVoiceId: resolved.voiceId,
    resolvedVoiceName: resolved.voiceName,
    cacheHits,
    apiCalls,
  };
}
