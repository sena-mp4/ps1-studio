import { describe, expect, it } from 'vitest';
import {
  buildDraftWordTimings,
  convertElevenLabsAlignmentToWords,
  evaluateTimeline,
  type ElevenLabsAlignment,
  type EpisodeScript,
} from '../src/engine/timeline.ts';

const SAMPLE_SCRIPT: EpisodeScript = {
  id: 'unit-test',
  title: 'Unit Test Episode',
  fps: 30,
  voice: { provider: 'draft' },
  beats: [
    {
      id: 'b1',
      text: 'Hello retro world.',
      pose: 'explain',
      cameraPreset: 'hero',
      cutaway: 0,
    },
    {
      id: 'b2',
      text: 'Now slice it open!',
      pose: 'point',
      cameraPreset: 'cutaway',
      cutaway: 1,
      labels: [{ id: 'core', text: 'CORE', anchor: [0, 0, 0], showAt: 0.2 }],
    },
  ],
};

describe('timeline engine', () => {
  it('converts ElevenLabs character alignment to word timings with offset', () => {
    const alignment: ElevenLabsAlignment = {
      characters: ['H', 'i', ' ', 'P', 'S', '1'],
      character_start_times_seconds: [0.0, 0.08, 0.16, 0.22, 0.3, 0.38],
      character_end_times_seconds: [0.08, 0.16, 0.22, 0.3, 0.38, 0.48],
    };

    const words = convertElevenLabsAlignmentToWords(alignment, 'b1', 1.5);
    expect(words).toHaveLength(2);
    expect(words[0]).toEqual({ word: 'Hi', beatId: 'b1', startSec: 1.5, endSec: 1.66 });
    expect(words[1]).toEqual({ word: 'PS1', beatId: 'b1', startSec: 1.72, endSec: 1.98 });
  });

  it('builds deterministic draft word timings for free previews', () => {
    const draft = buildDraftWordTimings(SAMPLE_SCRIPT.beats);
    expect(draft.words.length).toBe(7);
    expect(draft.durationSec).toBeGreaterThan(2);
    expect(draft.beatSpans).toHaveLength(2);
    expect(draft.beatSpans[0]!.startSec).toBeLessThan(draft.beatSpans[1]!.startSec);
  });

  it('evaluates lip-sync mouthOpen, cutaway interpolation, and caption chunks deterministically', () => {
    const { words, beatSpans } = buildDraftWordTimings(SAMPLE_SCRIPT.beats);

    const midFirstWord = (words[0]!.startSec + words[0]!.endSec) / 2;
    const stateStart = evaluateTimeline(SAMPLE_SCRIPT, words, midFirstWord, 3);
    expect(stateStart.activePose).toBe('explain');
    expect(stateStart.mouthOpen).toBeGreaterThan(0);
    expect(stateStart.cutaway.progress).toBeCloseTo(0, 4);
    expect(stateStart.captionChunk.length).toBeLessThanOrEqual(3);

    const b2Start = beatSpans[1]!.startSec;
    const stateMidCut = evaluateTimeline(SAMPLE_SCRIPT, words, b2Start + 0.3, 3);
    expect(stateMidCut.activePose).toBe('point');
    expect(stateMidCut.cameraPreset).toBe('cutaway');
    expect(stateMidCut.cutaway.progress).toBeGreaterThan(0);
    expect(stateMidCut.cutaway.progress).toBeLessThan(1);

    const stateEnd = evaluateTimeline(SAMPLE_SCRIPT, words, beatSpans[1]!.endSec + 0.5, 3);
    expect(stateEnd.cutaway.progress).toBeCloseTo(1, 3);
    expect(stateEnd.labels[0]?.opacity).toBeGreaterThan(0.9);
  });
});
