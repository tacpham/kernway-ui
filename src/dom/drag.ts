/**
 * Drag to reorder (roadmap W1 core: shared drag-and-drop), for repeater rows now and for table
 * columns, kanban cards and dashboard tiles later.
 *
 *   const stop = sortable(list, { item: ".row", handle: ".row__grip", onDrop: (from, to) => move(from, to) });
 *
 * - Pointer events: mouse, pen and touch alike (the handle gets `touch-action: none`); only a drag
 *   that starts on a handle moves an item, so text in the item can still be selected.
 * - The item follows the pointer and the others make room as it passes; dropping calls `onDrop`
 *   when the place changed. Escape (or a lost pointer) puts it back.
 * - Near the top or bottom of the window or of a scroll box the view scrolls.
 * - Drag is never the only way (architecture.md 8.3): every user of it also moves items with the
 *   keyboard and a menu.
 */
import { dropIndex, edgeScroll } from "./drop-index.ts";

export interface UiSortableOptions {
  /** Selector of the items, direct children of the container. */
  item: string;
  /** Selector of the handle inside an item. */
  handle: string;
  onDrop: (from: number, to: number) => void;
}

function scroller(el: Element | null): HTMLElement | null {
  for (let n = el?.parentElement ?? null; n; n = n.parentElement) {
    const o = getComputedStyle(n).overflowY;
    if ((o === "auto" || o === "scroll") && n.scrollHeight > n.clientHeight) return n;
  }
  return null;
}

export function sortable(container: HTMLElement, opts: UiSortableOptions): () => void {
  const items = (): HTMLElement[] => [...container.children].filter((c): c is HTMLElement => c instanceof HTMLElement && c.matches(opts.item));

  const down = (e: PointerEvent): void => {
    if (e.button !== 0) return;
    const handle = (e.target as Element).closest<HTMLElement>(opts.handle);
    const dragged = handle?.closest<HTMLElement>(opts.item);
    if (!handle || !dragged || dragged.parentElement !== container) return;
    e.preventDefault();
    const all = items();
    const from = all.indexOf(dragged);
    const rects = all.map((el) => el.getBoundingClientRect());
    const self = rects[from] as DOMRect;
    const gap = all.length > 1 ? Math.max(0, ((rects[1] as DOMRect).top - (rects[0] as DOMRect).bottom)) : 0;
    const shift = self.height + gap;
    const box = scroller(container);
    const startY = e.clientY;
    const startScroll = (box ?? document.scrollingElement)?.scrollTop ?? 0;
    let to = from;
    let lastY = e.clientY;
    let frame = 0;

    handle.setPointerCapture(e.pointerId);
    dragged.dataset["uiDragging"] = "";
    container.dataset["uiSorting"] = "";

    const place = (): void => {
      const scrolled = ((box ?? document.scrollingElement)?.scrollTop ?? 0) - startScroll;
      const dy = lastY - startY + scrolled;
      dragged.style.translate = `0 ${dy}px`;
      const centre = self.top + self.height / 2 + dy;
      const others = rects.filter((_, i) => i !== from).map((r) => r.top + r.height / 2);
      to = dropIndex(others, centre);
      all.forEach((el, i) => {
        if (el === dragged) return;
        const k = i > from ? i - 1 : i;
        const moveBy = i > from && k < to ? -shift : i < from && k >= to ? shift : 0;
        el.style.translate = moveBy ? `0 ${moveBy}px` : "";
      });
    };
    const tick = (): void => {
      const area = box ? box.getBoundingClientRect() : { top: 0, bottom: innerHeight };
      const by = edgeScroll(lastY, area.top, area.bottom);
      if (by) {
        if (box) box.scrollTop += by;
        else scrollBy(0, by);
        place();
      }
      frame = requestAnimationFrame(tick);
    };
    const move = (ev: PointerEvent): void => {
      lastY = ev.clientY;
      place();
    };
    const end = (drop: boolean): void => {
      cancelAnimationFrame(frame);
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", up);
      handle.removeEventListener("pointercancel", cancel);
      document.removeEventListener("keydown", key, true);
      all.forEach((el) => (el.style.translate = ""));
      delete dragged.dataset["uiDragging"];
      delete container.dataset["uiSorting"];
      if (drop && to !== from) opts.onDrop(from, to);
    };
    const up = (): void => end(true);
    const cancel = (): void => end(false);
    const key = (ev: KeyboardEvent): void => {
      if (ev.key === "Escape") {
        ev.preventDefault();
        ev.stopPropagation();
        end(false);
      }
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", up);
    handle.addEventListener("pointercancel", cancel);
    document.addEventListener("keydown", key, true);
    frame = requestAnimationFrame(tick);
  };

  container.addEventListener("pointerdown", down);
  return () => container.removeEventListener("pointerdown", down);
}
