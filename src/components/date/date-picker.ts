/**
 * The drawn date picker (components.md 4.1): for screens where the browser's own date control does
 * not fit (its look and its calendar come from the system, its targets are small on touch screens).
 * A field asks for it with `x-ui-options.picker: "drawn"` (or "calendar"); a whole app or screen
 * with `data-ui-picker="drawn"` on an ancestor (`<html>`); `"native"` keeps the browser's control
 * (popup.ts `wantsDrawn`).
 *
 * What it adds to a date field: a text box where the day is typed in the person's order
 * ("05/12/2026", read with any marks between the numbers), and a button that opens the months
 * (calendar-view.ts) in a popover, a bottom sheet on narrow screens. Alt+↓ (or ↓) in the box
 * opens it too; choosing a day closes it and gives focus back to the box; Escape closes it.
 *
 * A row of buttons under the months when the field asks for it (`footer`: "clear", "today"):
 * Clear empties the field (not on a required one), Today picks today (not outside the limits).
 */
import { el, uid } from "../../dom/field-element.ts";
import { localize } from "../../dom/i18n.ts";
import { placePopover } from "../../dom/popup.ts";
export { wantsDrawn } from "../../dom/popup.ts";
import type { UiDayRange } from "../date-range/range-model.ts";
import type { UiDayRules } from "../calendar/calendar-model.ts";
import { UiCalendarView } from "../calendar/calendar-view.ts";
import { today } from "../date-range/range-model.ts";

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
  /** The buttons under the months, in order ("clear", "today"); none by default. */
  footer?(): string[];
  /** Empties the field (the footer's Clear). */
  clear?(): void;
  /** Whether the field must have a value (no Clear then). */
  required?(): boolean;
}

export class UiDatePicker {
  /** The button that opens the months. */
  readonly button: HTMLButtonElement;
  readonly popup: HTMLElement;
  readonly #view: UiCalendarView;
  readonly #h: UiDatePickerHost;
  readonly #footer: HTMLElement;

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
    this.#footer = el("div", { class: "ui-calendar__footer", hidden: true });
    this.popup = el("div", { class: "ui-surface ui-select__popup ui-date__popup", id }, this.#view.box, this.#footer);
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
    this.#buttons();
    this.popup.showPopover();
    this.#view.show(this.#h.picked().from);
    this.#place();
    this.#view.focus();
  }

  /** Closes it; focus inside goes back to the text box. */
  close(): void {
    if (!this.isOpen) return;
    const inside = this.popup.contains(document.activeElement);
    this.popup.hidePopover();
    if (inside) this.#h.back().focus();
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

  /** The footer's buttons as the field asks now (Clear only when it may be empty). */
  #buttons(): void {
    const h = this.#h;
    const acts = (h.footer?.() ?? []).filter((a) => (a === "clear" && !h.required?.()) || a === "today");
    this.#footer.hidden = acts.length === 0;
    this.#footer.replaceChildren(
      ...acts.map((act) => {
        const b = localize(el("button", { type: "button", class: "ui-button", "data-act": act, "data-ui-quiet": "" }), `ui.date.${act}`, null, h.element);
        if (act === "today") {
          const day = today();
          const { min, max } = h.rules();
          b.disabled = (!!min && day < min) || (!!max && day > max);
          b.addEventListener("click", () => {
            h.choose({ from: day, to: day });
            this.close();
          });
        } else {
          b.addEventListener("click", () => {
            h.clear?.();
            this.close();
          });
        }
        return b;
      }),
    );
  }

  #place(): void {
    if (this.isOpen) placePopover(this.popup, this.#h.back().parentElement ?? this.#h.element, this.#h.element);
  }
}
