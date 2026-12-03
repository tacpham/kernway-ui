/**
 * Placing a popover next to the element it belongs to (ui-select, ui-autocomplete, ui-tooltip). The
 * popover is in the top layer with `position: fixed`, so no scrolling or overflow box clips it; it
 * is placed again each time it opens.
 */

/** As wide as the control, below it, or above when there is more room there. */
export function placeBelow(popup: HTMLElement, anchor: Element, maxHeight = 320): void {
  const s = popup.style;
  const r = anchor.getBoundingClientRect();
  const rtl = getComputedStyle(anchor).direction === "rtl";
  s.inlineSize = `${r.width}px`;
  s.insetInlineStart = `${rtl ? innerWidth - r.right : r.left}px`;
  const below = innerHeight - r.bottom;
  const height = Math.min(popup.scrollHeight, maxHeight);
  s.insetBlockStart = below < height && r.top > below ? `${Math.max(8, r.top - height - 4)}px` : `${r.bottom + 4}px`;
}

/**
 * Centred above the element (below when there is no room above), its own width, kept inside the
 * window with an 8 px margin. For tooltips.
 */
export function placeAbove(popup: HTMLElement, anchor: Element, gap = 6): void {
  const s = popup.style;
  const r = anchor.getBoundingClientRect();
  const p = popup.getBoundingClientRect();
  const left = Math.min(Math.max(8, r.left + r.width / 2 - p.width / 2), Math.max(8, innerWidth - p.width - 8));
  s.left = `${left}px`;
  s.top = `${r.top - p.height - gap >= 8 ? r.top - p.height - gap : r.bottom + gap}px`;
}

/**
 * Below the element (above when there is more room there), its inline-start edge on the anchor's,
 * its own width, kept inside the window with an 8 px margin. For popovers and menus.
 */
export function placeBeside(popup: HTMLElement, anchor: Element, gap = 4): void {
  const s = popup.style;
  const r = anchor.getBoundingClientRect();
  const p = popup.getBoundingClientRect();
  const rtl = getComputedStyle(anchor).direction === "rtl";
  const start = rtl ? r.right - p.width : r.left;
  s.left = `${Math.min(Math.max(8, start), Math.max(8, innerWidth - p.width - 8))}px`;
  const below = innerHeight - r.bottom;
  s.top = `${below < p.height + gap && r.top > below ? Math.max(8, r.top - p.height - gap) : r.bottom + gap}px`;
}
