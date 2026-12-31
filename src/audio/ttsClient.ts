import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import 'dotenv/config';
import {
  buildDraftWordTimings,
  convertElevenLabsAlignmentToWords,
  type ElevenLabsAlignment,
  type ElevenLabsVoiceSettings,
  type EpisodeScript,
  type EpisodeVoiceConfig,
  type WordTiming,
} from '../engine/timeline.ts';
import { generateDraftCadenceWav } from './sfxSynth.ts';

export interface ElevenLabsVoiceEntry {
  voice_id: string;
  name: string;
  category?: string;
  labels?: {
    gender?: string;
    accent?: string;
    language?: string;
    description?: string;
    use_case?: string;
    age?: string;
  };
  verified_languages?: Array<{ language?: string }>;
}

export const DEFAULT_FEMALE_VOICE_PREFERENCES = [
  'Sarah',
  'Laura',
  'Lily',
  'Jessica',
  'Charlotte',
  'Aria',
  'Matilda',
  'Rachel',
];

export const DEFAULT_VOICE_SETTINGS: Required<ElevenLabsVoiceSettings> = {
  stability: 0.44,
  similarity_boost: 0.78,
  style: 0.14,
  use_speaker_boost: true,
};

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

export interface StitchSegment {
  kind: 'audio' | 'silence';
  path?: string;
  durationSec: number;
  beatId?: string;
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
 * Pure helper: resolves an ElevenLabs voice by case-insensitive exact or prefix name match.
 */
export function matchVoiceByName(
  voices: ElevenLabsVoiceEntry[],
  targetName: string,
): ElevenLabsVoiceEntry | null {
  const needle = targetName.trim().toLowerCase();
  if (!needle) return null;
  const exact = voices.find((v) => v.name.trim().toLowerCase() === needle);
  if (exact) return exact;
  return (
    voices.find((v) => {
      const lower = v.name.trim().toLowerCase();
      return (
        lower === needle ||
        lower.startsWith(`${needle} `) ||
        lower.startsWith(`${needle}-`) ||
        lower.startsWith(needle)
      );
    }) ?? null
  );
}

function isPortugueseVoice(voice: ElevenLabsVoiceEntry): boolean {
  const lang = (voice.labels?.language ?? '').toLowerCase();
  const accent = (voice.labels?.accent ?? '').toLowerCase();
  if (lang === 'pt' || lang === 'pt-br' || lang.includes('portug')) return true;
  if (accent.includes('pt') || accent.includes('brazil') || accent.includes('portug')) return true;
  return Boolean(
    voice.verified_languages?.some((entry) => (entry.language ?? '').toLowerCase().startsWith('pt')),
  );
}

/**
 * Pure helper: selects the best ElevenLabs voice matching explicit name, gender, and preferences.
 * For female presenters, prioritizes Portuguese female voices, then preferred multilingual female names.
 */
export function selectVoiceFromList(
  voices: ElevenLabsVoiceEntry[],
  voiceConfig: EpisodeVoiceConfig,
): ElevenLabsVoiceEntry | null {
  if (voices.length === 0) return null;

  const explicitName = voiceConfig.voiceName?.trim();
  if (explicitName) {
    const byName = matchVoiceByName(voices, explicitName);
    if (byName) return byName;
  }

  const gender = voiceConfig.voiceGender;
  const preferred =
    voiceConfig.preferredVoiceNames && voiceConfig.preferredVoiceNames.length > 0
      ? voiceConfig.preferredVoiceNames
      : gender === 'female'
        ? DEFAULT_FEMALE_VOICE_PREFERENCES
        : [];

  if (gender === 'female') {
    const females = voices.filter((v) => (v.labels?.gender ?? '').toLowerCase() === 'female');
    const ptFemale = females.find(isPortugueseVoice);
    if (ptFemale) return ptFemale;

    for (const name of preferred) {
      const match = matchVoiceByName(females, name);
      if (match) return match;
    }

    const naturalTone = females.find((v) => {
      const uc = (v.labels?.use_case ?? '').toLowerCase();
      return (
        uc.includes('narrative') ||
        uc.includes('entertainment') ||
        uc.includes('conversational') ||
        uc.includes('informative')
      );
    });
    return naturalTone ?? females[0] ?? null;
  }

  if (gender === 'male') {
    const males = voices.filter((v) => (v.labels?.gender ?? '').toLowerCase() === 'male');
    for (const name of preferred) {
      const match = matchVoiceByName(males, name);
      if (match) return match;
    }
    const ptMale = males.find(isPortugueseVoice);
    return ptMale ?? males[0] ?? null;
  }

  for (const name of preferred) {
    const match = matchVoiceByName(voices, name);
    if (match) return match;
  }

  return matchVoiceByName(voices, 'Sena') ?? voices[0] ?? null;
}

/**
 * Pure helper: plans exact beat audio + silence padding segments so final narration duration
 * matches timeline span sums without cumulative drift.
 */
export function buildStitchSegments(
  beats: Array<{ id: string; audioPath: string; durationSec: number; pauseAfterSec?: number }>,
  defaultPauseSec = 0.25,
  tailLeadSec = 0,
): { segments: StitchSegment[]; totalDurationSec: number } {
  const segments: StitchSegment[] = [];
  let total = 0;

  for (const beat of beats) {
    const dur = Math.max(0.05, beat.durationSec);
    segments.push({ kind: 'audio', path: beat.audioPath, durationSec: dur, beatId: beat.id });
    total += dur;

    const pause = Math.max(0, beat.pauseAfterSec ?? defaultPauseSec);
    if (pause > 0.005) {
      segments.push({ kind: 'silence', durationSec: pause, beatId: beat.id });
      total += pause;
    }
  }

  if (tailLeadSec > 0.005) {
    segments.push({ kind: 'silence', durationSec: tailLeadSec });
    total += tailLeadSec;
  }

  return { segments, totalDurationSec: Number(total.toFixed(4)) };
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
 * Resolves a voice_id from explicit config, env, or ElevenLabs /v1/voices lookup.
 * Supports voiceName, voiceGender ('female' | 'male'), and preferredVoiceNames.
 * Never logs or persists API keys.
 */
async function resolveVoiceId(
  apiKey: string,
  cacheDir: string,
  script: EpisodeScript,
): Promise<{ voiceId: string; voiceName: string }> {
  const explicitId = (script.voice.voiceId ?? process.env.ELEVENLABS_VOICE_ID ?? '').trim();
  const targetName = script.voice.voiceName?.trim();
  const hasGenderOrPrefs = Boolean(
    script.voice.voiceGender || (script.voice.preferredVoiceNames?.length ?? 0) > 0,
  );

  if (explicitId && !targetName && !hasGenderOrPrefs) {
    return { voiceId: explicitId, voiceName: explicitId };
  }

  const cacheDescriptor = JSON.stringify({
    name: targetName ?? '',
    gender: script.voice.voiceGender ?? '',
    prefs: script.voice.preferredVoiceNames ?? [],
  });
  const cacheFile = path.join(cacheDir, `voice-${sha256(cacheDescriptor)}.json`);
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
  const matched = selectVoiceFromList(voices, script.voice);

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
    `No matching ElevenLabs voice found for gender=${script.voice.voiceGender ?? 'any'} name=${targetName ?? 'auto'}. Sample: ${available || '(none)'}.`,
  );
}

/**
 * Normalizes a beat MP3 to exact 44.1kHz mono PCM WAV so concat has zero MP3 frame-padding drift.
 */
function ensureNormalizedWav(mp3Path: string, wavPath: string): void {
  if (fs.existsSync(wavPath) && fs.statSync(wavPath).mtimeMs >= fs.statSync(mp3Path).mtimeMs) {
    return;
  }
  execFileSync(
    'ffmpeg',
    [
      '-y',
      '-i',
      mp3Path,
      '-ar',
      '44100',
      '-ac',
      '1',
      '-c:a',
      'pcm_s16le',
      wavPath,
    ],
    { stdio: 'pipe' },
  );
}

/**
 * Generates an exact-duration silence PCM WAV using FFmpeg anullsrc.
 */
function ensureSilenceWav(durationSec: number, outPath: string): void {
  const safeDur = Math.max(0.01, Number(durationSec.toFixed(4)));
  execFileSync(
    'ffmpeg',
    [
      '-y',
      '-f',
      'lavfi',
      '-i',
      'anullsrc=r=44100:cl=mono',
      '-t',
      String(safeDur),
      '-c:a',
      'pcm_s16le',
      outPath,
    ],
    { stdio: 'pipe' },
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
  const modelId = (
    script.voice.modelId ??
    process.env.ELEVENLABS_MODEL_ID ??
    'eleven_multilingual_v2'
  ).trim();
  const voiceSettings: Required<ElevenLabsVoiceSettings> = {
    ...DEFAULT_VOICE_SETTINGS,
    ...(script.voice.voiceSettings ?? {}),
  };

  if (!apiKey) {
    throw new Error(
      'ELEVENLABS_API_KEY is missing. Add it to .env / Windows env or run with --draft for a free local render.',
    );
  }

  const resolved = await resolveVoiceId(apiKey, cacheDir, script);
  const voiceId = resolved.voiceId;

  let cacheHits = 0;
  let apiCalls = 0;
  const beatAudioMeta: Array<{ id: string; audioPath: string; durationSec: number; pauseAfterSec?: number }> = [];
  const allWords: WordTiming[] = [];
  let offsetSec = 0;

  for (const beat of script.beats) {
    const keyHash = sha256(
      `${voiceId}|${modelId}|${JSON.stringify(voiceSettings)}|${beat.text}`,
    );
    const mp3Path = path.join(cacheDir, `${beat.id}-${keyHash}.mp3`);
    const wavPath = path.join(cacheDir, `${beat.id}-${keyHash}.wav`);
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
          voice_settings: voiceSettings,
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
      ensureNormalizedWav(mp3Path, wavPath);
      const durationSec = getAudioDurationSec(wavPath);

      meta = { words: rawWords, durationSec };
      fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2));
    }

    ensureNormalizedWav(mp3Path, wavPath);
    const exactBeatDur = getAudioDurationSec(wavPath);
    beatAudioMeta.push({
      id: beat.id,
      audioPath: wavPath,
      durationSec: exactBeatDur,
      pauseAfterSec: beat.pauseAfterSec,
    });

    for (const w of meta.words) {
      allWords.push({
        word: w.word,
        beatId: beat.id,
        startSec: Number((w.startSec + offsetSec).toFixed(4)),
        endSec: Number((w.endSec + offsetSec).toFixed(4)),
      });
    }
    offsetSec += exactBeatDur + Math.max(0, beat.pauseAfterSec ?? 0.25);
  }

  // Build sample-accurate WAV concat list with exact anullsrc pause segments
  const { segments } = buildStitchSegments(beatAudioMeta, 0.25, 0);
  const concatListPath = path.join(cacheDir, 'concat.txt');
  const lines: string[] = [];
  const silenceDir = path.join(cacheDir, 'silence');
  fs.mkdirSync(silenceDir, { recursive: true });

  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i]!;
    let segPath = seg.path ?? '';
    if (seg.kind === 'silence') {
      const durMs = Math.round(seg.durationSec * 1000);
      segPath = path.join(silenceDir, `sil-${durMs}ms.wav`);
      if (!fs.existsSync(segPath)) {
        ensureSilenceWav(seg.durationSec, segPath);
      }
    }
    const abs = segPath.replace(/\\/g, '/').replace(/'/g, "'\\''");
    lines.push(`file '${abs}'`);
  }
  fs.writeFileSync(concatListPath, lines.join('\n'));

  const stitchedPath = path.join(cacheDir, 'narration.wav');
  execFileSync(
    'ffmpeg',
    ['-y', '-f', 'concat', '-safe', '0', '-i', concatListPath, '-ar', '44100', '-ac', '1', '-c:a', 'pcm_s16le', stitchedPath],
    { stdio: 'pipe' },
  );

  const exactAudioDuration = getAudioDurationSec(stitchedPath);
  const durationSec = Number(exactAudioDuration.toFixed(4));
  fs.writeFileSync(
    path.join(cacheDir, 'timings.json'),
    JSON.stringify(
      {
        provider: 'elevenlabs',
        voiceName: resolved.voiceName,
        voiceId: resolved.voiceId,
        modelId,
        voiceSettings,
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
