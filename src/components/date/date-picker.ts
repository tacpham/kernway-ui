/**
 * The drawn date picker (components.md 4.1): for screens where the browser's own date control does
 * not fit (its look and its calendar come from the system, its targets are small on touch screens).
 * A field asks for it with `x-ui-options.picker: "calendar"`; a whole app or screen with
 * `data-ui-picker="calendar"` on an ancestor (`<html>`); `"native"` keeps the browser's control.
 *
 * What it adds to a date field: a text box where the day is typed in the person's order
 * ("05/12/2026", read with any marks between the numbers), and a button that opens the months
 * (calendar-view.ts) in a popover, a bottom sheet on narrow or touch screens. Alt+↓ (or ↓) in the box
 * opens it too; choosing a day closes it and gives focus back to the box; Escape closes it.
 */
import { el, uid } from "../../dom/field-element.ts";
import { localize } from "../../dom/i18n.ts";
import { placeBelow } from "../../dom/popup.ts";
import type { UiDayRange } from "../date-range/range-model.ts";
import type { UiDayRules } from "../calendar/calendar-model.ts";
import { UiCalendarView } from "../calendar/calendar-view.ts";

/** Whether `element` (a date field with `schema`) uses the drawn picker. */
export function wantsCalendar(element: Element, options: unknown): boolean {
  const own = (options as { picker?: unknown } | undefined)?.picker;
  if (own === "calendar" || own === "native") return own === "calendar";
  return element.closest("[data-ui-picker]")?.getAttribute("data-ui-picker") === "calendar";
}

export interface UiDatePickerHost {
  element: HTMLElement;
  locale(): string;
  range(): boolean;
  picked(): UiDayRange;
  rules(): UiDayRules & { span?: number };
  locked(): boolean;
  /** The days chosen (one day: from = to). */
  choose(value: UiDayRange): void;
  /** Where focus goes back to when the popover closes. */
  back(): HTMLElement;
  /** Names the popover (the field's label). */
  labelledBy: string;
}

export class UiDatePicker {
  /** The button that opens the months. */
  readonly button: HTMLButtonElement;
  readonly popup: HTMLElement;
  readonly #view: UiCalendarView;
  readonly #h: UiDatePickerHost;

  constructor(host: UiDatePickerHost) {
    this.#h = host;
    const id = uid("ui-date-popup");
    this.#view = new UiCalendarView({
      element: host.element,
      locale: () => host.locale(),
      range: () => host.range(),
      picked: () => host.picked(),
      rules: () => host.rules(),
      // Two months side by side for a range when the window has room.
      count: () => (host.range() && innerWidth >= 640 ? 2 : 1),
      weekNumbers: () => false,
      locked: () => host.locked(),
      choose: (r) => {
        host.choose(r);
        this.close();
      },
    });
    this.button = localize(el("button", { type: "button", class: "ui-button ui-date__open", "data-ui-quiet": "" }), "ui.date.open", "aria-label", host.element);
    this.button.setAttribute("aria-haspopup", "dialog");
    this.button.setAttribute("aria-expanded", "false");
    this.button.setAttribute("aria-controls", id);
    this.button.addEventListener("click", () => (this.isOpen ? this.close() : this.open()));
    this.popup = el("div", { class: "ui-surface ui-select__popup ui-date__popup", id }, this.#view.box);
    this.popup.setAttribute("popover", "auto");
    this.popup.setAttribute("role", "dialog");
    this.popup.setAttribute("aria-labelledby", host.labelledBy);
    this.popup.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !e.defaultPrevented) {
        e.preventDefault();
        this.close();
      }
    });
    this.popup.addEventListener("toggle", (e) => {
      const open = (e as ToggleEvent).newState === "open";
      this.button.setAttribute("aria-expanded", String(open));
      if (!open) {
        this.#view.reset();
        if (host.element.contains(document.activeElement) || this.popup.contains(document.activeElement) || document.activeElement === document.body) host.back().focus();
      }
    });
    new ResizeObserver(() => this.#place()).observe(this.popup);
  }

  get isOpen(): boolean {
    return this.popup.matches(":popover-open");
  }

  open(): void {
    if (this.#h.locked() || this.isOpen) return;
    this.popup.showPopover();
    this.#view.show(this.#h.picked().from);
    this.#place();
    this.#view.focus();
  }

  close(): void {
    if (this.isOpen) this.popup.hidePopover();
  }

  /** The value changed from outside: the open months show it. */
  paint(): void {
    if (this.isOpen) this.#view.paint();
  }

  /** Keys of the text box that open the months (↓, Alt+↓). */
  key(e: KeyboardEvent): void {
    if (e.key === "ArrowDown" && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      this.open();
    }
  }

  #place(): void {
    if (!this.isOpen) return;
    const host = this.#h.element;
    const sheet = innerWidth < 480 || matchMedia("(pointer: coarse)").matches || !!host.closest('[data-ui-input="touch"]');
    this.popup.toggleAttribute("data-ui-sheet", sheet);
    const s = this.popup.style;
    if (sheet) {
      s.insetBlockStart = s.insetInlineStart = s.inlineSize = "";
      return;
    }
    placeBelow(this.popup, this.#h.back().parentElement ?? host, innerHeight);
    s.inlineSize = "";
    const box = this.popup.getBoundingClientRect();
    if (getComputedStyle(host).direction !== "rtl" && box.right > innerWidth - 8) s.insetInlineStart = `${Math.max(8, innerWidth - box.width - 8)}px`;
  }
}
