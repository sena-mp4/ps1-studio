import { describe, expect, it } from 'vitest';
import { matchVoiceByName } from '../src/audio/ttsClient.ts';
import { formatCaptionWord } from '../src/engine/captions.ts';
import { clampCalloutPosition, computeCutawayTransform } from '../src/props/cutawayProp.ts';

describe('slice 2 studio helpers', () => {
  it('matches ElevenLabs voices by name case-insensitively', () => {
    const voices = [
      { voice_id: 'v-1', name: 'Roger - Laid-Back' },
      { voice_id: 'v-sena', name: 'Sena' },
      { voice_id: 'v-2', name: 'Alice' },
    ];
    expect(matchVoiceByName(voices, 'sena')?.voice_id).toBe('v-sena');
    expect(matchVoiceByName(voices, '  SENA ')?.voice_id).toBe('v-sena');
    expect(matchVoiceByName(voices, 'roger')?.voice_id).toBe('v-1');
    expect(matchVoiceByName(voices, 'nonexistent')).toBeNull();
  });

  it('clamps projected 3D callout labels strictly inside safe 9:16 margins', () => {
    const leftEdge = clampCalloutPosition(-12, 10, 270, 480);
    expect(leftEdge.x).toBeGreaterThanOrEqual(270 * 0.12);
    expect(leftEdge.y).toBeGreaterThanOrEqual(480 * 0.14);

    const rightEdge = clampCalloutPosition(295, 460, 270, 480);
    expect(rightEdge.x).toBeLessThanOrEqual(270 * 0.88);
    expect(rightEdge.y).toBeLessThanOrEqual(480 * 0.76);

    const center = clampCalloutPosition(135, 220, 270, 480);
    expect(center).toEqual({ x: 135, y: 220 });
  });

  it('preserves UTF-8 Portuguese diacritics in formatted captions', () => {
    expect(formatCaptionWord('já')).toBe('JÁ');
    expect(formatCaptionWord('núcleo')).toBe('NÚCLEO');
    expect(formatCaptionWord('é')).toBe('É');
    expect(formatCaptionWord('coração')).toBe('CORAÇÃO');
    expect(formatCaptionWord('estúdio')).toBe('ESTÚDIO');
    expect(formatCaptionWord('mões')).toBe('MÕES');
  });

  it('computes symmetric horizontal cutaway split and outward inspection yaw', () => {
    const closed = computeCutawayTransform(0, 0.38, 0.244);
    expect(closed.leftX).toBe(0);
    expect(closed.rightX).toBe(0);
    expect(closed.leftRotY).toBe(0);
    expect(closed.rightRotY).toBe(0);

    const mid = computeCutawayTransform(0.5, 0.38, 0.244);
    expect(mid.leftX).toBeCloseTo(-mid.rightX, 5);
    expect(mid.leftRotY).toBeCloseTo(-mid.rightRotY, 5);
    expect(mid.leftRotY).toBeLessThan(0);
    expect(mid.rightRotY).toBeGreaterThan(0);

    const open = computeCutawayTransform(1, 0.38, 0.244);
    expect(open.leftX).toBeCloseTo(-0.38, 5);
    expect(open.rightX).toBeCloseTo(0.38, 5);
    expect(open.leftRotY).toBeCloseTo(-0.244, 5);
    expect(open.rightRotY).toBeCloseTo(0.244, 5);
  });
});
