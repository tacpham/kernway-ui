/**
 * ui-color's drawn picker (components.md 9.6), for screens where the system's colour dialog does not
 * fit: asked for like the drawn date picker (`x-ui-options.picker: "drawn"`, or `data-ui-picker` on
 * an ancestor). The swatch button opens a popover (a bottom sheet on narrow or touch screens) with
 * an area of saturation (across) and brightness (up) and a hue bar under it.
 *
 * Both are sliders for the keyboard: on the area ← → change the saturation and ↑ ↓ the brightness,
 * on the bar the arrows change the hue; Shift moves ten times as far, Home / End go to the ends.
 * A pointer drags on either. Every change is the field's value at once; Escape or Enter closes.
 */
import { el, uid } from "../../dom/field-element.ts";
import { localize, t } from "../../dom/i18n.ts";
import { placePopover } from "../../dom/popup.ts";
import { hexToHsv, hsvToHex } from "./color-model.ts";

export interface UiColorPickerHost {
  element: HTMLElement;
  locale(): string;
  value(): string | null;
  locked(): boolean;
  take(hex: string): void;
}

const clamp = (n: number, lo = 0, hi = 1): number => Math.min(hi, Math.max(lo, n));

export class UiColorPicker {
  readonly button: HTMLButtonElement;
  readonly popup: HTMLElement;
  readonly #area: HTMLElement;
  readonly #hue: HTMLElement;
  readonly #h: UiColorPickerHost;
  /** The colour being chosen (the hue stays when the colour is grey). */
  #hsv = { h: 0, s: 0, v: 0 };

  constructor(host: UiColorPickerHost) {
    this.#h = host;
    const id = uid("ui-color-popup");
    this.button = localize(el("button", { type: "button", class: "ui-color__picker" }), "ui.color.picker", "aria-label", host.element);
    this.button.setAttribute("aria-haspopup", "dialog");
    this.button.setAttribute("aria-expanded", "false");
    this.button.setAttribute("aria-controls", id);
    this.button.addEventListener("click", () => (this.popup.matches(":popover-open") ? this.close() : this.open()));
    this.#area = localize(el("div", { class: "ui-color__area", tabIndex: 0 }), "ui.color.area", "aria-label", host.element);
    this.#area.setAttribute("role", "slider");
    this.#area.append(el("span", { class: "ui-color__thumb" }));
    this.#hue = localize(el("div", { class: "ui-color__hue", tabIndex: 0 }), "ui.color.hue", "aria-label", host.element);
    this.#hue.setAttribute("role", "slider");
    this.#hue.setAttribute("aria-valuemin", "0");
    this.#hue.setAttribute("aria-valuemax", "360");
    this.#hue.append(el("span", { class: "ui-color__thumb" }));
    this.popup = el("div", { class: "ui-surface ui-select__popup ui-color__popup", id }, this.#area, this.#hue);
    this.popup.setAttribute("popover", "auto");
    this.popup.setAttribute("role", "dialog");
    localize(this.popup, "ui.color.picker", "aria-label", host.element);
    this.popup.addEventListener("toggle", (e) => {
      const open = (e as ToggleEvent).newState === "open";
      this.button.setAttribute("aria-expanded", String(open));
      if (!open && (this.popup.contains(document.activeElement) || document.activeElement === document.body)) this.button.focus();
    });
    this.popup.addEventListener("keydown", (e) => {
      if ((e.key === "Escape" || e.key === "Enter") && !e.defaultPrevented) {
        e.preventDefault();
        this.close();
      }
    });
    this.#drag(this.#area, (x, y) => this.#set({ s: x, v: 1 - y }));
    this.#drag(this.#hue, (x) => this.#set({ h: x * 360 }));
    this.#area.addEventListener("keydown", (e) => {
      const step = e.shiftKey ? 0.1 : 0.01;
      const { s, v } = this.#hsv;
      const rtl = getComputedStyle(host.element).direction === "rtl" ? -1 : 1;
      const to: Record<string, Partial<{ h: number; s: number; v: number }>> = {
        ArrowRight: { s: s + step * rtl }, ArrowLeft: { s: s - step * rtl }, ArrowUp: { v: v + step }, ArrowDown: { v: v - step }, Home: { s: 0 }, End: { s: 1 }, PageUp: { v: 1 }, PageDown: { v: 0 },
      };
      const change = to[e.key];
      if (!change) return;
      e.preventDefault();
      this.#set(change);
    });
    this.#hue.addEventListener("keydown", (e) => {
      const step = e.shiftKey ? 10 : 1;
      const rtl = getComputedStyle(host.element).direction === "rtl" ? -1 : 1;
      const { h } = this.#hsv;
      const to: Record<string, number> = { ArrowRight: h + step * rtl, ArrowUp: h + step, ArrowLeft: h - step * rtl, ArrowDown: h - step, Home: 0, End: 359 };
      const next = to[e.key];
      if (next === undefined) return;
      e.preventDefault();
      this.#set({ h: (next + 360) % 360 });
    });
    new ResizeObserver(() => this.popup.matches(":popover-open") && placePopover(this.popup, this.button, host.element)).observe(this.popup);
  }

  open(): void {
    if (this.#h.locked()) return;
    const hex = this.#h.value();
    if (hex) this.#hsv = hexToHsv(hex);
    this.popup.showPopover();
    placePopover(this.popup, this.button, this.#h.element);
    this.show();
    this.#area.focus();
  }

  /** Closes it; focus inside goes back to the swatch. */
  close(): void {
    if (!this.popup.matches(":popover-open")) return;
    const inside = this.popup.contains(document.activeElement);
    this.popup.hidePopover();
    if (inside) this.button.focus();
  }

  /** The value changed from outside: the button's swatch and the open picker follow it. */
  show(): void {
    const hex = this.#h.value();
    // Grey keeps the hue it had (its own hue is 0); a colour from outside brings its own.
    if (hex && hsvToHex(this.#hsv.h, this.#hsv.s, this.#hsv.v) !== hex) this.#hsv = hexToHsv(hex);
    const { h, s, v } = this.#hsv;
    const p = this.popup.style;
    p.setProperty("--_hue", String(h));
    p.setProperty("--_s", String(s));
    p.setProperty("--_v", String(v));
    const locale = this.#h.locale();
    const pct = new Intl.NumberFormat(locale, { style: "percent" });
    this.#area.setAttribute("aria-valuetext", t(locale, "ui.color.areaValue", { saturation: pct.format(s), brightness: pct.format(v) }));
    this.#hue.setAttribute("aria-valuenow", String(Math.round(h)));
    this.#hue.setAttribute("aria-valuetext", `${Math.round(h)}°`);
  }

  #set(change: Partial<{ h: number; s: number; v: number }>): void {
    const next = { ...this.#hsv, ...change };
    this.#hsv = { h: clamp(next.h, 0, 359.99), s: clamp(next.s), v: clamp(next.v) };
    this.#h.take(hsvToHex(this.#hsv.h, this.#hsv.s, this.#hsv.v));
    this.show();
  }

  /** A pointer pressed and dragged on `box` gives its place as 0–1 across and down. */
  #drag(box: HTMLElement, at: (x: number, y: number) => void): void {
    const read = (e: PointerEvent): void => {
      const r = box.getBoundingClientRect();
      const x = clamp((e.clientX - r.left) / r.width);
      const rtl = getComputedStyle(box).direction === "rtl";
      at(rtl ? 1 - x : x, clamp((e.clientY - r.top) / r.height));
    };
    box.addEventListener("pointerdown", (e) => {
      if (this.#h.locked()) return;
      box.setPointerCapture(e.pointerId);
      box.focus();
      read(e);
    });
    box.addEventListener("pointermove", (e) => {
      if (box.hasPointerCapture(e.pointerId)) read(e);
    });
  }
}
