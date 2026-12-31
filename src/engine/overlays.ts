import type { TimelineFrameState } from './timeline.ts';

const ODOMETER_ERAS = ['2500 a.C.', '102 d.C.', '1353', '1882', 'HOJE'];
const FLOOD_ITEMS = [
  '2500 a.C.', '500 M', '102 d.C.', '21 DEZ', '1353',
  '1882', 'ARQUIVO 076', 'HOJE', '◆', '⚀', '⚅', '⚄',
  '5000 ANOS', '21 DEZ', '2500 a.C.', '1353', 'HOJE', '⚃',
];

/**
 * Pure helper: maps normalized beat progress (0..1) to an accelerating era label index.
 */
export function resolveEraOdometerIndex(progress: number, totalEras = ODOMETER_ERAS.length): number {
  const p = Math.max(0, Math.min(1, progress));
  // Accelerating feel toward HOJE
  const eased = Math.pow(p, 0.85);
  return Math.min(totalEras - 1, Math.floor(eased * totalEras));
}

/**
 * Pure-DOM narrative overlay system (ZERO innerHTML):
 * - Opening title card ("ARQUIVO 076" + typewriter golden subtitle)
 * - Surveillance camera HUD ("[ ] REC // POSTO MORBIHAN" + brackets + blinking dot)
 * - Accelerating golden era odometer
 * - Climax screen flood of dates & bone-dice symbols
 */
export class NarrativeOverlays {
  private readonly root: HTMLElement;
  private readonly titleBox: HTMLElement;
  private readonly titleMain: HTMLElement;
  private readonly titleSub: HTMLElement;

  private readonly cctvBox: HTMLElement;
  private readonly cctvRecDot: HTMLElement;
  private readonly cctvMeta: HTMLElement;

  private readonly odoBox: HTMLElement;
  private readonly odoValue: HTMLElement;

  private readonly floodBox: HTMLElement;
  private readonly floodCells: HTMLElement[] = [];

  constructor(container: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className = 'ps1-overlays';
    container.appendChild(this.root);

    // Title Card
    this.titleBox = document.createElement('div');
    this.titleBox.className = 'ov-title';
    this.titleMain = document.createElement('div');
    this.titleMain.className = 'ov-title-main';
    this.titleMain.textContent = 'ARQUIVO 076';
    this.titleSub = document.createElement('div');
    this.titleSub.className = 'ov-title-sub';
    this.titleBox.append(this.titleMain, this.titleSub);

    // CCTV HUD
    this.cctvBox = document.createElement('div');
    this.cctvBox.className = 'ov-cctv';
    const topBar = document.createElement('div');
    topBar.className = 'ov-cctv-top';
    this.cctvRecDot = document.createElement('span');
    this.cctvRecDot.className = 'ov-cctv-dot';
    const recLabel = document.createElement('span');
    recLabel.textContent = 'REC // POSTO MORBIHAN';
    topBar.append(this.cctvRecDot, recLabel);
    this.cctvMeta = document.createElement('div');
    this.cctvMeta.className = 'ov-cctv-meta';
    this.cctvMeta.textContent = '21 DEZ // OBSERVANDO // DRONE-01';
    // Viewfinder corner brackets
    for (const cls of ['tl', 'tr', 'bl', 'br']) {
      const b = document.createElement('div');
      b.className = `ov-cctv-bracket ${cls}`;
      this.cctvBox.appendChild(b);
    }
    this.cctvBox.append(topBar, this.cctvMeta);

    // Golden Era Odometer
    this.odoBox = document.createElement('div');
    this.odoBox.className = 'ov-odometer';
    const odoTag = document.createElement('div');
    odoTag.className = 'ov-odometer-tag';
    odoTag.textContent = 'REGISTRO DO CÍRCULO';
    this.odoValue = document.createElement('div');
    this.odoValue.className = 'ov-odometer-val';
    this.odoBox.append(odoTag, this.odoValue);

    // Climax Screen Flood
    this.floodBox = document.createElement('div');
    this.floodBox.className = 'ov-flood';
    for (let i = 0; i < 18; i++) {
      const cell = document.createElement('span');
      cell.className = i % 3 === 0 ? 'ov-flood-cell gold' : 'ov-flood-cell';
      cell.textContent = FLOOD_ITEMS[i % FLOOD_ITEMS.length]!;
      this.floodBox.appendChild(cell);
      this.floodCells.push(cell);
    }

    this.root.append(this.titleBox, this.cctvBox, this.odoBox, this.floodBox);
  }

  public update(state: TimelineFrameState): void {
    // Title card overlay (visible across title beat, fades out neatly near end)
    if (state.overlay === 'title') {
      const subText = 'O INVERNO TEM UM PREÇO';
      const typedLen = Math.floor(Math.min(1, state.beatProgress / 0.62) * subText.length);
      this.titleSub.textContent = subText.slice(0, typedLen) + (state.beatProgress < 0.72 && Math.floor(state.timeSec * 4) % 2 === 0 ? '_' : '');
      const fadeOut = state.beatProgress > 0.85 ? (1 - state.beatProgress) / 0.15 : 1;
      this.titleBox.style.display = 'flex';
      this.titleBox.style.opacity = Math.max(0, Math.min(1, fadeOut)).toFixed(2);
    } else {
      this.titleBox.style.display = 'none';
    }

    // CCTV surveillance HUD
    if (state.overlay === 'cctv') {
      this.cctvBox.style.display = 'block';
      const blink = Math.floor(state.timeSec * 2.5) % 2 === 0;
      this.cctvRecDot.style.opacity = blink ? '1' : '0.2';
      const smashed = state.beatProgress > 0.78;
      this.cctvMeta.textContent = smashed
        ? 'SINAL PERDIDO // CÂMERA DESTRUÍDA'
        : '21 DEZ // OBSERVANDO // DRONE-01';
      this.cctvBox.classList.toggle('is-smashed', smashed);
    } else {
      this.cctvBox.style.display = 'none';
    }

    // Golden Era Odometer
    if (state.overlay === 'odometer') {
      this.odoBox.style.display = 'flex';
      const idx = resolveEraOdometerIndex(state.beatProgress, ODOMETER_ERAS.length);
      this.odoValue.textContent = state.eraLabel ?? ODOMETER_ERAS[idx]!;
    } else {
      this.odoBox.style.display = 'none';
    }

    // Climax Screen Flood (only during first ~48% of beat 10 before bone dice reveal & loop outro)
    if (state.overlay === 'flood' && state.beatProgress < 0.5) {
      const fp = state.beatProgress / 0.5;
      this.floodBox.style.display = 'grid';
      const opacity = fp < 0.78 ? Math.min(0.86, fp * 1.45) : (1 - fp) / 0.22;
      this.floodBox.style.opacity = Math.max(0, opacity).toFixed(2);
      const visibleCount = Math.ceil(fp * this.floodCells.length);
      for (let i = 0; i < this.floodCells.length; i++) {
        this.floodCells[i]!.style.visibility = i < visibleCount ? 'visible' : 'hidden';
      }
    } else {
      this.floodBox.style.display = 'none';
    }
  }

  public dispose(): void {
    this.root.remove();
  }
}
