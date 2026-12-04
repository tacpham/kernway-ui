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
import { t } from "../../dom/i18n.ts";
import { fromValue, today, toValue, type UiDayRange } from "../date-range/range-model.ts";
import { addMonths, dayAllowed, dayNumber, isDay, isoWeek, monthOf, monthWeeks, moveDay, weekday, weekStartOf, type UiDayRules } from "./calendar-model.ts";

interface Options {
  months?: number;
  weekNumbers?: boolean;
  min?: string;
  max?: string;
}

export class UiCalendar extends UiFieldElement {
  protected box!: HTMLElement;
  #prev!: HTMLButtonElement;
  #next!: HTMLButtonElement;
  #title!: HTMLElement;
  #months!: HTMLElement;
  /** The first month shown. */
  #view = "";
  /** The keyboard day. */
  #active = "";
  /** A range's first day, while the second is being chosen. */
  #anchor: string | null = null;
  #hover: string | null = null;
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

  get #count(): number {
    return this.#opts.months === 2 ? 2 : 1;
  }

  get #weekStart(): number {
    return weekStartOf(this.locale);
  }

  get #picked(): UiDayRange {
    const v = this.field?.value.peek();
    if (this.#range) return fromValue(v);
    return isDay(v) ? { from: v, to: v } : {};
  }

  protected build(): void {
    const locale = this.locale;
    this.#prev = el("button", { type: "button", class: "ui-button ui-calendar__nav", "data-ui-variant": "ghost", "data-ui-dir": "prev" });
    this.#next = el("button", { type: "button", class: "ui-button ui-calendar__nav", "data-ui-variant": "ghost", "data-ui-dir": "next" });
    this.#prev.setAttribute("aria-label", t(locale, "ui.calendar.prev"));
    this.#next.setAttribute("aria-label", t(locale, "ui.calendar.next"));
    this.#prev.addEventListener("click", () => this.#shift(-1));
    this.#next.addEventListener("click", () => this.#shift(1));
    this.#title = el("span", { class: "ui-calendar__title" });
    this.#title.setAttribute("aria-live", "polite");
    this.#months = el("div", { class: "ui-calendar__months" });
    this.box = el("div", { class: "ui-calendar__box" }, el("div", { class: "ui-calendar__head" }, this.#prev, this.#title, this.#next), this.#months);
    this.box.setAttribute("role", "group");
    this.box.setAttribute("aria-labelledby", this.labelEl.id);
    this.#months.addEventListener("keydown", (e) => this.#key(e));
    this.#months.addEventListener("click", (e) => {
      const d = this.#dayAt(e.target);
      if (!d) return;
      this.#active = d;
      this.#choose(d);
    });
    this.#months.addEventListener("pointerover", (e) => {
      const d = this.#dayAt(e.target);
      if (this.#anchor && d && d !== this.#hover) {
        this.#hover = d;
        this.#paint();
      }
    });
    this.frame(this.box);
  }

  #dayAt(target: EventTarget | null): string | null {
    return (target as Element | null)?.closest<HTMLElement>("[data-ui-day]")?.dataset["uiDay"] ?? null;
  }

  protected show(): void {
    // The value's month comes into view (when it is not already); otherwise the view stays.
    const r = this.#picked;
    if (!this.#active || (r.from && !this.#inView(r.from))) this.#active = r.from ?? today();
    if (!this.#inView(this.#active)) this.#view = monthOf(this.#active);
    this.#draw();
  }

  protected lock(locked: boolean): void {
    this.#locked = locked;
    this.#paint();
  }

  #inView(d: string): boolean {
    return !!this.#view && d >= this.#view && d < addMonths(this.#view, this.#count);
  }

  #shift(n: number): void {
    this.#view = addMonths(this.#view, n);
    if (!this.#inView(this.#active)) this.#active = this.#view;
    this.#draw();
  }

  /** Whether `d` can be chosen now (a range's second day stays within `maxSpanDays` of the first). */
  #allowed(d: string): boolean {
    const r = this.#rules;
    if (!dayAllowed(d, r)) return false;
    if (this.#anchor && r.span) return Math.abs(dayNumber(d) - dayNumber(this.#anchor)) < r.span;
    return true;
  }

  #choose(d: string): void {
    if (this.#locked || !this.#allowed(d)) return this.#paint();
    if (!this.#range) {
      this.commit(d);
      return this.#paint();
    }
    if (!this.#anchor) {
      this.#anchor = d;
      this.#hover = d;
      return this.#paint();
    }
    const [from, to] = [this.#anchor, d].sort() as [string, string];
    this.#anchor = this.#hover = null;
    this.commit(toValue({ from, to }));
    this.#paint();
  }

  #key(e: KeyboardEvent): void {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      return this.#choose(this.#active);
    }
    if (e.key === "Escape" && this.#anchor) {
      e.preventDefault();
      this.#anchor = this.#hover = null;
      return this.#paint();
    }
    const next = moveDay(this.#active, e.key, { shift: e.shiftKey, rtl: getComputedStyle(this).direction === "rtl", weekStart: this.#weekStart });
    if (!next) return;
    e.preventDefault();
    this.#active = next;
    if (this.#anchor) this.#hover = next;
    if (!this.#inView(next)) {
      this.#view = next < this.#view ? monthOf(next) : addMonths(monthOf(next), 1 - this.#count);
      this.#draw();
    } else this.#paint();
    this.#focus();
  }

  #focus(): void {
    this.#months.querySelector<HTMLElement>(`[data-ui-day="${this.#active}"]:not([data-ui-outside])`)?.focus();
  }

  /** Builds the months shown. */
  #draw(): void {
    const locale = this.locale;
    const had = this.#months.contains(document.activeElement);
    const ws = this.#weekStart;
    const monthName = new Intl.DateTimeFormat(locale, { month: "long", year: "numeric", timeZone: "UTC" });
    const dayName = new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: "UTC" });
    const longName = new Intl.DateTimeFormat(locale, { weekday: "long", timeZone: "UTC" });
    const num = new Intl.NumberFormat(locale);
    const weeks = this.#opts.weekNumbers === true;
    const names: string[] = [];
    const grids = Array.from({ length: this.#count }, (_, m) => {
      const month = addMonths(this.#view, m);
      const name = monthName.format(new Date(`${month}T12:00:00Z`));
      names.push(name);
      const caption = el("div", { class: "ui-calendar__month-name", id: `${this.id_}-m${m}` }, name);
      const grid = el("table", { class: "ui-calendar__grid" });
      grid.setAttribute("role", "grid");
      grid.setAttribute("aria-labelledby", caption.id);
      const rows = monthWeeks(month, ws);
      const head = el("tr");
      if (weeks) head.append(el("th", { scope: "col", class: "ui-calendar__week", abbr: t(locale, "ui.calendar.week") }, t(locale, "ui.calendar.wk")));
      for (const d of rows[0]!) {
        const at = new Date(`${d}T12:00:00Z`);
        head.append(el("th", { scope: "col", abbr: longName.format(at) }, dayName.format(at)));
      }
      const body = el("tbody");
      for (const week of rows) {
        const tr = el("tr");
        // A row of only the next month's days keeps its place (the grid's height stays) unseen.
        if (week.every((d) => monthOf(d) !== month)) tr.setAttribute("data-ui-outside", "");
        // The ISO week is the one of the row's Thursday (rows may start on Sunday).
        if (weeks) tr.append(el("th", { scope: "row", class: "ui-calendar__week" }, num.format(isoWeek(week.find((d) => weekday(d) === 4)!).week)));
        for (const d of week) {
          const td = el("td", { class: "ui-calendar__day" }, num.format(Number(d.slice(8, 10))));
          td.setAttribute("role", "gridcell");
          td.dataset["uiDay"] = d;
          if (monthOf(d) !== month) td.setAttribute("data-ui-outside", "");
          tr.append(td);
        }
        body.append(tr);
      }
      grid.append(el("thead", {}, head), body);
      return el("div", { class: "ui-calendar__month" }, caption, grid);
    });
    this.#title.textContent = names.join(" – ");
    this.#months.replaceChildren(...grids);
    this.#paint();
    if (had) this.#focus();
  }

  /** The state of every day: chosen, in the range, today, blocked, the keyboard day. */
  #paint(): void {
    const locale = this.locale;
    const r = this.#picked;
    const now = today();
    const full = new Intl.DateTimeFormat(locale, { dateStyle: "full", timeZone: "UTC" });
    let from = r.from;
    let to = r.to;
    if (this.#anchor) [from, to] = [this.#anchor, this.#hover ?? this.#anchor].sort() as [string, string];
    for (const td of this.#months.querySelectorAll<HTMLElement>("[data-ui-day]")) {
      const d = td.dataset["uiDay"]!;
      const out = td.hasAttribute("data-ui-outside");
      const ok = this.#allowed(d) && !this.#locked;
      const a = (name: string, v: string | null): void => (v === null ? td.removeAttribute(name) : td.setAttribute(name, v));
      const inside = !out && !!from && !!to && d >= from && d <= to;
      a("aria-label", out ? null : full.format(new Date(`${d}T12:00:00Z`)));
      a("aria-hidden", out ? "true" : null);
      a("aria-selected", out ? null : String(!this.#anchor && (d === r.from || d === r.to || (this.#range && inside))));
      a("aria-disabled", out || ok ? null : "true");
      a("aria-current", !out && d === now ? "date" : null);
      a("data-ui-range", !this.#range || !inside ? null : d === from && d === to ? "single" : d === from ? "start" : d === to ? "end" : "inside");
      a("tabindex", out ? null : d === this.#active ? "0" : "-1");
    }
  }
}

if (!customElements.get("ui-calendar")) customElements.define("ui-calendar", UiCalendar);
