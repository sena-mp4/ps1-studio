import { describe, expect, it } from 'vitest';
import {
  buildStitchSegments,
  DEFAULT_FEMALE_VOICE_PREFERENCES,
  selectVoiceFromList,
  type ElevenLabsVoiceEntry,
} from '../src/audio/ttsClient.ts';
import { resolveEraOdometerIndex } from '../src/engine/overlays.ts';
import { interpolateCameraShot } from '../src/engine/storyboard.ts';
import {
  buildDraftWordTimings,
  evaluateTimeline,
  isChunkMatchingGoldPhrase,
  type EpisodeScript,
} from '../src/engine/timeline.ts';

describe('v2.0 studio engine contracts', () => {
  it('selects Portuguese female first, then natural multilingual female voices, never Sena', () => {
    const baseVoices: ElevenLabsVoiceEntry[] = [
      { voice_id: 'v-sena', name: 'Sena', labels: { gender: 'male', accent: 'pt-brazilian', language: 'pt' } },
      { voice_id: 'v-lily', name: 'Lily - Velvety Actress', labels: { gender: 'female', language: 'en' } },
      { voice_id: 'v-sarah', name: 'Sarah - Mature, Reassuring, Confident', labels: { gender: 'female', language: 'en', use_case: 'entertainment_tv' } },
    ];
    const picked = selectVoiceFromList(baseVoices, {
      provider: 'elevenlabs',
      voiceGender: 'female',
      preferredVoiceNames: DEFAULT_FEMALE_VOICE_PREFERENCES,
    });
    expect(picked?.voice_id).toBe('v-sarah');
    expect(picked?.voice_id).not.toBe('v-sena');

    const withPtFemale: ElevenLabsVoiceEntry[] = [
      ...baseVoices,
      { voice_id: 'v-ptf', name: 'Camila', labels: { gender: 'female', language: 'pt', accent: 'pt-brazilian' } },
    ];
    const pickedPt = selectVoiceFromList(withPtFemale, {
      provider: 'elevenlabs',
      voiceGender: 'female',
      preferredVoiceNames: DEFAULT_FEMALE_VOICE_PREFERENCES,
    });
    expect(pickedPt?.voice_id).toBe('v-ptf');

    // Backward-compatibility: explicit male voiceName "Sena" still resolves
    const pickedSena = selectVoiceFromList(baseVoices, {
      provider: 'elevenlabs',
      voiceName: 'Sena',
    });
    expect(pickedSena?.voice_id).toBe('v-sena');
  });

  it('plans exact anullsrc silence padding segments matching timeline duration within 1ms', () => {
    const { segments, totalDurationSec } = buildStitchSegments(
      [
        { id: 'b1', audioPath: 'b1.wav', durationSec: 4.12, pauseAfterSec: 0.28 },
        { id: 'b2', audioPath: 'b2.wav', durationSec: 5.5, pauseAfterSec: 0.3 },
        { id: 'b3', audioPath: 'b3.wav', durationSec: 3.1, pauseAfterSec: 0 },
      ],
      0.25,
    );
    expect(segments.filter((s) => s.kind === 'silence')).toHaveLength(2);
    expect(totalDurationSec).toBeCloseTo(4.12 + 0.28 + 5.5 + 0.3 + 3.1, 3);
  });

  it('matches Portuguese accented goldPhrases inside caption chunks', () => {
    const beatWords = [
      { word: 'ele', beatId: 'b3', startSec: 0, endSec: 0.2 },
      { word: 'nunca', beatId: 'b3', startSec: 0.2, endSec: 0.4 },
      { word: 'consegue', beatId: 'b3', startSec: 0.4, endSec: 0.6 },
      { word: 'sair', beatId: 'b3', startSec: 0.6, endSec: 0.8 },
      { word: 'dali.', beatId: 'b3', startSec: 0.8, endSec: 1.0 },
    ];
    expect(isChunkMatchingGoldPhrase(beatWords, beatWords.slice(0, 1), ['NUNCA CONSEGUE SAIR DALI'])).toBe(false);
    expect(isChunkMatchingGoldPhrase(beatWords, beatWords.slice(2, 5), ['NUNCA CONSEGUE SAIR DALI'])).toBe(true);
    expect(isChunkMatchingGoldPhrase(beatWords, beatWords.slice(0, 1), [], 'gold')).toBe(true);
  });

  it('evaluates multi-stage timeline state, era odometer, and seamless camera interpolation', () => {
    const script: EpisodeScript = {
      id: 'multi-stage',
      title: 'Multi Stage',
      voice: { provider: 'draft' },
      beats: [
        { id: 'a', text: 'Um dois três.', pose: 'explain', stage: 'forest-fog', overlay: 'title' },
        { id: 'b', text: 'Quatro cinco seis.', pose: 'point', stage: 'diorama', overlay: 'odometer' },
        { id: 'c', text: 'Sete oito.', pose: 'surprised', stage: 'storm-night', goldPhrases: ['SETE OITO'] },
      ],
    };
    const { words, beatSpans } = buildDraftWordTimings(script.beats);
    const s0 = evaluateTimeline(script, words, 0.1, 3);
    expect(s0.stage).toBe('forest-fog');
    expect(s0.overlay).toBe('title');

    const s1 = evaluateTimeline(script, words, beatSpans[1]!.startSec + 0.1, 3);
    expect(s1.stage).toBe('diorama');
    expect(s1.overlay).toBe('odometer');

    const s2 = evaluateTimeline(script, words, beatSpans[2]!.startSec + 0.15, 3);
    expect(s2.stage).toBe('storm-night');
    expect(s2.isGoldCaption).toBe(true);

    expect(resolveEraOdometerIndex(0, 5)).toBe(0);
    expect(resolveEraOdometerIndex(0.99, 5)).toBe(4);

    const camA = { pos: [0, 1, 3] as [number, number, number], look: [0, 1, 0] as [number, number, number], fov: 44 };
    const camB = { pos: [2, 2, 1] as [number, number, number], look: [0, 0, -1] as [number, number, number], fov: 50 };
    expect(interpolateCameraShot(camA, camB, 0).pos).toEqual(camA.pos);
    expect(interpolateCameraShot(camA, camB, 1).pos).toEqual(camB.pos);
  });
});
