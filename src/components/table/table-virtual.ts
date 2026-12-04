/**
 * ui-table's `virtual` mode (components.md 2.2): any number of rows in one scroll, the DOM holding
 * only those in view plus a few (≤ 100), loaded by blocks of `offset` / `limit`.
 * - Blocks in view and one on each side are read; the rest stay out of memory (30 blocks kept).
 * - Rows not here yet are drawn as skeletons. A fast scrollbar drag reads only where it stops
 *   (reads wait for 80 ms without scrolling), and blocks scrolled away while loading are cancelled.
 * - The table draws the rows (`draw`); this only says which, and where.
 * Loaded on first use of the mode, so pages and infinite tables do not carry it.
 */
import type { UiPage, UiRecord } from "../../data/types.ts";
import { rowWindow, UiBlockCache } from "./table-window.ts";

export interface UiVirtualHost {
  scroll: HTMLElement;
  head: HTMLElement;
  body: HTMLElement;
  fetch(offset: number, limit: number, signal: AbortSignal): Promise<UiPage>;
  /** Rows from `start` (undefined: not loaded yet) and the space above and below them, in px. */
  draw(rows: (UiRecord | undefined)[], start: number, before: number, after: number): void;
  /** The row count once known or changed, and when reading failed. */
  total(total: number, failed: boolean): void;
}

export class UiTableVirtual {
  readonly #host: UiVirtualHost;
  #cache = new UiBlockCache<UiRecord>();
  /** The blocks of the query before a save, shown until the new ones come (no flash of skeletons). */
  #stale: UiBlockCache<UiRecord> | null = null;
  readonly #loading = new Map<number, AbortController>();
  #total = -1;
  /** The table knows the count of this query. */
  #told = false;
  #rowHeight = 40;
  #frame = 0;
  #timer: ReturnType<typeof setTimeout> | undefined;
  readonly #onScroll = (): void => {
    cancelAnimationFrame(this.#frame);
    this.#frame = requestAnimationFrame(() => this.update());
  };

  constructor(host: UiVirtualHost) {
    this.#host = host;
    host.scroll.addEventListener("scroll", this.#onScroll, { passive: true });
  }

  /** A new query (back to the top), or the same one read again after a save (`keep`: stay put). */
  reset(keep: boolean): void {
    this.#abort(() => true);
    this.#stale = keep ? this.#cache : null;
    this.#cache = new UiBlockCache<UiRecord>(this.#cache.size, this.#cache.max);
    if (!keep) {
      this.#total = -1;
      this.#told = false;
      this.#host.scroll.scrollTop = 0;
    }
    this.#read([0]);
    this.update();
  }

  /** Draws the rows at the scroll position and asks for the blocks they need. */
  update(): void {
    const { scroll, head, body } = this.#host;
    const total = Math.max(0, this.#total);
    const viewport = Math.max(this.#rowHeight, scroll.clientHeight - head.offsetHeight);
    const w = rowWindow(scroll.scrollTop, viewport, this.#rowHeight, this.#total < 0 ? Math.ceil(viewport / this.#rowHeight) : total);
    const rows = Array.from({ length: w.count }, (_, k) => (this.#total < 0 ? undefined : this.#cache.row(w.start + k) ?? this.#stale?.row(w.start + k)));
    body.style.setProperty("--_row", `${this.#rowHeight}px`);
    this.#host.draw(rows, w.start, w.before, w.after);
    // The space below takes up what the drawn rows really use, so the scroll range stays the same
    // whatever their heights; rows are as tall as the loaded ones say (density, card layout).
    const drawn = [...body.children].filter((tr) => !tr.classList.contains("ui-table__spacer"));
    if (drawn.length) {
      const used = drawn.at(-1)!.getBoundingClientRect().bottom - drawn[0]!.getBoundingClientRect().top;
      const below = body.lastElementChild?.firstElementChild as HTMLElement | null;
      if (below) below.style.blockSize = `${Math.max(0, w.height - w.before - used)}px`;
      const loaded = drawn.filter((tr) => tr.hasAttribute("data-index"));
      const height = loaded.length === drawn.length ? used / drawn.length : 0;
      if (height > 0 && Math.abs(height - this.#rowHeight) > 0.5) {
        this.#rowHeight = height;
        this.#onScroll();
      }
    }
    if (this.#total < 0) return;
    const end = w.start + w.count;
    const size = this.#cache.size;
    // Blocks no longer near the view stop loading.
    this.#abort((b) => b < Math.floor(w.start / size) - 1 || b > Math.floor((end - 1) / size) + 1);
    const missing = this.#cache.missing(w.start, end, total).filter((b) => !this.#loading.has(b));
    clearTimeout(this.#timer);
    if (missing.length) this.#timer = setTimeout(() => this.#read(missing), 80);
  }

  stop(): void {
    this.#abort(() => true);
    clearTimeout(this.#timer);
    cancelAnimationFrame(this.#frame);
    this.#host.scroll.removeEventListener("scroll", this.#onScroll);
  }

  #abort(which: (block: number) => boolean): void {
    for (const [b, c] of this.#loading) {
      if (!which(b)) continue;
      c.abort(new Error("scrolled away"));
      this.#loading.delete(b);
    }
  }

  #read(blocks: number[]): void {
    const size = this.#cache.size;
    for (const b of blocks) {
      const controller = new AbortController();
      this.#loading.set(b, controller);
      this.#host.fetch(b * size, size, controller.signal).then(
        (page) => {
          if (controller.signal.aborted) return;
          this.#loading.delete(b);
          this.#cache.put(b, page.items);
          const known = page.total ?? (page.items.length < size ? b * size + page.items.length : Math.max(this.#total, (b + 2) * size));
          if (known !== this.#total || !this.#told) this.#host.total((this.#total = known), false);
          this.#told = true;
          if (!this.#loading.size) this.#stale = null;
          this.update();
        },
        () => {
          if (controller.signal.aborted) return;
          this.#loading.delete(b);
          this.#told = false;
          this.#host.total(Math.max(0, this.#total), true);
        },
      );
    }
  }
}
