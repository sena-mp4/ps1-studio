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
  buffer.writeUInt32LE(16, 16); // PCM chunk size
  buffer.writeUInt16LE(1, 20); // PCM format
  buffer.writeUInt16LE(1, 22); // mono
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * 2, 28); // byte rate
  buffer.writeUInt16LE(2, 32); // block align
  buffer.writeUInt16LE(16, 34); // bits per sample
  buffer.write('data', 36);
  buffer.writeUInt32LE(dataSize, 40);

  for (let i = 0; i < numSamples; i++) {
    const s = Math.max(-1, Math.min(1, samples[i] ?? 0));
    buffer.writeInt16LE(Math.round(s * 32767), 44 + i * 2);
  }

  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, buffer);
}

/**
 * Generates crisp retro PS1-style procedural sound effects as mono 16-bit WAV files.
 */
export function generateSfxWav(cue: SfxCueName, outPath: string, sampleRate = 22050): string {
  if (cue === 'pop') {
    const dur = 0.14;
    const buf = new Float32Array(Math.floor(sampleRate * dur));
    for (let i = 0; i < buf.length; i++) {
      const t = i / sampleRate;
      const freq = 520 * Math.pow(0.28, t / dur);
      const env = Math.exp(-t * 28);
      buf[i] = Math.sin(2 * Math.PI * freq * t) * env * 0.45;
    }
    writeWavFile(outPath, buf, sampleRate);
    return outPath;
  }

  if (cue === 'slice') {
    const dur = 0.36;
    const buf = new Float32Array(Math.floor(sampleRate * dur));
    let phase = 0;
    for (let i = 0; i < buf.length; i++) {
      const t = i / sampleRate;
      const freq = 180 + (980 - 180) * Math.pow(t / dur, 0.7);
      phase += (2 * Math.PI * freq) / sampleRate;
      const env = Math.sin((t / dur) * Math.PI) * 0.38;
      const noise = (Math.sin(i * 12.9898) * 43758.5453) % 1;
      buf[i] = (Math.sin(phase) * 0.55 + noise * 0.28) * env;
    }
    writeWavFile(outPath, buf, sampleRate);
    return outPath;
  }

  if (cue === 'whoosh') {
    const dur = 0.32;
    const buf = new Float32Array(Math.floor(sampleRate * dur));
    for (let i = 0; i < buf.length; i++) {
      const t = i / sampleRate;
      const env = Math.sin((t / dur) * Math.PI);
      const n = Math.sin(i * 0.08 + Math.sin(i * 0.002) * 8) * 0.4;
      const n2 = Math.sin(i * 0.23) * 0.2;
      buf[i] = (n + n2) * env * 0.3;
    }
    writeWavFile(outPath, buf, sampleRate);
    return outPath;
  }

  // ding
  const dur = 0.42;
  const buf = new Float32Array(Math.floor(sampleRate * dur));
  for (let i = 0; i < buf.length; i++) {
    const t = i / sampleRate;
    const env = Math.exp(-t * 7.5);
    buf[i] =
      (Math.sin(2 * Math.PI * 880 * t) * 0.6 + Math.sin(2 * Math.PI * 1320 * t) * 0.3) *
      env *
      0.38;
  }
  writeWavFile(outPath, buf, sampleRate);
  return outPath;
}

/**
 * Generates a lightweight retro cadence WAV for free `--draft` previews (zero API credits).
 */
export function generateDraftCadenceWav(
  words: Array<{ startSec: number; endSec: number; word: string }>,
  durationSec: number,
  outPath: string,
  sampleRate = 22050,
): string {
  const totalSamples = Math.max(sampleRate, Math.ceil(durationSec * sampleRate));
  const buf = new Float32Array(totalSamples);

  for (const w of words) {
    const startIdx = Math.max(0, Math.floor(w.startSec * sampleRate));
    const endIdx = Math.min(totalSamples, Math.floor(w.endSec * sampleRate));
    const baseFreq = 190 + (w.word.length % 5) * 28;
    for (let i = startIdx; i < endIdx; i++) {
      const localT = (i - startIdx) / Math.max(1, endIdx - startIdx);
      const env = Math.sin(localT * Math.PI);
      const t = i / sampleRate;
      const tone = Math.sin(2 * Math.PI * baseFreq * t) + 0.3 * Math.sin(2 * Math.PI * baseFreq * 2 * t);
      buf[i] = tone * env * 0.14;
    }
  }

  writeWavFile(outPath, buf, sampleRate);
  return outPath;
}
