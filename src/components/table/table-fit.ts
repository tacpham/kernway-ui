/**
 * `x-ui-table.pageSize: "fit"` (components.md 2.2): as many rows per page as the table's height
 * holds, for screens that must not scroll (a till, a kiosk). The table takes the height its place
 * gives it; the rows get what the toolbar, the header, the totals and the pager leave.
 *
 * After each drawing, and when the table's box or its rows change size (a detail pane opened beside
 * it, names wrapping onto two lines), the rows drawn are measured: too many for the room → fewer,
 * room for more rows as tall as the tallest one → more. A size that overflowed is not tried again
 * while the room stays the same, so rows of different heights cannot make it swing.
 */
export interface UiTableFitHost {
  scroll: HTMLElement;
  grid: HTMLTableElement;
  /** Rows per page now. */
  size(): number;
  /** Whether the rows drawn are the current page's (not loading). */
  ready(): boolean;
  /** Asks for `n` rows per page. */
  resize(n: number): void;
}

export class UiTableFit {
  readonly #h: UiTableFitHost;
  readonly #observer: ResizeObserver;
  #frame = 0;
  /** The size that overflowed, and the room it overflowed in. */
  #over: { room: number; size: number } | null = null;

  constructor(host: UiTableFitHost) {
    this.#h = host;
    this.#observer = new ResizeObserver(() => this.check());
    this.#observer.observe(host.scroll);
    this.#observer.observe(host.grid);
  }

  stop(): void {
    this.#observer.disconnect();
    cancelAnimationFrame(this.#frame);
  }

  /** Measures on the next frame (several calls in one frame measure once). */
  check(): void {
    cancelAnimationFrame(this.#frame);
    this.#frame = requestAnimationFrame(() => this.#measure());
  }

  #measure(): void {
    const { scroll, grid } = this.#h;
    if (!this.#h.ready() || !scroll.isConnected) return;
    const room = Math.floor(scroll.clientHeight - (grid.tHead?.offsetHeight ?? 0) - (grid.tFoot?.offsetHeight ?? 0));
    if (room <= 0) return;
    const heights = [...(grid.tBodies[0]?.rows ?? [])].filter((r) => r.hasAttribute("data-index")).map((r) => r.getBoundingClientRect().height);
    if (!heights.length) return;
    const size = this.#h.size();
    const used = heights.reduce((a, b) => a + b, 0);
    if (used > room + 0.5) {
      let n = 0;
      for (let sum = 0; n < heights.length && sum + heights[n]! <= room + 0.5; n++) sum += heights[n]!;
      this.#over = { room, size };
      const next = Math.max(1, Math.min(n, size - 1));
      if (next !== size) this.#h.resize(next);
      return;
    }
    if (heights.length < size) return; // the last page: room left, nothing more to show
    let next = size + Math.floor((room - used) / Math.max(...heights));
    if (this.#over && this.#over.room === room) next = Math.min(next, this.#over.size - 1);
    if (next > size) this.#h.resize(next);
  }
}
