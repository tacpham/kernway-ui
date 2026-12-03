/**
 * Placing a popover next to the control it belongs to (ui-select, ui-autocomplete): as wide as the
 * control, below it, or above when there is more room there. The popover is in the top layer with
 * `position: fixed`, so no scrolling or overflow box clips it; it is placed again when opened.
 */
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
