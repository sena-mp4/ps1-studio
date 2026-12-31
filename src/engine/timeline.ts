export type PoseName =
  | 'idle'
  | 'explain'
  | 'point'
  | 'excited'
  | 'thinking'
  | 'surprised';

export type StageId = 'studio' | 'forest-fog' | 'diorama' | 'storm-night';

export type OverlayType = 'none' | 'title' | 'cctv' | 'odometer' | 'flood';

export type CameraPreset =
  | 'hero'
  | 'closeup'
  | 'cutaway'
  | 'wide'
  | 'over-shoulder'
  | 'presenter-intro'
  | 'aerial-circle'
  | 'low-branches'
  | 'side-track'
  | 'diorama'
  | 'cctv-robot'
  | 'storm-reveal'
  | 'ghost-echo'
  | 'dice-closeup'
  | 'loop-outro';

export type SfxCueName =
  | 'pop'
  | 'slice'
  | 'whoosh'
  | 'ding'
  | 'wind'
  | 'bell'
  | 'pixelBurst'
  | 'barrierZap'
  | 'footsteps'
  | 'tickingOdometer'
  | 'woodCrack'
  | 'cctvBeep'
  | 'staticBurst'
  | 'rain'
  | 'thunder'
  | 'gunshotMuffled'
  | 'crumble'
  | 'diceRoll'
  | 'saveChime';

export interface SfxCueItem {
  name: SfxCueName;
  offsetSec?: number;
  volume?: number;
}

export interface CalloutLabel {
  id: string;
  text: string;
  /** Local 3D anchor on the cutaway prop or stage */
  anchor: [number, number, number];
  /** Offset in virtual 270x480 screen pixels */
  offsetPx?: [number, number];
  /** 0..1 progress threshold within the beat to appear */
  showAt?: number;
}

export interface ScriptBeat {
  id: string;
  text: string;
  pose: PoseName;
  stage?: StageId;
  eraLabel?: string;
  overlay?: OverlayType;
  goldPhrases?: string[];
  emphasis?: 'normal' | 'gold';
  fx?: string[];
  cameraPreset?: CameraPreset;
  /** Target cutaway open amount (0 = closed, 1 = sliced open) */
  cutaway?: number;
  labels?: CalloutLabel[];
  sfx?: SfxCueName;
  sfxCues?: SfxCueItem[];
  /** Optional silence gap after beat in seconds */
  pauseAfterSec?: number;
}

export interface ElevenLabsVoiceSettings {
  stability?: number;
  similarity_boost?: number;
  style?: number;
  use_speaker_boost?: boolean;
}

export interface EpisodeVoiceConfig {
  provider: 'elevenlabs' | 'draft';
  voiceId?: string;
  voiceName?: string;
  voiceGender?: 'female' | 'male';
  preferredVoiceNames?: string[];
  modelId?: string;
  voiceSettings?: ElevenLabsVoiceSettings;
}

export interface EpisodeScript {
  id: string;
  title: string;
  fps?: number;
  /** Optional CRT shader override for the episode */
  crt?: {
    enabled?: boolean;
    curvature?: number;
    scanlineStrength?: number;
    vignetteStrength?: number;
    bezelSize?: number;
  };
  voice: EpisodeVoiceConfig;
  beats: ScriptBeat[];
}

export interface ElevenLabsAlignment {
  characters: string[];
  character_start_times_seconds: number[];
  character_end_times_seconds: number[];
}

export interface WordTiming {
  word: string;
  beatId: string;
  startSec: number;
  endSec: number;
}

export interface CutawayState {
  progress: number;
  prevTarget: number;
  nextTarget: number;
}

export interface ActiveLabelState extends CalloutLabel {
  opacity: number;
}

export interface TimelineFrameState {
  timeSec: number;
  durationSec: number;
  beatIndex: number;
  beat: ScriptBeat;
  beatProgress: number;
  stage: StageId;
  stageProgress: number;
  overlay: OverlayType;
  eraLabel: string | null;
  emphasis: 'normal' | 'gold';
  isGoldCaption: boolean;
  fx: string[];
  previousPose: PoseName;
  activePose: PoseName;
  poseBlend: number;
  activeWord: WordTiming | null;
  activeWordIndex: number;
  captionChunk: WordTiming[];
  mouthOpen: number;
  cutaway: CutawayState;
  labels: ActiveLabelState[];
  cameraPreset: CameraPreset;
}

export interface BeatTimingSpan {
  beat: ScriptBeat;
  index: number;
  startSec: number;
  endSec: number;
}

function clamp01(value: number): number {
  if (value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

function easeOutCubic(t: number): number {
  const u = 1 - clamp01(t);
  return 1 - u * u * u;
}

function easeInOutQuad(t: number): number {
  const x = clamp01(t);
  return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
}

/**
 * Converts ElevenLabs character-level alignment arrays into clean word timings.
 */
export function convertElevenLabsAlignmentToWords(
  alignment: ElevenLabsAlignment,
  beatId: string,
  timeOffsetSec = 0,
): WordTiming[] {
  const { characters, character_start_times_seconds: starts, character_end_times_seconds: ends } =
    alignment;
  const words: WordTiming[] = [];
  let buf = '';
  let wordStart = -1;
  let wordEnd = -1;

  const flush = (): void => {
    const trimmed = buf.trim();
    if (trimmed.length > 0 && wordStart >= 0) {
      words.push({
        word: trimmed,
        beatId,
        startSec: Number((wordStart + timeOffsetSec).toFixed(4)),
        endSec: Number((Math.max(wordEnd, wordStart + 0.04) + timeOffsetSec).toFixed(4)),
      });
    }
    buf = '';
    wordStart = -1;
    wordEnd = -1;
  };

  for (let i = 0; i < characters.length; i++) {
    const ch = characters[i] ?? '';
    const start = starts[i] ?? (wordEnd >= 0 ? wordEnd : 0);
    const end = ends[i] ?? start + 0.04;

    if (/\s/.test(ch)) {
      flush();
    } else {
      if (wordStart < 0) {
        wordStart = start;
      }
      wordEnd = end;
      buf += ch;
    }
  }
  flush();

  return words;
}

/**
 * Deterministic free word timing builder for `--draft` mode.
 */
export function buildDraftWordTimings(
  beats: ScriptBeat[],
  options?: { wordsPerSec?: number; defaultPauseSec?: number },
): { words: WordTiming[]; durationSec: number; beatSpans: BeatTimingSpan[] } {
  const wordsPerSec = options?.wordsPerSec ?? 2.85;
  const defaultPauseSec = options?.defaultPauseSec ?? 0.28;
  const words: WordTiming[] = [];
  const beatSpans: BeatTimingSpan[] = [];
  let cursor = 0.08;

  for (let i = 0; i < beats.length; i++) {
    const beat = beats[i]!;
    const tokens = beat.text
      .split(/\s+/)
      .map((t) => t.trim())
      .filter((t) => t.length > 0);
    const beatStart = cursor;

    for (const token of tokens) {
      const bareLen = token.replace(/[^\p{L}\p{N}]/gu, '').length;
      const baseDur = Math.max(0.18, (1 / wordsPerSec) * (0.72 + Math.min(bareLen, 10) * 0.07));
      const punctPause = /[.!?]$/.test(token) ? 0.16 : /[,;:]$/.test(token) ? 0.09 : 0.02;
      const startSec = cursor;
      const endSec = startSec + baseDur;
      words.push({
        word: token,
        beatId: beat.id,
        startSec: Number(startSec.toFixed(4)),
        endSec: Number(endSec.toFixed(4)),
      });
      cursor = endSec + punctPause;
    }

    const pause = beat.pauseAfterSec ?? defaultPauseSec;
    beatSpans.push({
      beat,
      index: i,
      startSec: Number(beatStart.toFixed(4)),
      endSec: Number((cursor + pause).toFixed(4)),
    });
    cursor += pause;
  }

  return {
    words,
    durationSec: Number(Math.max(0.5, cursor + 0.15).toFixed(4)),
    beatSpans,
  };
}

/**
 * Computes beat time spans from a list of words (works for both ElevenLabs and draft timings).
 */
export function deriveBeatSpans(beats: ScriptBeat[], words: WordTiming[]): BeatTimingSpan[] {
  const spans: BeatTimingSpan[] = [];
  let prevEnd = 0;

  for (let i = 0; i < beats.length; i++) {
    const beat = beats[i]!;
    const beatWords = words.filter((w) => w.beatId === beat.id);
    if (beatWords.length > 0) {
      const first = beatWords[0]!;
      const last = beatWords[beatWords.length - 1]!;
      const startSec = i === 0 ? 0 : Math.max(prevEnd, first.startSec - 0.05);
      const endSec = last.endSec + (beat.pauseAfterSec ?? 0.25);
      spans.push({ beat, index: i, startSec, endSec });
      prevEnd = endSec;
    } else {
      const startSec = prevEnd;
      const endSec = prevEnd + 0.8 + (beat.pauseAfterSec ?? 0.25);
      spans.push({ beat, index: i, startSec, endSec });
      prevEnd = endSec;
    }
  }

  return spans;
}

/**
 * Computes total episode duration from script beats and word timings.
 */
export function getTimelineDuration(beats: ScriptBeat[], words: WordTiming[]): number {
  const spans = deriveBeatSpans(beats, words);
  const lastSpan = spans[spans.length - 1];
  const lastWord = words[words.length - 1];
  return Math.max(0.5, lastSpan?.endSec ?? 0.5, (lastWord?.endSec ?? 0) + 0.35);
}

function normalizeMatchToken(text: string): string {
  return text
    .normalize('NFC')
    .toLocaleLowerCase('pt-BR')
    .replace(/^[.,;:!?"'«»()\[\]—–-]+|[.,;:!?"'«»()\[\]—–-]+$/g, '')
    .trim();
}

/**
 * Pure helper: determines whether the currently displayed caption chunk matches any gold emphasis phrase.
 * Matches full phrase containment inside the beat window around the active word index.
 */
export function isChunkMatchingGoldPhrase(
  beatWords: WordTiming[],
  chunk: WordTiming[],
  goldPhrases?: string[],
  emphasis?: 'normal' | 'gold',
): boolean {
  if (emphasis === 'gold') return true;
  if (!goldPhrases || goldPhrases.length === 0 || chunk.length === 0 || beatWords.length === 0) {
    return false;
  }

  const normBeat = beatWords.map((w) => normalizeMatchToken(w.word));
  const chunkStartIdx = beatWords.findIndex(
    (w) => w.startSec === chunk[0]!.startSec && w.word === chunk[0]!.word,
  );
  if (chunkStartIdx < 0) return false;
  const chunkEndIdx = Math.min(beatWords.length - 1, chunkStartIdx + chunk.length - 1);

  for (const rawPhrase of goldPhrases) {
    const phraseTokens = rawPhrase
      .split(/\s+/)
      .map(normalizeMatchToken)
      .filter((t) => t.length > 0);
    if (phraseTokens.length === 0 || phraseTokens.length > normBeat.length) continue;

    for (let i = 0; i <= normBeat.length - phraseTokens.length; i++) {
      let ok = true;
      for (let j = 0; j < phraseTokens.length; j++) {
        if (normBeat[i + j] !== phraseTokens[j]) {
          ok = false;
          break;
        }
      }
      if (ok) {
        const phraseEnd = i + phraseTokens.length - 1;
        // True if this chunk overlaps the matched gold phrase
        if (chunkEndIdx >= i && chunkStartIdx <= phraseEnd) return true;
      }
    }
  }
  return false;
}

/**
 * Evaluates a deterministic TimelineFrameState at time `tSec`.
 */
export function evaluateTimeline(
  script: EpisodeScript,
  words: WordTiming[],
  tSec: number,
  chunkSize = 3,
): TimelineFrameState {
  const beats = script.beats;
  if (beats.length === 0) {
    throw new Error(`Episode "${script.id}" has no beats.`);
  }

  const spans = deriveBeatSpans(beats, words);
  const durationSec = getTimelineDuration(beats, words);
  const timeSec = Math.max(0, Math.min(tSec, durationSec));

  let activeSpan = spans[0]!;
  for (const span of spans) {
    if (timeSec >= span.startSec) {
      activeSpan = span;
    } else {
      break;
    }
  }

  const beatDuration = Math.max(0.05, activeSpan.endSec - activeSpan.startSec);
  const beatProgress = clamp01((timeSec - activeSpan.startSec) / beatDuration);

  // Resolve stage (inherits previous beat stage if omitted; default 'studio')
  const resolvedStages: StageId[] = [];
  let lastStage: StageId = 'studio';
  for (const b of beats) {
    if (b.stage) lastStage = b.stage;
    resolvedStages.push(lastStage);
  }
  const stage: StageId = resolvedStages[activeSpan.index] ?? 'studio';

  // Continuous stage progress across contiguous beats sharing the same stage
  let stageStartIdx = activeSpan.index;
  while (stageStartIdx > 0 && resolvedStages[stageStartIdx - 1] === stage) stageStartIdx--;
  let stageEndIdx = activeSpan.index;
  while (stageEndIdx < spans.length - 1 && resolvedStages[stageEndIdx + 1] === stage) stageEndIdx++;
  const stageStartSec = spans[stageStartIdx]!.startSec;
  const stageEndSec = spans[stageEndIdx]!.endSec;
  const stageProgress = clamp01((timeSec - stageStartSec) / Math.max(0.05, stageEndSec - stageStartSec));

  const overlay: OverlayType = activeSpan.beat.overlay ?? 'none';
  const eraLabel: string | null = activeSpan.beat.eraLabel ?? null;
  const emphasis: 'normal' | 'gold' = activeSpan.beat.emphasis ?? 'normal';
  const fx: string[] = activeSpan.beat.fx ?? [];

  // Previous beat state for smooth interpolation
  const prevBeat = activeSpan.index > 0 ? beats[activeSpan.index - 1]! : activeSpan.beat;
  const previousPose = prevBeat.pose;
  const activePose = activeSpan.beat.pose;
  const poseBlend = easeOutCubic(Math.min(1, (timeSec - activeSpan.startSec) / 0.28));

  // Cutaway progress smoothly transitions between previous beat target and current beat target
  let prevCutaway = 0;
  for (let i = 0; i < activeSpan.index; i++) {
    const val = beats[i]!.cutaway;
    if (typeof val === 'number') prevCutaway = val;
  }
  const nextCutaway =
    typeof activeSpan.beat.cutaway === 'number' ? activeSpan.beat.cutaway : prevCutaway;
  const cutawayT = easeInOutQuad(Math.min(1, (timeSec - activeSpan.startSec) / 0.65));
  const cutawayProgress = prevCutaway + (nextCutaway - prevCutaway) * cutawayT;

  // Active word & caption chunk
  let activeWordIndex = -1;
  for (let i = 0; i < words.length; i++) {
    const w = words[i]!;
    if (timeSec >= w.startSec && timeSec <= w.endSec) {
      activeWordIndex = i;
      break;
    }
    if (w.startSec <= timeSec) {
      activeWordIndex = i;
    }
  }

  const activeWord =
    activeWordIndex >= 0 &&
    words[activeWordIndex] &&
    timeSec >= words[activeWordIndex]!.startSec &&
    timeSec <= words[activeWordIndex]!.endSec
      ? words[activeWordIndex]!
      : null;

  // Caption chunk scoped to the active beat words
  const beatWordIndices: number[] = [];
  for (let i = 0; i < words.length; i++) {
    if (words[i]!.beatId === activeSpan.beat.id) beatWordIndices.push(i);
  }
  const beatWords = beatWordIndices.map((idx) => words[idx]!).filter(Boolean);

  let captionChunk: WordTiming[] = [];
  if (beatWordIndices.length > 0) {
    const localIdx =
      activeWordIndex >= 0 ? Math.max(0, beatWordIndices.indexOf(activeWordIndex)) : 0;
    const chunkStartLocal = Math.floor(localIdx / chunkSize) * chunkSize;
    const sliceIndices = beatWordIndices.slice(chunkStartLocal, chunkStartLocal + chunkSize);
    captionChunk = sliceIndices.map((idx) => words[idx]!).filter(Boolean);
  }

  const isGoldCaption = isChunkMatchingGoldPhrase(
    beatWords,
    captionChunk,
    activeSpan.beat.goldPhrases,
    emphasis,
  );

  // Smooth syllable-style lip-sync envelope
  let mouthOpen = 0;
  if (activeWord) {
    const wordDur = Math.max(0.06, activeWord.endSec - activeWord.startSec);
    const localT = clamp01((timeSec - activeWord.startSec) / wordDur);
    const syllableCount = Math.max(1, Math.min(4, Math.ceil(activeWord.word.length / 3)));
    const pulse = Math.abs(Math.sin(localT * Math.PI * syllableCount));
    const envelope = Math.sin(localT * Math.PI);
    mouthOpen = clamp01((0.3 + 0.7 * pulse) * Math.max(0.35, envelope));
  }

  // Active labels
  const labels: ActiveLabelState[] = (activeSpan.beat.labels ?? []).map((label) => {
    const showAt = label.showAt ?? 0.2;
    const opacity = clamp01((beatProgress - showAt) / 0.1);
    return { ...label, opacity };
  });

  // Camera preset inherits previous if unspecified
  let cameraPreset: CameraPreset = 'hero';
  for (let i = 0; i <= activeSpan.index; i++) {
    const preset = beats[i]!.cameraPreset;
    if (preset) cameraPreset = preset;
  }

  return {
    timeSec,
    durationSec,
    beatIndex: activeSpan.index,
    beat: activeSpan.beat,
    beatProgress,
    stage,
    stageProgress,
    overlay,
    eraLabel,
    emphasis,
    isGoldCaption,
    fx,
    previousPose,
    activePose,
    poseBlend,
    activeWord,
    activeWordIndex,
    captionChunk,
    mouthOpen,
    cutaway: {
      progress: cutawayProgress,
      prevTarget: prevCutaway,
      nextTarget: nextCutaway,
    },
    labels,
    cameraPreset,
  };
}
