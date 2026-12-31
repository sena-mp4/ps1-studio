import type * as THREE from 'three';
import './style.css';
import { CaptionOverlay } from './engine/captions.ts';
import { NarrativeOverlays } from './engine/overlays.ts';
import { Ps1Renderer, type ColorGradePreset } from './engine/ps1Renderer.ts';
import {
  buildDraftWordTimings,
  evaluateTimeline,
  getTimelineDuration,
  type EpisodeScript,
  type TimelineFrameState,
  type WordTiming,
} from './engine/timeline.ts';
import { CalloutOverlay, type ProjectedCallout } from './props/cutawayProp.ts';

export interface EpisodeSceneController {
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  /** Optional promise awaited before signaling __PS1_STUDIO_READY__ (e.g. GLTF loading). */
  readonly ready?: Promise<void>;
  /** Optional pre-render hook (e.g. updating low-res Planar Reflection targets). */
  preRender?: (renderer: THREE.WebGLRenderer, timeSec: number) => void;
  /** Optional per-frame color grade, bloom & glitch feedback for Light CRT post pass. */
  getPostEffects?: (state: TimelineFrameState) => {
    grade?: ColorGradePreset;
    glitch?: number;
    bloomIntensity?: number;
  };
  update(state: TimelineFrameState): ProjectedCallout[];
  dispose(): void;
}

type SceneFactory = (viewWidth?: number, viewHeight?: number) => EpisodeSceneController;

interface EpisodeSceneModule {
  createScene?: SceneFactory;
  createDemoScene?: SceneFactory;
  default?: SceneFactory;
}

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

const scriptModules = import.meta.glob<{ default: EpisodeScript }>('../episodes/*/script.json', {
  eager: true,
});
const sceneModules = import.meta.glob<EpisodeSceneModule>('../episodes/*/scene.ts');

function extractEpisodeId(globPath: string): string {
  const match = globPath.match(/\.\.\/episodes\/([^/]+)\//);
  return match?.[1] ?? '';
}

function resolveEpisodeKey<T>(map: Record<string, T>, requestedId: string): string {
  const keys = Object.keys(map).sort();
  const exact = keys.find((k) => extractEpisodeId(k) === requestedId);
  if (exact) return exact;
  const fallback = keys.find((k) => extractEpisodeId(k) === 'ep01-demo') ?? keys[0];
  if (!fallback) {
    throw new Error(`No episodes found matching "${requestedId}".`);
  }
  return fallback;
}

async function boot(): Promise<void> {
  const params = new URLSearchParams(window.location.search);
  const isRenderMode = params.get('render') === '1';
  const requestedEpisode = params.get('episode') ?? 'ep02-demo';

  if (isRenderMode) {
    document.body.classList.add('render-mode');
  }

  const scriptKey = resolveEpisodeKey(scriptModules, requestedEpisode);
  const sceneKey = resolveEpisodeKey(sceneModules, extractEpisodeId(scriptKey));

  const script = scriptModules[scriptKey]!.default;
  const sceneMod = await sceneModules[sceneKey]!();
  const factory = sceneMod.createScene ?? sceneMod.createDemoScene ?? sceneMod.default;
  if (typeof factory !== 'function') {
    throw new Error(`Episode scene module "${sceneKey}" must export createScene or createDemoScene.`);
  }

  const stage = document.getElementById('stage') as HTMLDivElement;
  const canvas = document.getElementById('gl-canvas') as HTMLCanvasElement;
  const btnPlay = document.getElementById('btn-play') as HTMLButtonElement;
  const scrubber = document.getElementById('scrubber') as HTMLInputElement;
  const timeReadout = document.getElementById('time-readout') as HTMLSpanElement;

  const words: WordTiming[] =
    Array.isArray(window.__PS1_TIMINGS__) && window.__PS1_TIMINGS__.length > 0
      ? window.__PS1_TIMINGS__
      : buildDraftWordTimings(script.beats).words;
  const durationSec = getTimelineDuration(script.beats, words);

  const ps1 = new Ps1Renderer({
    canvas,
    internalWidth: INTERNAL_WIDTH,
    internalHeight: INTERNAL_HEIGHT,
    ditherStrength: 0.52,
    colorLevels: 31,
    crt: script.crt,
  });
  const episodeScene = factory(INTERNAL_WIDTH, INTERNAL_HEIGHT);
  if (episodeScene.ready) {
    await episodeScene.ready;
  }

  const captions = new CaptionOverlay(stage);
  const overlays = new NarrativeOverlays(stage);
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
    if (episodeScene.getPostEffects) {
      const fx = episodeScene.getPostEffects(state);
      ps1.setColorGrade(fx.grade ?? 'neutral');
      ps1.setGlitch(fx.glitch ?? 0, currentTime);
      if (fx.bloomIntensity !== undefined) {
        ps1.setBloom(fx.bloomIntensity);
      }
    }
    if (episodeScene.preRender) {
      episodeScene.preRender(ps1.renderer, currentTime);
    }
    ps1.render(episodeScene.scene, episodeScene.camera);
    captions.update(state.captionChunk, state.activeWord, state.isGoldCaption);
    overlays.update(state);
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

  window.seek = (tSec: number) => {
    renderAt(tSec);
  };
  window.__PS1_DURATION_SEC__ = durationSec;

  renderAt(0);
  window.__PS1_STUDIO_READY__ = true;

  window.addEventListener('beforeunload', () => {
    cancelAnimationFrame(rafId);
    captions.dispose();
    overlays.dispose();
    callouts.dispose();
    episodeScene.dispose();
    ps1.dispose();
  });
}

boot().catch((err) => {
  console.error('[PS1 Studio boot error]', err);
});
