/**
 * Drag between lists (the shared drag-and-drop of components.md 7, for kanban cards now and
 * dashboard tiles later): an item can be dropped at any place in any list under `root`.
 *
 *   const stop = transferable(board, { list: ".col__cards", item: ".card", onDrop: (item, from, to, index) => … });
 *
 * - A press becomes a drag once the pointer moves `threshold` px (mouse, pen) or after a short hold
 *   (touch, so that a swipe still scrolls); a press that does not become a drag stays a click.
 * - A copy of the item follows the pointer (`ghostClass`), the item stays in place marked
 *   `data-ui-dragging`, and a marker (`markerClass`) shows where it will land.
 * - Near the edges of `root` (across) or of a list (down) the view scrolls.
 * - Escape or a lost pointer cancels. `onDrop` gets the index among the target list's other items.
 * - Drag is never the only way (architecture.md 8.3): every user of it also moves items with keys.
 */
import { dropIndex, edgeScroll } from "./drop-index.ts";

export interface UiTransferOptions {
  /** Selector of the lists items can be dropped in. */
  list: string;
  /** Selector of the items, direct children of a list. */
  item: string;
  onDrop: (item: HTMLElement, from: HTMLElement, to: HTMLElement, index: number) => void;
  ghostClass: string;
  markerClass: string;
  threshold?: number;
  /** Touch: how long a press is held before it drags (ms). */
  hold?: number;
}

/** Stops the click that follows a drag (it comes in the same task as the pointerup, or not at all). */
export function swallowClick(): void {
  const stop = (c: Event): void => c.stopPropagation();
  addEventListener("click", stop, { capture: true, once: true });
  setTimeout(() => removeEventListener("click", stop, true), 0);
}

export function transferable(root: HTMLElement, opts: UiTransferOptions): () => void {
  const threshold = opts.threshold ?? 6;
  const down = (e: PointerEvent): void => {
    if (e.button !== 0) return;
    const item = (e.target as Element).closest<HTMLElement>(opts.item);
    const from = item?.parentElement;
    if (!item || !from?.matches(opts.list) || !root.contains(from)) return;
    const touch = e.pointerType === "touch";
    const x0 = e.clientX;
    const y0 = e.clientY;
    let x = x0;
    let y = y0;
    let started = false;
    let ready = !touch;
    let ghost: HTMLElement | null = null;
    let marker: HTMLElement | null = null;
    let target: { list: HTMLElement; index: number } | null = null;
    let frame = 0;
    const hold = touch ? setTimeout(() => (ready = true), opts.hold ?? 300) : 0;
    const box = item.getBoundingClientRect();

    const place = (): void => {
      if (!ghost || !marker) return;
      ghost.style.translate = `${x - x0}px ${y - y0}px`;
      const under = document.elementsFromPoint(x, y).find((n) => n !== ghost && !ghost!.contains(n) && n.closest(opts.list));
      const list = under?.closest<HTMLElement>(opts.list);
      if (!list || !root.contains(list)) return;
      const others = [...list.children].filter((c): c is HTMLElement => c instanceof HTMLElement && c !== item && c !== marker && c.matches(opts.item));
      const index = dropIndex(others.map((o) => { const r = o.getBoundingClientRect(); return r.top + r.height / 2; }), y);
      target = { list, index };
      const before = others[index] ?? null;
      if (marker.parentElement !== list || marker.nextElementSibling !== before) list.insertBefore(marker, before);
    };
    const tick = (): void => {
      const r = root.getBoundingClientRect();
      const across = edgeScroll(x, r.left, r.right);
      if (across) root.scrollLeft += across;
      const list = target?.list;
      if (list) {
        const l = list.getBoundingClientRect();
        const by = edgeScroll(y, l.top, l.bottom);
        if (by) list.scrollTop += by;
      }
      if (across || list) place();
      frame = requestAnimationFrame(tick);
    };
    const begin = (): void => {
      started = true;
      ghost = item.cloneNode(true) as HTMLElement;
      ghost.removeAttribute("id");
      for (const n of ghost.querySelectorAll("[id]")) n.removeAttribute("id");
      ghost.className = `${item.className} ${opts.ghostClass}`;
      ghost.setAttribute("aria-hidden", "true");
      Object.assign(ghost.style, { position: "fixed", insetBlockStart: `${box.top}px`, left: `${box.left}px`, inlineSize: `${box.width}px`, blockSize: `${box.height}px`, margin: "0", pointerEvents: "none" });
      marker = document.createElement("div");
      marker.className = opts.markerClass;
      marker.style.blockSize = `${box.height}px`;
      item.dataset["uiDragging"] = "";
      root.dataset["uiDragging"] = "";
      document.body.append(ghost);
      place();
      frame = requestAnimationFrame(tick);
    };
    const move = (ev: PointerEvent): void => {
      x = ev.clientX;
      y = ev.clientY;
      if (!started) {
        if (Math.hypot(x - x0, y - y0) < threshold) return;
        if (!ready) return end(false);
        begin();
      }
      place();
    };
    // While a touch drags, the page must not scroll.
    const still = (ev: TouchEvent): void => {
      if (started || ready) ev.preventDefault();
    };
    const end = (drop: boolean): void => {
      clearTimeout(hold);
      cancelAnimationFrame(frame);
      removeEventListener("pointermove", move);
      removeEventListener("pointerup", up);
      removeEventListener("pointercancel", cancel);
      removeEventListener("keydown", key, true);
      removeEventListener("touchmove", still);
      ghost?.remove();
      marker?.remove();
      delete item.dataset["uiDragging"];
      delete root.dataset["uiDragging"];
      if (!started) return;
      // The click that ends a drag is not a click on the item.
      swallowClick();
      if (drop && target) opts.onDrop(item, from, target.list, target.index);
    };
    const up = (): void => end(true);
    const cancel = (): void => end(false);
    const key = (ev: KeyboardEvent): void => {
      if (ev.key !== "Escape" || !started) return;
      ev.preventDefault();
      ev.stopPropagation();
      end(false);
    };
    addEventListener("pointermove", move);
    addEventListener("pointerup", up);
    addEventListener("pointercancel", cancel);
    addEventListener("keydown", key, true);
    addEventListener("touchmove", still, { passive: false });
  };
  root.addEventListener("pointerdown", down);
  return () => root.removeEventListener("pointerdown", down);
}
