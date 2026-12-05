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

/**
 * Whether a field draws its own picker (a calendar, a colour area) instead of the browser's: its
 * `x-ui-options.picker` ("drawn", or "calendar" for dates; "native" keeps the browser's), else
 * `data-ui-picker` on an ancestor (`<html data-ui-picker="drawn">` for a whole app).
 */
export function wantsDrawn(element: Element, options: unknown): boolean {
  const drawn = (v: unknown): boolean => v === "drawn" || v === "calendar";
  const own = (options as { picker?: unknown } | undefined)?.picker;
  if (own === "native" || drawn(own)) return drawn(own);
  return drawn(element.closest("[data-ui-picker]")?.getAttribute("data-ui-picker"));
}

/**
 * Whether a popup opened from `host` is a bottom sheet: on a narrow window (under 480 px) only. A
 * touch screen alone does not make one (a wide touch screen keeps the popup by its field; touch makes
 * the targets bigger, density.css). `data-ui-popup` on an ancestor decides instead, for a branch or a
 * whole app: `"sheet"` always, `"anchored"` never, a number the width in px under which it is one.
 */
export function wantsSheet(host: Element): boolean {
  const own = host.closest("[data-ui-popup]")?.getAttribute("data-ui-popup");
  return own === "sheet" || (own !== "anchored" && innerWidth < (Number(own) || 480));
}

/**
 * A field's popover (a drawn picker): a bottom sheet on narrow screens (`wantsSheet`, `data-ui-sheet`,
 * styled by the select's popup), else below `anchor` (above when there is more room), kept inside
 * the window. `host` gives the writing direction and the touch mode.
 */
export function placePopover(popup: HTMLElement, anchor: Element, host: Element): void {
  const sheet = wantsSheet(host);
  popup.toggleAttribute("data-ui-sheet", sheet);
  const s = popup.style;
  if (sheet) {
    s.insetBlockStart = s.insetInlineStart = s.inlineSize = "";
    return;
  }
  placeBelow(popup, anchor, innerHeight);
  s.inlineSize = "";
  const box = popup.getBoundingClientRect();
  if (getComputedStyle(host).direction !== "rtl" && box.right > innerWidth - 8) s.insetInlineStart = `${Math.max(8, innerWidth - box.width - 8)}px`;
}
