/**
 * Tooltips (components.md 1.5): a short text about an element, shown on hover and on keyboard focus.
 *
 *   <ui-tooltip text="Copy the link"><button aria-label="Copy">⧉</button></ui-tooltip>
 *   tooltip(element, "Full text")      // from code; returns a function that removes it
 *
 * WCAG 1.4.13: it appears after a short pause on hover (at once on focus), stays while the pointer
 * moves onto it, and Escape hides it without moving focus. The text is the element's description
 * (aria-describedby), never its name, so a control still needs its own label. Touch screens have no
 * hover: a long press shows it, like the platform does.
 */
import { uid } from "../../dom/field-element.ts";
import { placeAbove } from "../../dom/popup.ts";

const SHOW_DELAY = 400;
const HIDE_DELAY = 120;

/**
 * Gives `anchor` a tooltip with `text` (or the text a function returns when it opens; "" shows
 * nothing). `describe: false` when the text only repeats the element's name (an icon-only link whose
 * label is hidden), so screen readers do not hear it twice.
 */
export function tooltip(anchor: HTMLElement, text: string | (() => string), opts: { describe?: boolean } = {}): () => void {
  const tip = document.createElement("div");
  tip.className = "ui-tooltip";
  tip.id = uid("ui-tooltip");
  tip.setAttribute("role", "tooltip");
  tip.setAttribute("popover", "manual");
  const described = anchor.getAttribute("aria-describedby");
  if (opts.describe !== false) anchor.setAttribute("aria-describedby", described ? `${described} ${tip.id}` : tip.id);
  else tip.setAttribute("aria-hidden", "true");
  const read = (): string => (typeof text === "function" ? text() : text);
  tip.textContent = read();
  anchor.after(tip);

  let timer: ReturnType<typeof setTimeout> | undefined;
  const open = (): void => {
    clearTimeout(timer);
    const value = read();
    if (!value || !anchor.isConnected) return;
    tip.textContent = value;
    // The anchor may have had no parent yet when the tooltip was made.
    if (!tip.isConnected) anchor.after(tip);
    if (!tip.matches(":popover-open")) tip.showPopover();
    placeAbove(tip, anchor);
  };
  const close = (): void => {
    clearTimeout(timer);
    if (tip.matches(":popover-open")) tip.hidePopover();
  };
  const later = (fn: () => void, ms: number) => (): void => {
    clearTimeout(timer);
    timer = setTimeout(fn, ms);
  };
  const onKey = (e: KeyboardEvent): void => {
    if (e.key === "Escape" && tip.matches(":popover-open")) {
      e.stopPropagation();
      close();
    }
  };
  const showSoon = later(open, SHOW_DELAY);
  const hideSoon = later(close, HIDE_DELAY);
  const onLeave = (e: PointerEvent): void => {
    if (e.pointerType === "mouse") hideSoon();
  };
  const onEnter = (e: PointerEvent): void => {
    if (e.pointerType === "mouse") showSoon();
  };
  const onTouch = later(open, 500);
  const listeners: [EventTarget, string, EventListener][] = [
    [anchor, "pointerenter", onEnter as EventListener],
    [anchor, "pointerleave", onLeave as EventListener],
    // Keyboard focus only: a click already shows what the person is pointing at.
    [anchor, "focusin", ((e: FocusEvent) => (e.target as Element).matches(":focus-visible") && open()) as EventListener],
    [anchor, "focusout", close],
    [anchor, "keydown", onKey as EventListener],
    [anchor, "touchstart", onTouch],
    [anchor, "touchend", hideSoon],
    [tip, "pointerenter", () => clearTimeout(timer)],
    [tip, "pointerleave", hideSoon],
    [document, "keydown", onKey as EventListener],
  ];
  for (const [target, type, fn] of listeners) target.addEventListener(type, fn, { passive: true });
  return () => {
    close();
    for (const [target, type, fn] of listeners) target.removeEventListener(type, fn);
    const ids = (anchor.getAttribute("aria-describedby") ?? "").split(" ").filter((x) => x && x !== tip.id);
    if (ids.length) anchor.setAttribute("aria-describedby", ids.join(" "));
    else anchor.removeAttribute("aria-describedby");
    tip.remove();
  };
}

/** <ui-tooltip text="…">: gives its first child element a tooltip. */
export class UiTooltip extends HTMLElement {
  static readonly observedAttributes = ["text"];
  #remove: (() => void) | null = null;

  connectedCallback(): void {
    this.classList.add("ui-tooltip-host");
    const target = this.firstElementChild as HTMLElement | null;
    if (target && !this.#remove) this.#remove = tooltip(target, () => this.getAttribute("text") ?? "");
  }

  disconnectedCallback(): void {
    this.#remove?.();
    this.#remove = null;
  }

  attributeChangedCallback(): void {}
}

if (!customElements.get("ui-tooltip")) customElements.define("ui-tooltip", UiTooltip);
