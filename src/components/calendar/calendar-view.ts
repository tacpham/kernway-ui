/**
 * The months of a calendar (components.md 4): the head with the buttons that move the months and
 * their names, and one WAI-ARIA grid per month with one tab stop on the keyboard day. Used by
 * ui-calendar (on the page) and by the date fields' drawn picker (in a popover).
 *
 * Arrows move a day or a week, Home/End the week's ends, PageUp/PageDown a month (Shift: a year),
 * Enter or Space chooses. A range takes two days (either order) and follows the pointer or the
 * keyboard between them; Escape drops the first day.
 */
import { el, uid } from "../../dom/field-element.ts";
import { localize, t } from "../../dom/i18n.ts";
import { today, type UiDayRange } from "../date-range/range-model.ts";
import { addMonths, dayAllowed, dayNumber, isoWeek, monthOf, monthWeeks, moveDay, weekday, weekStartOf, type UiDayRules } from "./calendar-model.ts";

export interface UiCalendarHost {
  /** The element the view belongs to (its language and writing direction). */
  element: HTMLElement;
  locale(): string;
  /** A from/to range rather than one day. */
  range(): boolean;
  /** The chosen days (one day: from = to). */
  picked(): UiDayRange;
  rules(): UiDayRules & { span?: number };
  /** How many months side by side (1 or 2). */
  count(): number;
  weekNumbers(): boolean;
  locked(): boolean;
  /** A day was chosen (one day), or a range was completed. */
  choose(value: UiDayRange): void;
}

/**
 * The column titles' day names: the short ones ("Mon"), or the narrow ones where the short ones are
 * long ("Th 2" → "T2") and the narrow ones still tell the days apart (not "S", "S").
 */
function weekdayNames(locale: string): (day: Date) => string {
  const short = new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: "UTC" });
  const narrow = new Intl.DateTimeFormat(locale, { weekday: "narrow", timeZone: "UTC" });
  const week = Array.from({ length: 7 }, (_, i) => new Date(Date.UTC(2026, 0, 4 + i, 12)));
  const long = week.some((d) => [...short.format(d)].length > 3);
  const distinct = new Set(week.map((d) => narrow.format(d))).size === 7;
  const f = long && distinct ? narrow : short;
  return (d) => f.format(d);
}

export class UiCalendarView {
  readonly box: HTMLElement;
  readonly #h: UiCalendarHost;
  readonly #id = uid("ui-calendar-view");
  readonly #months: HTMLElement;
  readonly #title: HTMLElement;
  /** The first month shown. */
  #view = "";
  /** The keyboard day. */
  #active = "";
  /** A range's first day, while the second is being chosen. */
  #anchor: string | null = null;
  #hover: string | null = null;

  constructor(host: UiCalendarHost) {
    this.#h = host;
    const nav = (dir: "prev" | "next"): HTMLButtonElement => {
      const b = localize(el("button", { type: "button", class: "ui-button ui-calendar__nav", "data-ui-variant": "ghost", "data-ui-dir": dir }), `ui.calendar.${dir}`, "aria-label", host.element);
      b.addEventListener("click", () => this.#shift(dir === "prev" ? -1 : 1));
      return b;
    };
    this.#title = el("span", { class: "ui-calendar__title" });
    this.#title.setAttribute("aria-live", "polite");
    this.#months = el("div", { class: "ui-calendar__months" });
    this.box = el("div", { class: "ui-calendar__box" }, el("div", { class: "ui-calendar__head" }, nav("prev"), this.#title, nav("next")), this.#months);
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
        this.paint();
      }
    });
  }

  /** Whether a range's first day is chosen and the second is awaited. */
  get choosing(): boolean {
    return this.#anchor !== null;
  }

  /** Brings `day` (else the value's first day, else today) into view as the keyboard day. */
  show(day?: string): void {
    const r = this.#h.picked();
    if (day) this.#active = day;
    else if (!this.#active || (r.from && !this.#inView(r.from))) this.#active = r.from ?? today();
    if (!this.#inView(this.#active)) this.#view = monthOf(this.#active);
    this.draw();
  }

  /** Drops a range's first day. */
  reset(): void {
    this.#anchor = this.#hover = null;
    this.paint();
  }

  focus(): void {
    this.#months.querySelector<HTMLElement>(`[data-ui-day="${this.#active}"]:not([data-ui-outside])`)?.focus();
  }

  #dayAt(target: EventTarget | null): string | null {
    return (target as Element | null)?.closest<HTMLElement>("[data-ui-day]")?.dataset["uiDay"] ?? null;
  }

  #inView(d: string): boolean {
    return !!this.#view && d >= this.#view && d < addMonths(this.#view, this.#h.count());
  }

  #shift(n: number): void {
    this.#view = addMonths(this.#view, n);
    if (!this.#inView(this.#active)) this.#active = this.#view;
    this.draw();
  }

  /** Whether `d` can be chosen now (a range's second day stays within `maxSpanDays` of the first). */
  #allowed(d: string): boolean {
    const r = this.#h.rules();
    if (!dayAllowed(d, r)) return false;
    if (this.#anchor && r.span) return Math.abs(dayNumber(d) - dayNumber(this.#anchor)) < r.span;
    return true;
  }

  #choose(d: string): void {
    if (this.#h.locked() || !this.#allowed(d)) return this.paint();
    if (!this.#h.range()) {
      this.#h.choose({ from: d, to: d });
      return this.paint();
    }
    if (!this.#anchor) {
      this.#anchor = d;
      this.#hover = d;
      return this.paint();
    }
    const [from, to] = [this.#anchor, d].sort() as [string, string];
    this.#anchor = this.#hover = null;
    this.#h.choose({ from, to });
    this.paint();
  }

  #key(e: KeyboardEvent): void {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      return this.#choose(this.#active);
    }
    if (e.key === "Escape" && this.#anchor) {
      e.preventDefault();
      e.stopPropagation();
      return this.reset();
    }
    const next = moveDay(this.#active, e.key, { shift: e.shiftKey, rtl: getComputedStyle(this.#h.element).direction === "rtl", weekStart: weekStartOf(this.#h.locale()) });
    if (!next) return;
    e.preventDefault();
    this.#active = next;
    if (this.#anchor) this.#hover = next;
    if (!this.#inView(next)) {
      this.#view = next < this.#view ? monthOf(next) : addMonths(monthOf(next), 1 - this.#h.count());
      this.draw();
    } else this.paint();
    this.focus();
  }

  /** Builds the months shown. */
  draw(): void {
    const locale = this.#h.locale();
    const had = this.#months.contains(document.activeElement);
    const ws = weekStartOf(locale);
    const monthName = new Intl.DateTimeFormat(locale, { month: "long", year: "numeric", timeZone: "UTC" });
    const dayName = weekdayNames(locale);
    const longName = new Intl.DateTimeFormat(locale, { weekday: "long", timeZone: "UTC" });
    const num = new Intl.NumberFormat(locale);
    const weeks = this.#h.weekNumbers();
    const names: string[] = [];
    const grids = Array.from({ length: this.#h.count() }, (_, m) => {
      const month = addMonths(this.#view, m);
      const name = monthName.format(new Date(`${month}T12:00:00Z`));
      names.push(name);
      const caption = el("div", { class: "ui-calendar__month-name", id: `${this.#id}-m${m}` }, name);
      const grid = el("table", { class: "ui-calendar__grid" });
      grid.setAttribute("role", "grid");
      grid.setAttribute("aria-labelledby", caption.id);
      const rows = monthWeeks(month, ws);
      const head = el("tr");
      if (weeks) head.append(el("th", { scope: "col", class: "ui-calendar__week", abbr: t(locale, "ui.calendar.week") }, t(locale, "ui.calendar.wk")));
      for (const d of rows[0]!) {
        const at = new Date(`${d}T12:00:00Z`);
        head.append(el("th", { scope: "col", abbr: longName.format(at) }, dayName(at)));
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
    this.paint();
    if (had) this.focus();
  }

  /** The state of every day: chosen, in the range, today, blocked, the keyboard day. */
  paint(): void {
    const locale = this.#h.locale();
    const range = this.#h.range();
    const locked = this.#h.locked();
    const r = this.#h.picked();
    const now = today();
    const full = new Intl.DateTimeFormat(locale, { dateStyle: "full", timeZone: "UTC" });
    let from = r.from;
    let to = r.to;
    if (this.#anchor) [from, to] = [this.#anchor, this.#hover ?? this.#anchor].sort() as [string, string];
    for (const td of this.#months.querySelectorAll<HTMLElement>("[data-ui-day]")) {
      const d = td.dataset["uiDay"]!;
      const out = td.hasAttribute("data-ui-outside");
      const ok = this.#allowed(d) && !locked;
      const a = (name: string, v: string | null): void => (v === null ? td.removeAttribute(name) : td.setAttribute(name, v));
      const inside = !out && !!from && !!to && d >= from && d <= to;
      a("aria-label", out ? null : full.format(new Date(`${d}T12:00:00Z`)));
      a("aria-hidden", out ? "true" : null);
      a("aria-selected", out ? null : String(!this.#anchor && (d === r.from || d === r.to || (range && inside))));
      a("aria-disabled", out || ok ? null : "true");
      a("aria-current", !out && d === now ? "date" : null);
      a("data-ui-range", !range || !inside ? null : d === from && d === to ? "single" : d === from ? "start" : d === to ? "end" : "inside");
      a("tabindex", out ? null : d === this.#active ? "0" : "-1");
    }
  }
}
