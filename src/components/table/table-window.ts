/**
 * Virtual mode's arithmetic, with no DOM (components.md 2.2): which rows a scroll position shows,
 * and a bounded cache of row blocks.
 *
 * Browsers cap an element's height (about 33.5 million px in Chrome), so a million 40 px rows do
 * not fit. Past `maxPx` the scroll height is squeezed: the scrollbar maps proportionally onto the
 * rows, and the drawn rows are placed so the one at the scroll position is where the eye is.
 */
export const UI_MAX_SCROLL_PX = 8_000_000;

export interface UiRowWindow {
  /** First row drawn (with overscan) and how many. */
  start: number;
  count: number;
  /** Space above and below the drawn rows, in px. */
  before: number;
  after: number;
  /** The whole scroll height, in px. */
  height: number;
}

export function rowWindow(scrollTop: number, viewport: number, rowHeight: number, total: number, overscan = 5, maxPx = UI_MAX_SCROLL_PX): UiRowWindow {
  const full = total * rowHeight;
  const height = Math.min(full, maxPx);
  const span = Math.max(0, height - viewport);
  const fullSpan = Math.max(0, full - viewport);
  const at = Math.min(Math.max(0, scrollTop), span);
  const top = span > 0 ? (at * fullSpan) / span : 0;
  const first = Math.min(Math.max(0, total - 1), Math.floor(top / rowHeight));
  const start = Math.max(0, first - overscan);
  const end = Math.min(total, first + Math.ceil(viewport / rowHeight) + 1 + overscan);
  const count = Math.max(0, end - start);
  const before = Math.min(Math.max(0, at - (top - start * rowHeight)), Math.max(0, height - count * rowHeight));
  return { start, count, before, after: Math.max(0, height - before - count * rowHeight), height };
}

/**
 * The scroll position that brings row `row` into view with the least movement (the same mapping as
 * rowWindow, squeezed or not); `scrollTop` itself when the row is already in view.
 */
export function scrollToRow(scrollTop: number, row: number, viewport: number, rowHeight: number, total: number, maxPx = UI_MAX_SCROLL_PX): number {
  const full = total * rowHeight;
  const span = Math.max(0, Math.min(full, maxPx) - viewport);
  const fullSpan = Math.max(0, full - viewport);
  if (!span || !fullSpan) return 0;
  const at = Math.min(Math.max(0, scrollTop), span);
  const top = (at * fullSpan) / span;
  const y = row * rowHeight;
  const want = y < top ? y : y + rowHeight > top + viewport ? y + rowHeight - viewport : top;
  return want === top ? at : Math.min(span, Math.max(0, (want * span) / fullSpan));
}

/** Row blocks by index, least recently used dropped past `max`. */
export class UiBlockCache<T> {
  readonly #blocks = new Map<number, T[]>();
  readonly size: number;
  readonly max: number;
  constructor(size = 100, max = 30) {
    this.size = size;
    this.max = max;
  }

  get blocks(): number {
    return this.#blocks.size;
  }

  /** Row `i`, if its block is here (and the block counts as just used). */
  row(i: number): T | undefined {
    const b = Math.floor(i / this.size);
    const rows = this.#blocks.get(b);
    if (!rows) return undefined;
    this.#blocks.delete(b);
    this.#blocks.set(b, rows);
    return rows[i - b * this.size];
  }

  has(block: number): boolean {
    return this.#blocks.has(block);
  }

  put(block: number, rows: T[]): void {
    this.#blocks.delete(block);
    this.#blocks.set(block, rows);
    while (this.#blocks.size > this.max) this.#blocks.delete(this.#blocks.keys().next().value as number);
  }

  clear(): void {
    this.#blocks.clear();
  }

  /** Blocks rows [start, end) need, plus one on each side, that are not here yet. */
  missing(start: number, end: number, total: number): number[] {
    if (total <= 0 || end <= start) return [];
    const last = Math.ceil(total / this.size) - 1;
    const from = Math.max(0, Math.floor(start / this.size) - 1);
    const to = Math.min(last, Math.floor((end - 1) / this.size) + 1);
    const out: number[] = [];
    for (let b = from; b <= to; b++) if (!this.#blocks.has(b)) out.push(b);
    return out;
  }
}
