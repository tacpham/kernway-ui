/**
 * <ui-calendar path="/day">: a calendar on the page (components.md 4), no popup. One date
 * ("2026-12-02") for a `date` field; a from/to range for an object field with `x-ui-range`, stored
 * half-open as ui-date-range stores it (range-model.ts): the first day chosen starts it, the range
 * follows the pointer or the keyboard, the second day ends it (either order).
 *
 * Options: `x-ui-options: { months: 1 | 2, weekNumbers: true, min, max }` (a range takes `min`,
 * `max`, `maxSpanDays` from `x-ui-range`); `x-ui-disabledDates` names a `registry.dates` function
 * whose days are greyed out. Weeks start on the locale's first day; today is marked.
 *
 * Each month is a WAI-ARIA grid with one tab stop on the keyboard day: arrows move a day or a week,
 * Home/End the week's ends, PageUp/PageDown a month (Shift: a year), Enter or Space chooses. The
 * buttons before and after move the months shown; the month names are announced.
 */
import { el, UiFieldElement } from "../../dom/field-element.ts";
import { fromValue, toValue, type UiDayRange } from "../date-range/range-model.ts";
import { isDay, type UiDayRules } from "./calendar-model.ts";
import { UiCalendarView } from "./calendar-view.ts";

interface Options {
  months?: number;
  weekNumbers?: boolean;
  min?: string;
  max?: string;
}

export class UiCalendar extends UiFieldElement {
  protected box!: HTMLElement;
  #view!: UiCalendarView;
  #locked = false;

  protected get control(): HTMLElement {
    return this.box;
  }

  get #range(): boolean {
    const s = this.field?.schema;
    return !!s && (s.type === "object" || s["x-ui-range"] !== undefined);
  }

  get #opts(): Options {
    return (this.field?.schema?.["x-ui-options"] ?? {}) as Options;
  }

  get #rules(): UiDayRules & { span?: number } {
    const s = this.field?.schema;
    const r = (s?.["x-ui-range"] ?? {}) as Record<string, unknown>;
    const o = this.#opts;
    const day = (x: unknown): string | undefined => (typeof x === "string" ? x.slice(0, 10) : undefined);
    const out: UiDayRules & { span?: number } = {};
    const min = day(r["min"]) ?? day(o.min);
    const max = day(r["max"]) ?? day(o.max);
    if (min) out.min = min;
    if (max) out.max = max;
    if (typeof r["maxSpanDays"] === "number") out.span = r["maxSpanDays"];
    const name = s?.["x-ui-disabledDates"];
    const fn = typeof name === "string" ? this.form?.registry.dates?.[name] : undefined;
    if (fn) out.blocked = fn;
    return out;
  }

  get #picked(): UiDayRange {
    const v = this.field?.value.peek();
    if (this.#range) return fromValue(v);
    return isDay(v) ? { from: v, to: v } : {};
  }

  protected build(): void {
    this.#view = new UiCalendarView({
      element: this,
      locale: () => this.locale,
      range: () => this.#range,
      picked: () => this.#picked,
      rules: () => this.#rules,
      count: () => (this.#opts.months === 2 ? 2 : 1),
      weekNumbers: () => this.#opts.weekNumbers === true,
      locked: () => this.#locked,
      choose: (r) => this.commit(this.#range ? toValue(r) : r.from),
    });
    this.box = this.#view.box;
    this.box.setAttribute("role", "group");
    this.box.setAttribute("aria-labelledby", this.labelEl.id);
    this.frame(this.box);
  }

  protected show(): void {
    // The value's month comes into view (when it is not already); otherwise the view stays.
    this.#view.show();
  }

  protected lock(locked: boolean): void {
    this.#locked = locked;
    this.#view.paint();
  }
}

if (!customElements.get("ui-calendar")) customElements.define("ui-calendar", UiCalendar);
