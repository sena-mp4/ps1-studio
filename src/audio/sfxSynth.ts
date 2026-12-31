import fs from 'node:fs';
import path from 'node:path';
import type { SfxCueName } from '../engine/timeline.ts';

function writeWavFile(filePath: string, samples: Float32Array, sampleRate = 22050): void {
  const numSamples = samples.length;
  const dataSize = numSamples * 2;
  const buffer = Buffer.alloc(44 + dataSize);

  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write('WAVE', 8);
  buffer.write('fmt ', 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20); // PCM
  buffer.writeUInt16LE(1, 22); // mono
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * 2, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write('data', 36);
  buffer.writeUInt32LE(dataSize, 40);

  for (let i = 0; i < numSamples; i++) {
    const s = Math.max(-1, Math.min(1, samples[i] ?? 0));
    buffer.writeInt16LE(Math.round(s * 32767), 44 + i * 2);
  }

  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, buffer);
}

/** Simple one-pole low-pass filter to keep retro SFX warm and never harsh. */
function lowPassInPlace(buf: Float32Array, cutoffHz: number, sampleRate: number): void {
  const dt = 1 / sampleRate;
  const rc = 1 / (2 * Math.PI * Math.max(40, cutoffHz));
  const alpha = dt / (rc + dt);
  let prev = 0;
  for (let i = 0; i < buf.length; i++) {
    prev = prev + alpha * ((buf[i] ?? 0) - prev);
    buf[i] = prev;
  }
}

/** Deterministic PRNG (Mulberry32) so generated SFX are 100% reproducible. */
function makeRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Generates refined PS1 / Resident Evil 4 menu-style retro SFX as warm mono 16-bit WAV files.
 */
export function generateSfxWav(cue: SfxCueName, outPath: string, sampleRate = 22050): string {
  if (cue === 'pop') {
    // Warm low-passed wooden/stone menu click
    const dur = 0.095;
    const buf = new Float32Array(Math.floor(sampleRate * dur));
    for (let i = 0; i < buf.length; i++) {
      const t = i / sampleRate;
      const body = Math.sin(2 * Math.PI * 220 * t) * Math.exp(-t * 42);
      const click = Math.sin(2 * Math.PI * 690 * t) * Math.exp(-t * 110);
      buf[i] = (body * 0.52 + click * 0.24) * 0.55;
    }
    lowPassInPlace(buf, 1100, sampleRate);
    writeWavFile(outPath, buf, sampleRate);
    return outPath;
  }

  if (cue === 'slice') {
    // Crisp resonant mechanical slide (stone/brass drawer opening)
    const dur = 0.42;
    const buf = new Float32Array(Math.floor(sampleRate * dur));
    const rng = makeRng(4041);
    let phase = 0;
    let lpNoise = 0;
    for (let i = 0; i < buf.length; i++) {
      const t = i / sampleRate;
      const norm = t / dur;
      const freq = 140 + 185 * Math.sin(norm * Math.PI * 0.75);
      phase += (2 * Math.PI * freq) / sampleRate;
      const rawNoise = rng() * 2 - 1;
      lpNoise = lpNoise * 0.88 + rawNoise * 0.12;
      const env = Math.sin(norm * Math.PI) * (1 - 0.15 * norm);
      const latch = Math.sin(2 * Math.PI * 440 * t) * Math.exp(-t * 36) * 0.28;
      buf[i] = (Math.sin(phase) * 0.22 + lpNoise * 0.58) * env * 0.5 + latch;
    }
    lowPassInPlace(buf, 1350, sampleRate);
    writeWavFile(outPath, buf, sampleRate);
    return outPath;
  }

  if (cue === 'whoosh') {
    // Soft airy tape-whoosh
    const dur = 0.36;
    const buf = new Float32Array(Math.floor(sampleRate * dur));
    const rng = makeRng(8087);
    let b0 = 0;
    let b1 = 0;
    for (let i = 0; i < buf.length; i++) {
      const t = i / sampleRate;
      const norm = t / dur;
      const white = rng() * 2 - 1;
      b0 = b0 * 0.92 + white * 0.08;
      b1 = b1 * 0.96 + b0 * 0.04;
      const env = Math.pow(Math.sin(norm * Math.PI), 1.35);
      buf[i] = b1 * env * 1.4;
    }
    lowPassInPlace(buf, 900, sampleRate);
    writeWavFile(outPath, buf, sampleRate);
    return outPath;
  }

  // ding — warm minor-chord save chime (A minor 9th subtle bell)
  const dur = 0.85;
  const buf = new Float32Array(Math.floor(sampleRate * dur));
  const freqs = [440, 523.25, 659.25, 987.77]; // A4, C5, E5, B5
  const amps = [0.34, 0.26, 0.22, 0.1];
  for (let i = 0; i < buf.length; i++) {
    const t = i / sampleRate;
    const attack = Math.min(1, t / 0.014);
    const decay = Math.exp(-t * 4.2);
    let sum = 0;
    for (let k = 0; k < freqs.length; k++) {
      sum += Math.sin(2 * Math.PI * freqs[k]! * t) * amps[k]!;
    }
    buf[i] = sum * attack * decay * 0.52;
  }
  lowPassInPlace(buf, 2200, sampleRate);
  writeWavFile(outPath, buf, sampleRate);
  return outPath;
}

/**
 * Generates an ultra-subtle moody PS1/RE4 dark studio room-tone bed for clean background cohesion.
 */
export function generateAmbientBedWav(
  durationSec: number,
  outPath: string,
  sampleRate = 22050,
): string {
  const totalSamples = Math.max(sampleRate, Math.ceil(durationSec * sampleRate));
  const buf = new Float32Array(totalSamples);
  const fadeLen = Math.min(Math.floor(sampleRate * 0.4), Math.floor(totalSamples / 4));

  for (let i = 0; i < totalSamples; i++) {
    const t = i / sampleRate;
    // Soft minor-third low pad (A1 + E2 + C3 breathing gently)
    const lfo = 0.72 + 0.28 * Math.sin(2 * Math.PI * 0.18 * t);
    const pad =
      Math.sin(2 * Math.PI * 55 * t) * 0.34 +
      Math.sin(2 * Math.PI * 82.41 * t) * 0.2 +
      Math.sin(2 * Math.PI * 130.81 * t) * 0.11 * lfo;
    let env = 1;
    if (i < fadeLen) env = i / fadeLen;
    else if (i > totalSamples - fadeLen) env = (totalSamples - i) / fadeLen;
    buf[i] = pad * env * 0.22;
  }
  lowPassInPlace(buf, 340, sampleRate);
  writeWavFile(outPath, buf, sampleRate);
  return outPath;
}

/**
 * Generates a calm, pleasant lo-fi muted pad + gentle wooden syllable tap for free `--draft` previews.
 * Zero harsh "quack/buzz" tones.
 */
export function generateDraftCadenceWav(
  words: Array<{ startSec: number; endSec: number; word: string }>,
  durationSec: number,
  outPath: string,
  sampleRate = 22050,
): string {
  const totalSamples = Math.max(sampleRate, Math.ceil(durationSec * sampleRate));
  const buf = new Float32Array(totalSamples);

  // Subtle warm lo-fi room pad across the draft preview
  for (let i = 0; i < totalSamples; i++) {
    const t = i / sampleRate;
    const pad =
      Math.sin(2 * Math.PI * 110 * t) * 0.032 +
      Math.sin(2 * Math.PI * 164.81 * t) * 0.018;
    buf[i] = pad;
  }

  // Gentle muted wooden tick marking word cadence without grating noise
  for (const w of words) {
    const startIdx = Math.max(0, Math.floor(w.startSec * sampleRate));
    const tapLen = Math.min(Math.floor(sampleRate * 0.035), totalSamples - startIdx);
    const pitch = 240 + (w.word.length % 4) * 22;
    for (let j = 0; j < tapLen; j++) {
      const lt = j / sampleRate;
      const env = Math.exp(-lt * 110);
      buf[startIdx + j] = (buf[startIdx + j] ?? 0) + Math.sin(2 * Math.PI * pitch * lt) * env * 0.055;
    }
  }

  lowPassInPlace(buf, 750, sampleRate);
  writeWavFile(outPath, buf, sampleRate);
  return outPath;
}
