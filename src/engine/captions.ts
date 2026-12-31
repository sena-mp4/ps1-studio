import type { WordTiming } from './timeline.ts';

/**
 * Normalizes a caption token for display while preserving all UTF-8 Portuguese diacritics.
 */
export function formatCaptionWord(word: string): string {
  return word.normalize('NFC').toLocaleUpperCase('pt-BR');
}

/**
 * Renders crisp word-by-word captions into a container element using DOM APIs only (no innerHTML).
 */
export class CaptionOverlay {
  private readonly root: HTMLElement;
  private lastKey = '';

  constructor(container: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className = 'ps1-captions';
    container.appendChild(this.root);
  }

  public update(chunk: WordTiming[], activeWord: WordTiming | null, isGold = false): void {
    const key =
      chunk.map((w) => `${w.word}@${w.startSec}`).join('|') +
      `#${activeWord?.startSec ?? -1}#${isGold ? 1 : 0}`;
    if (key === this.lastKey) return;
    this.lastKey = key;

    this.root.replaceChildren();
    this.root.classList.toggle('is-gold', isGold);
    if (chunk.length === 0) return;

    for (const item of chunk) {
      const span = document.createElement('span');
      span.className = 'ps1-caption-word';
      if (isGold) {
        span.classList.add('is-gold');
      }
      if (activeWord && item.startSec === activeWord.startSec && item.word === activeWord.word) {
        span.classList.add('is-active');
      }
      span.textContent = formatCaptionWord(item.word);
      this.root.appendChild(span);
    }
  }

  public dispose(): void {
    this.root.remove();
  }
}
