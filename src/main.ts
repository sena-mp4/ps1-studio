import './style.css';
import { createDemoScene, type EpisodeSceneController } from '../episodes/ep01-demo/scene.ts';
import demoScriptJson from '../episodes/ep01-demo/script.json';
import { CaptionOverlay } from './engine/captions.ts';
import { Ps1Renderer } from './engine/ps1Renderer.ts';
import {
  buildDraftWordTimings,
  evaluateTimeline,
  getTimelineDuration,
  type EpisodeScript,
  type WordTiming,
} from './engine/timeline.ts';
import { CalloutOverlay } from './props/cutawayProp.ts';

declare global {
  interface Window {
    seek: (tSec: number) => void;
    __PS1_STUDIO_READY__?: boolean;
    __PS1_DURATION_SEC__?: number;
    __PS1_TIMINGS__?: WordTiming[];
  }
}

const INTERNAL_WIDTH = 270;
const INTERNAL_HEIGHT = 480;

const params = new URLSearchParams(window.location.search);
const isRenderMode = params.get('render') === '1';
const episodeId = params.get('episode') ?? 'ep01-demo';

if (isRenderMode) {
  document.body.classList.add('render-mode');
}

function loadEpisodeScript(id: string): EpisodeScript {
  if (id === 'ep01-demo') {
    return demoScriptJson as EpisodeScript;
  }
  return demoScriptJson as EpisodeScript;
}

function loadEpisodeScene(id: string): EpisodeSceneController {
  if (id === 'ep01-demo') {
    return createDemoScene(INTERNAL_WIDTH, INTERNAL_HEIGHT);
  }
  return createDemoScene(INTERNAL_WIDTH, INTERNAL_HEIGHT);
}

const stage = document.getElementById('stage') as HTMLDivElement;
const canvas = document.getElementById('gl-canvas') as HTMLCanvasElement;
const btnPlay = document.getElementById('btn-play') as HTMLButtonElement;
const scrubber = document.getElementById('scrubber') as HTMLInputElement;
const timeReadout = document.getElementById('time-readout') as HTMLSpanElement;

const script = loadEpisodeScript(episodeId);
const words: WordTiming[] =
  Array.isArray(window.__PS1_TIMINGS__) && window.__PS1_TIMINGS__.length > 0
    ? window.__PS1_TIMINGS__
    : buildDraftWordTimings(script.beats).words;
const durationSec = getTimelineDuration(script.beats, words);

const ps1 = new Ps1Renderer({
  canvas,
  internalWidth: INTERNAL_WIDTH,
  internalHeight: INTERNAL_HEIGHT,
  ditherStrength: 0.65,
  colorLevels: 31,
});
const episodeScene = loadEpisodeScene(episodeId);
const captions = new CaptionOverlay(stage);
const callouts = new CalloutOverlay(stage);

scrubber.max = durationSec.toFixed(3);

let currentTime = 0;
let playing = false;
let rafId = 0;
let lastPerf = 0;

function renderAt(tSec: number): void {
  currentTime = Math.max(0, Math.min(tSec, durationSec));
  const state = evaluateTimeline(script, words, currentTime, 3);
  const projectedLabels = episodeScene.update(state);
  ps1.render(episodeScene.scene, episodeScene.camera);
  captions.update(state.captionChunk, state.activeWord);
  callouts.update(projectedLabels);

  scrubber.value = currentTime.toFixed(3);
  timeReadout.textContent = `${currentTime.toFixed(2)} / ${durationSec.toFixed(2)}s`;
}

function tick(now: number): void {
  if (!playing) return;
  const dt = (now - lastPerf) / 1000;
  lastPerf = now;
  const next = currentTime + dt;
  if (next >= durationSec) {
    renderAt(0);
  } else {
    renderAt(next);
  }
  rafId = requestAnimationFrame(tick);
}

btnPlay.addEventListener('click', () => {
  playing = !playing;
  btnPlay.textContent = playing ? 'Pause' : 'Play';
  if (playing) {
    lastPerf = performance.now();
    rafId = requestAnimationFrame(tick);
  } else {
    cancelAnimationFrame(rafId);
  }
});

scrubber.addEventListener('input', () => {
  if (playing) {
    playing = false;
    btnPlay.textContent = 'Play';
    cancelAnimationFrame(rafId);
  }
  renderAt(Number(scrubber.value));
});

// Expose deterministic frame-seek API for headless Playwright rendering
window.seek = (tSec: number) => {
  renderAt(tSec);
};
window.__PS1_DURATION_SEC__ = durationSec;

// Render initial frame synchronously and signal ready
renderAt(0);
window.__PS1_STUDIO_READY__ = true;

window.addEventListener('beforeunload', () => {
  cancelAnimationFrame(rafId);
  captions.dispose();
  callouts.dispose();
  episodeScene.dispose();
  ps1.dispose();
});
