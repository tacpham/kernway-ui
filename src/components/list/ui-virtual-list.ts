/**
 * <ui-virtual-list>: a scrolling list that draws only the rows in view, for thousands to millions of
 * rows (components.md 1.6). Table, select, kanban and calendar build on it.
 *
 *   list.render = (item, index) => element;   // builds one row
 *   list.key = (item) => item.id;             // keeps a row's element and height across updates
 *   list.estimate = 48;                       // height of a row not drawn yet, in px
 *   list.items = rows;                        // (re)draws
 *
 * - Rows may have any height: each is measured once drawn (and again when it changes size), and the
 *   rows before the viewport keep the view still when their height changes.
 * - Screen readers get a list whose items carry their place (aria-posinset / aria-setsize).
 * - A row that holds focus stays drawn while scrolled away, so the keyboard never loses its place.
 * - `scrollToIndex(i, "start" | "center" | "end" | "nearest")`.
 * - Sends `ui-range` { start, end } when the drawn rows change, and `ui-end` when the last row
 *   comes into view (load more).
 * The element scrolls itself: give it a height (or a max-height) like any scroll box.
 */
import { UiRowHeights } from "./virtual.ts";

export type UiRowRender<T> = (item: T, index: number) => HTMLElement;

export class UiVirtualList<T = unknown> extends HTMLElement {
  #items: readonly T[] = [];
  #heights = new UiRowHeights(0, 48);
  #spacer = document.createElement("div");
  #window = document.createElement("div");
  #rows = new Map<unknown, HTMLElement>();
  #byElement = new WeakMap<Element, number>();
  #range = { start: 0, end: 0 };
  #frame = 0;
  #sizes: ResizeObserver | null = null;
  #ended = false;
  render: UiRowRender<T> = (item) => {
    const div = document.createElement("div");
    div.textContent = String(item);
    return div;
  };
  key: (item: T, index: number) => unknown = (_item, index) => index;

  get estimate(): number {
    return this.#heights.estimate;
  }
  set estimate(px: number) {
    this.#heights = new UiRowHeights(this.#items.length, px > 0 ? px : 48);
    this.#schedule();
  }

  get items(): readonly T[] {
    return this.#items;
  }
  set items(v: readonly T[]) {
    this.#items = v;
    // Heights belong to positions; when keys move, rows are measured again as they are drawn.
    this.#heights.resize(v.length);
    this.#ended = false;
    for (const row of this.#rows.values()) row.remove();
    this.#rows.clear();
    this.#schedule();
  }

  /** The rows drawn now: indexes [start, end). */
  get range(): { start: number; end: number } {
    return { ...this.#range };
  }

  connectedCallback(): void {
    this.classList.add("ui-virtual-list");
    this.setAttribute("role", this.getAttribute("role") ?? "list");
    if (!this.#spacer.isConnected) {
      this.#spacer.className = "ui-virtual-list__spacer";
      this.#window.className = "ui-virtual-list__window";
      this.#spacer.append(this.#window);
      this.append(this.#spacer);
    }
    this.#sizes = new ResizeObserver((entries) => this.#measured(entries));
    this.#sizes.observe(this);
    this.addEventListener("scroll", this.#onScroll, { passive: true });
    this.#schedule();
  }

  disconnectedCallback(): void {
    this.#sizes?.disconnect();
    this.removeEventListener("scroll", this.#onScroll);
    cancelAnimationFrame(this.#frame);
    this.#frame = 0;
  }

  scrollToIndex(index: number, align: "start" | "center" | "end" | "nearest" = "nearest"): void {
    const i = Math.max(0, Math.min(this.#items.length - 1, index));
    const top = this.#heights.offset(i);
    const h = this.#heights.height(i);
    const view = this.clientHeight;
    let y = this.scrollTop;
    if (align === "start") y = top;
    else if (align === "end") y = top + h - view;
    else if (align === "center") y = top + h / 2 - view / 2;
    else if (top < y) y = top;
    else if (top + h > y + view) y = top + h - view;
    this.scrollTop = Math.max(0, y);
    this.#draw();
  }

  readonly #onScroll = (): void => this.#schedule();

  #schedule(): void {
    if (this.#frame || !this.isConnected) return;
    this.#frame = requestAnimationFrame(() => {
      this.#frame = 0;
      this.#draw();
    });
  }

  #draw(): void {
    const count = this.#items.length;
    this.#spacer.style.blockSize = `${this.#heights.total}px`;
    // An element given no height grows to all its rows; never draw more than two screens of them.
    const view = Math.min(this.clientHeight || Infinity, globalThis.innerHeight * 2 || 2000);
    const { start, end } = this.#heights.range(this.scrollTop, view);
    // A focused row outside the range stays drawn (and so focused).
    const focused = this.#focusedIndex();
    const keep = new Set<unknown>();
    const order: HTMLElement[] = [];
    const want = (i: number): void => {
      const item = this.#items[i] as T;
      const k = this.key(item, i);
      keep.add(k);
      let row = this.#rows.get(k);
      if (!row) {
        row = this.#wrap(this.render(item, i));
        this.#rows.set(k, row);
        this.#sizes?.observe(row);
      }
      this.#byElement.set(row, i);
      row.setAttribute("aria-posinset", String(i + 1));
      row.setAttribute("aria-setsize", String(count));
      order.push(row);
    };
    if (focused !== null && focused < start) want(focused);
    for (let i = start; i < end; i++) want(i);
    if (focused !== null && focused >= end && focused < count) want(focused);
    for (const [k, row] of this.#rows) {
      if (!keep.has(k)) {
        this.#sizes?.unobserve(row);
        row.remove();
        this.#rows.delete(k);
      }
    }
    // Rows are placed one after another from the first drawn row's offset; a kept focused row that
    // is far away is placed on its own.
    this.#window.replaceChildren(...order);
    for (const row of order) {
      const i = this.#byElement.get(row) as number;
      const outside = i < start || i >= end;
      row.style.position = outside ? "absolute" : "";
      row.style.insetBlockStart = outside ? `${this.#heights.offset(i) - this.#heights.offset(start)}px` : "";
    }
    this.#window.style.translate = `0 ${this.#heights.offset(start)}px`;
    if (start !== this.#range.start || end !== this.#range.end) {
      this.#range = { start, end };
      this.dispatchEvent(new CustomEvent("ui-range", { bubbles: true, detail: { start, end } }));
    }
    if (count > 0 && end >= count && !this.#ended) {
      this.#ended = true;
      this.dispatchEvent(new CustomEvent("ui-end", { bubbles: true }));
    }
  }

  #wrap(content: HTMLElement): HTMLElement {
    if (content.getAttribute("role") === "listitem" || this.getAttribute("role") !== "list") {
      content.classList.add("ui-virtual-list__row");
      return content;
    }
    const row = document.createElement("div");
    row.className = "ui-virtual-list__row";
    row.setAttribute("role", "listitem");
    row.append(content);
    return row;
  }

  #focusedIndex(): number | null {
    const active = document.activeElement;
    if (!active || !this.#window.contains(active)) return null;
    for (const row of this.#window.children) if (row.contains(active)) return this.#byElement.get(row) ?? null;
    return null;
  }

  #measured(entries: ResizeObserverEntry[]): void {
    let shift = 0;
    const top = this.scrollTop;
    let changed = false;
    for (const e of entries) {
      if (e.target === this) {
        changed = true;
        continue;
      }
      const i = this.#byElement.get(e.target);
      if (i === undefined || !e.target.isConnected) continue;
      const h = e.borderBoxSize[0]?.blockSize ?? (e.target as HTMLElement).offsetHeight;
      const delta = this.#heights.set(i, h);
      if (delta !== 0) {
        changed = true;
        // A row above the viewport grew or shrank: move the scroll by as much, so the view stays.
        if (this.#heights.offset(i) + h - delta <= top) shift += delta;
      }
    }
    if (shift) this.scrollTop = top + shift;
    if (changed) this.#schedule();
  }
}

if (!customElements.get("ui-virtual-list")) customElements.define("ui-virtual-list", UiVirtualList);
