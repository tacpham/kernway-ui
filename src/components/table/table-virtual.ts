/**
 * ui-table's `virtual` mode (components.md 2.2): any number of rows in one scroll, the DOM holding
 * only those in view plus a few (≤ 100), loaded by blocks of `offset` / `limit`.
 * - Blocks in view and one on each side are read; the rest stay out of memory (30 blocks kept).
 * - Rows not here yet are drawn as skeletons. A fast scrollbar drag reads only where it stops
 *   (reads wait for 80 ms without scrolling), and blocks scrolled away while loading are cancelled.
 * - The table draws the rows (`draw`); this only says which, and where.
 * - The grid keeps one tab stop across redraws, on a cell that is shown.
 * - Grid keys that leave the drawn rows (arrows, pages, Ctrl+End) scroll to the row they mean and
 *   focus it once it is drawn with its data.
 * Loaded on first use of the mode, so pages and infinite tables do not carry it.
 */
import type { UiPage, UiRecord } from "../../data/types.ts";
import { rowWindow, scrollToRow, UiBlockCache } from "./table-window.ts";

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
  /** The row (and cell) a key asked for, focused once it is drawn loaded. */
  #want: [row: number, cell: number] | null = null;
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
    this.#want = null;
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
    const heads = (head as HTMLTableSectionElement).rows.length;
    // The grid's one tab stop, when the redraw took it or it is hidden: the first header cell shown
    // (always drawn), else (the card layout hides plain titles) the first cell of a loaded row.
    if (!head.parentElement?.querySelector<HTMLElement>("[tabindex='0']")?.checkVisibility()) {
      const row = body.querySelector<HTMLTableRowElement>("tr[data-index]");
      const first = [...((head as HTMLTableSectionElement).rows[0]?.cells ?? []), ...(row?.cells ?? [])].find((c) => c.checkVisibility());
      head.parentElement?.querySelectorAll<HTMLElement>("[tabindex='0']").forEach((x) => (x.matches("td, th") ? x.removeAttribute("tabindex") : (x.tabIndex = -1)));
      head.querySelectorAll<HTMLElement>("a, button, input").forEach((x) => (x.tabIndex = -1));
      (first?.querySelector<HTMLElement>("a, button, input") ?? first)?.setAttribute("tabindex", "0");
    }
    const want = this.#want && body.querySelector<HTMLTableRowElement>(`tr[aria-rowindex="${this.#want[0] + heads + 1}"]`);
    if (want) {
      const cell = want.cells[this.#want![1]];
      this.#want = null;
      const target = cell?.querySelector<HTMLElement>("a, button, input") ?? cell;
      if (target) {
        // A plain cell takes focus too (the grid's focusin makes it the tab stop).
        if (!target.hasAttribute("tabindex")) target.tabIndex = -1;
        target.focus({ preventScroll: true });
      }
    }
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

  /**
   * A grid key on `cell` (a header or body cell): true when it moved to a body row by scrolling,
   * false to leave the key to the table (Ctrl+Home scrolls to the top and leaves it).
   */
  key(e: KeyboardEvent, cell: HTMLTableCellElement): boolean {
    const { scroll, head, body } = this.#host;
    const tr = cell.parentElement as HTMLTableRowElement;
    const heads = (head as HTMLTableSectionElement).rows.length;
    const now = tr.parentElement === body ? Number(tr.getAttribute("aria-rowindex")) - heads - 1 : -1;
    const viewport = Math.max(this.#rowHeight, scroll.clientHeight - head.offsetHeight);
    const page = Math.max(1, Math.floor(viewport / this.#rowHeight) - 1);
    const last = this.#total - 1;
    const down = e.key === "ArrowDown" ? 1 : e.key === "PageDown" ? page : 0;
    const up = e.key === "ArrowUp" ? 1 : e.key === "PageUp" ? page : 0;
    if (e.ctrlKey && e.key === "Home") scroll.scrollTop = 0;
    let to: number;
    if (e.ctrlKey && e.key === "End") to = last;
    else if (now < 0) {
      // From the header only the row under it, the way into the body.
      if (!down || tr !== (head as HTMLTableSectionElement).rows[heads - 1]) return false;
      to = 0;
    } else if (down) to = Math.min(last, now + down);
    else if (up && now - up >= 0) to = now - up;
    else if (up) {
      // Up past the first row: the header, which is always drawn.
      scroll.scrollTop = 0;
      return false;
    } else return false;
    if (to < 0) return false;
    this.#want = [to, cell.cellIndex];
    scroll.scrollTop = scrollToRow(scroll.scrollTop, to, viewport, this.#rowHeight, this.#total);
    this.update();
    return true;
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
