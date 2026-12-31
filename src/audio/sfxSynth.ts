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
 * Generates refined PS1 / Silent Hill / RE4-style retro SFX as warm mono 16-bit WAV files.
 */
export function generateSfxWav(cue: SfxCueName, outPath: string, sampleRate = 22050): string {
  const rng = makeRng(
    cue.split('').reduce((acc, ch) => acc * 31 + ch.charCodeAt(0), 1337) >>> 0,
  );

  if (cue === 'pop') {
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
    const dur = 0.42;
    const buf = new Float32Array(Math.floor(sampleRate * dur));
    let phase = 0;
    let lpNoise = 0;
    for (let i = 0; i < buf.length; i++) {
      const t = i / sampleRate;
      const norm = t / dur;
      const freq = 140 + 185 * Math.sin(norm * Math.PI * 0.75);
      phase += (2 * Math.PI * freq) / sampleRate;
      lpNoise = lpNoise * 0.88 + (rng() * 2 - 1) * 0.12;
      const env = Math.sin(norm * Math.PI) * (1 - 0.15 * norm);
      const latch = Math.sin(2 * Math.PI * 440 * t) * Math.exp(-t * 36) * 0.28;
      buf[i] = (Math.sin(phase) * 0.22 + lpNoise * 0.58) * env * 0.5 + latch;
    }
    lowPassInPlace(buf, 1350, sampleRate);
    writeWavFile(outPath, buf, sampleRate);
    return outPath;
  }

  if (cue === 'whoosh') {
    const dur = 0.36;
    const buf = new Float32Array(Math.floor(sampleRate * dur));
    let b0 = 0;
    let b1 = 0;
    for (let i = 0; i < buf.length; i++) {
      const t = i / sampleRate;
      const norm = t / dur;
      b0 = b0 * 0.92 + (rng() * 2 - 1) * 0.08;
      b1 = b1 * 0.96 + b0 * 0.04;
      buf[i] = b1 * Math.pow(Math.sin(norm * Math.PI), 1.35) * 1.4;
    }
    lowPassInPlace(buf, 900, sampleRate);
    writeWavFile(outPath, buf, sampleRate);
    return outPath;
  }

  if (cue === 'wind') {
    const dur = 3.2;
    const buf = new Float32Array(Math.floor(sampleRate * dur));
    let lp = 0;
    for (let i = 0; i < buf.length; i++) {
      const t = i / sampleRate;
      const env = Math.sin((t / dur) * Math.PI);
      const gust = 0.55 + 0.45 * Math.sin(2 * Math.PI * 0.35 * t);
      lp = lp * 0.965 + (rng() * 2 - 1) * 0.035;
      buf[i] = lp * env * gust * 1.35;
    }
    lowPassInPlace(buf, 420, sampleRate);
    writeWavFile(outPath, buf, sampleRate);
    return outPath;
  }

  if (cue === 'bell') {
    const dur = 2.4;
    const buf = new Float32Array(Math.floor(sampleRate * dur));
    const freqs = [196, 392, 587.33, 880];
    const amps = [0.42, 0.25, 0.14, 0.06];
    for (let i = 0; i < buf.length; i++) {
      const t = i / sampleRate;
      const env = Math.min(1, t / 0.012) * Math.exp(-t * 1.55);
      let s = 0;
      for (let k = 0; k < freqs.length; k++) s += Math.sin(2 * Math.PI * freqs[k]! * t) * amps[k]!;
      buf[i] = s * env * 0.6;
    }
    lowPassInPlace(buf, 1600, sampleRate);
    writeWavFile(outPath, buf, sampleRate);
    return outPath;
  }

  if (cue === 'pixelBurst') {
    const dur = 0.32;
    const buf = new Float32Array(Math.floor(sampleRate * dur));
    for (let i = 0; i < buf.length; i++) {
      const t = i / sampleRate;
      const env = Math.exp(-t * 14);
      const crush = Math.round(((rng() * 2 - 1) * 0.6 + Math.sin(2 * Math.PI * (340 - t * 650) * t) * 0.4) * 5) / 5;
      buf[i] = crush * env * 0.65;
    }
    lowPassInPlace(buf, 2200, sampleRate);
    writeWavFile(outPath, buf, sampleRate);
    return outPath;
  }

  if (cue === 'barrierZap') {
    const dur = 0.38;
    const buf = new Float32Array(Math.floor(sampleRate * dur));
    for (let i = 0; i < buf.length; i++) {
      const t = i / sampleRate;
      const fm = Math.sin(2 * Math.PI * 52 * t) * 260;
      const env = Math.exp(-t * 8.5);
      buf[i] = (Math.sin(2 * Math.PI * (420 + fm) * t) * 0.4 + (rng() * 2 - 1) * 0.28) * env * 0.65;
    }
    lowPassInPlace(buf, 2100, sampleRate);
    writeWavFile(outPath, buf, sampleRate);
    return outPath;
  }

  if (cue === 'footsteps') {
    const dur = 1.4;
    const buf = new Float32Array(Math.floor(sampleRate * dur));
    for (const stepT of [0.05, 0.48, 0.92]) {
      const s0 = Math.floor(stepT * sampleRate);
      for (let j = 0; j < Math.floor(sampleRate * 0.14) && s0 + j < buf.length; j++) {
        const lt = j / sampleRate;
        const env = Math.exp(-lt * 34);
        buf[s0 + j] = (buf[s0 + j] ?? 0) + ((rng() * 2 - 1) * 0.55 + Math.sin(2 * Math.PI * 95 * lt) * 0.45) * env * 0.55;
      }
    }
    lowPassInPlace(buf, 620, sampleRate);
    writeWavFile(outPath, buf, sampleRate);
    return outPath;
  }

  if (cue === 'tickingOdometer') {
    const dur = 2.6;
    const buf = new Float32Array(Math.floor(sampleRate * dur));
    let tCursor = 0.06;
    let gap = 0.26;
    while (tCursor < dur - 0.08) {
      const s0 = Math.floor(tCursor * sampleRate);
      for (let j = 0; j < Math.floor(sampleRate * 0.03) && s0 + j < buf.length; j++) {
        const lt = j / sampleRate;
        buf[s0 + j] = Math.sin(2 * Math.PI * 1050 * lt) * Math.exp(-lt * 160) * 0.55;
      }
      tCursor += gap;
      gap = Math.max(0.065, gap * 0.87);
    }
    lowPassInPlace(buf, 2400, sampleRate);
    writeWavFile(outPath, buf, sampleRate);
    return outPath;
  }

  if (cue === 'woodCrack') {
    const dur = 0.48;
    const buf = new Float32Array(Math.floor(sampleRate * dur));
    for (const hit of [0.0, 0.09, 0.22]) {
      const s0 = Math.floor(hit * sampleRate);
      for (let j = 0; j < Math.floor(sampleRate * 0.09) && s0 + j < buf.length; j++) {
        const lt = j / sampleRate;
        const env = Math.exp(-lt * 55);
        buf[s0 + j] = (buf[s0 + j] ?? 0) + ((rng() * 2 - 1) * 0.7 + Math.sin(2 * Math.PI * 190 * lt) * 0.3) * env * 0.7;
      }
    }
    lowPassInPlace(buf, 1450, sampleRate);
    writeWavFile(outPath, buf, sampleRate);
    return outPath;
  }

  if (cue === 'cctvBeep') {
    const dur = 0.24;
    const buf = new Float32Array(Math.floor(sampleRate * dur));
    for (let i = 0; i < buf.length; i++) {
      const t = i / sampleRate;
      const on = t < 0.09 || (t > 0.13 && t < 0.22);
      buf[i] = on ? Math.sin(2 * Math.PI * 1240 * t) * 0.28 : 0;
    }
    writeWavFile(outPath, buf, sampleRate);
    return outPath;
  }

  if (cue === 'staticBurst') {
    const dur = 0.46;
    const buf = new Float32Array(Math.floor(sampleRate * dur));
    for (let i = 0; i < buf.length; i++) {
      const t = i / sampleRate;
      const env = Math.exp(-t * 6.5) * (0.65 + 0.35 * Math.sin(2 * Math.PI * 28 * t));
      buf[i] = (rng() * 2 - 1) * env * 0.52;
    }
    lowPassInPlace(buf, 3200, sampleRate);
    writeWavFile(outPath, buf, sampleRate);
    return outPath;
  }

  if (cue === 'rain') {
    const dur = 4.5;
    const buf = new Float32Array(Math.floor(sampleRate * dur));
    for (let i = 0; i < buf.length; i++) {
      const t = i / sampleRate;
      const env = Math.min(1, t / 0.25) * Math.min(1, (dur - t) / 0.35);
      buf[i] = (rng() * 2 - 1) * env * 0.28;
    }
    lowPassInPlace(buf, 2200, sampleRate);
    writeWavFile(outPath, buf, sampleRate);
    return outPath;
  }

  if (cue === 'thunder') {
    const dur = 2.6;
    const buf = new Float32Array(Math.floor(sampleRate * dur));
    let lp = 0;
    for (let i = 0; i < buf.length; i++) {
      const t = i / sampleRate;
      const crack = Math.exp(-t * 24) * 0.7;
      const rumble = Math.exp(-t * 1.4) * (0.6 + 0.4 * Math.sin(2 * Math.PI * 3.1 * t));
      lp = lp * 0.94 + (rng() * 2 - 1) * 0.06;
      buf[i] = lp * (crack + rumble) * 1.65;
    }
    lowPassInPlace(buf, 380, sampleRate);
    writeWavFile(outPath, buf, sampleRate);
    return outPath;
  }

  if (cue === 'gunshotMuffled') {
    const dur = 0.55;
    const buf = new Float32Array(Math.floor(sampleRate * dur));
    for (let i = 0; i < buf.length; i++) {
      const t = i / sampleRate;
      const boom = Math.sin(2 * Math.PI * (140 * Math.exp(-t * 12) + 42) * t) * Math.exp(-t * 16);
      const snap = (rng() * 2 - 1) * Math.exp(-t * 28) * 0.6;
      buf[i] = (boom * 0.8 + snap) * 0.75;
    }
    lowPassInPlace(buf, 820, sampleRate);
    writeWavFile(outPath, buf, sampleRate);
    return outPath;
  }

  if (cue === 'crumble') {
    const dur = 1.1;
    const buf = new Float32Array(Math.floor(sampleRate * dur));
    let lp = 0;
    for (let i = 0; i < buf.length; i++) {
      const t = i / sampleRate;
      const env = Math.exp(-t * 2.5) * (0.55 + 0.45 * Math.abs(Math.sin(t * 22)));
      lp = lp * 0.86 + (rng() * 2 - 1) * 0.14;
      buf[i] = lp * env * 0.82;
    }
    lowPassInPlace(buf, 680, sampleRate);
    writeWavFile(outPath, buf, sampleRate);
    return outPath;
  }

  if (cue === 'diceRoll') {
    const dur = 0.85;
    const buf = new Float32Array(Math.floor(sampleRate * dur));
    for (const hit of [0.02, 0.14, 0.25, 0.39, 0.54, 0.66]) {
      const s0 = Math.floor(hit * sampleRate);
      const pitch = 780 + rng() * 340;
      for (let j = 0; j < Math.floor(sampleRate * 0.04) && s0 + j < buf.length; j++) {
        const lt = j / sampleRate;
        buf[s0 + j] = (buf[s0 + j] ?? 0) + Math.sin(2 * Math.PI * pitch * lt) * Math.exp(-lt * 130) * 0.45;
      }
    }
    lowPassInPlace(buf, 2200, sampleRate);
    writeWavFile(outPath, buf, sampleRate);
    return outPath;
  }

  // ding / saveChime — warm minor-chord save chime (A minor 9th subtle bell)
  const dur = 0.95;
  const buf = new Float32Array(Math.floor(sampleRate * dur));
  const freqs = [440, 523.25, 659.25, 987.77];
  const amps = [0.34, 0.26, 0.22, 0.1];
  for (let i = 0; i < buf.length; i++) {
    const t = i / sampleRate;
    const attack = Math.min(1, t / 0.014);
    const decay = Math.exp(-t * 3.8);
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
 * Generates a multi-act Silent Hill-inspired dark ambient drone + sparse haunting minor piano bed.
 */
export function generateAmbientBedWav(
  durationSec: number,
  outPath: string,
  sampleRate = 22050,
): string {
  const totalSamples = Math.max(sampleRate, Math.ceil(durationSec * sampleRate));
  const buf = new Float32Array(totalSamples);
  const fadeLen = Math.min(Math.floor(sampleRate * 0.6), Math.floor(totalSamples / 4));

  // Evolving low minor drone
  for (let i = 0; i < totalSamples; i++) {
    const t = i / sampleRate;
    const prog = t / Math.max(1, durationSec);
    // Tension intensifies gently through middle/storm act then recedes for loop
    const actTension = 0.72 + 0.55 * Math.sin(prog * Math.PI);
    const lfo = 0.72 + 0.28 * Math.sin(2 * Math.PI * 0.14 * t);
    const pad =
      Math.sin(2 * Math.PI * 55 * t) * 0.34 * actTension +
      Math.sin(2 * Math.PI * 82.41 * t) * 0.2 +
      Math.sin(2 * Math.PI * 130.81 * t) * 0.11 * lfo +
      Math.sin(2 * Math.PI * 164.81 * t) * 0.06 * Math.sin(2 * Math.PI * 0.09 * t);
    let env = 1;
    if (i < fadeLen) env = i / fadeLen;
    else if (i > totalSamples - fadeLen) env = (totalSamples - i) / fadeLen;
    buf[i] = pad * env * 0.22;
  }

  // Sparse haunting minor piano/bell motifs (A3, C4, E4, B3, G#3)
  const notes = [220, 261.63, 329.63, 246.94, 207.65, 220];
  const intervalSec = Math.max(4.5, durationSec / 12);
  for (let n = 0; n * intervalSec + 1.2 < durationSec; n++) {
    const freq = notes[n % notes.length]!;
    const s0 = Math.floor((n * intervalSec + 1.2) * sampleRate);
    const noteLen = Math.min(Math.floor(sampleRate * 3.2), totalSamples - s0);
    for (let j = 0; j < noteLen; j++) {
      const lt = j / sampleRate;
      const env = Math.min(1, lt / 0.025) * Math.exp(-lt * 1.45);
      const tone =
        Math.sin(2 * Math.PI * freq * lt) * 0.7 +
        Math.sin(2 * Math.PI * freq * 2.0 * lt) * 0.2 +
        Math.sin(2 * Math.PI * freq * 3.0 * lt) * 0.06;
      buf[s0 + j] = (buf[s0 + j] ?? 0) + tone * env * 0.13;
    }
  }

  lowPassInPlace(buf, 820, sampleRate);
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
