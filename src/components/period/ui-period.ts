/**
 * <ui-month>, <ui-quarter>, <ui-year>, <ui-week> (components.md 4.4): a field that chooses a
 * period, or on an object field with `x-ui-range` a range of them (period-model.ts: one period is
 * its ISO code, a range is stored half-open as dates).
 *
 * A combobox opens a popover (a bottom sheet on narrow or touch screens) holding a page of periods:
 * the months or quarters of a year, 12 years, or the weeks of a month. It is a WAI-ARIA grid with one
 * tab stop: arrows move, PageUp/PageDown change the page, Home/End go to the row's ends, Enter or
 * Space chooses; a range takes two choices (either order) and shows the periods between. Escape
 * closes. Limits: `x-ui-options.min` / `max` (a period code or a date), or a range's `x-ui-range`.
 */
import { el, UiFieldElement } from "../../dom/field-element.ts";
import { t } from "../../dom/i18n.ts";
import { placeBelow } from "../../dom/popup.ts";
import { today } from "../date-range/range-model.ts";
import { dayNumber, dayString } from "../calendar/calendar-model.ts";
import {
  isPeriod, limitDay, periodAllowed, periodEnd, periodLabel, periodOf, periodPage, periodRangeOf, periodRangeValue, periodStart, stepPage, type UiPeriodKind, type UiPeriodPage,
} from "./period-model.ts";

abstract class UiPeriod extends UiFieldElement {
  protected abstract readonly kind: UiPeriodKind;
  protected trigger!: HTMLElement;
  #text!: HTMLElement;
  #popup!: HTMLElement;
  #title!: HTMLElement;
  #grid!: HTMLElement;
  #page: UiPeriodPage | null = null;
  #active = "";
  #anchor: string | null = null;
  #hover: string | null = null;
  #locked = false;
  readonly #id = `${this.id_}-popup`;

  protected get control(): HTMLElement {
    return this.trigger;
  }

  get #range(): boolean {
    const s = this.field?.schema;
    return !!s && (s.type === "object" || s["x-ui-range"] !== undefined);
  }

  get #limits(): { min?: string; max?: string } {
    const s = this.field?.schema;
    const src = (this.#range ? s?.["x-ui-range"] : s?.["x-ui-options"]) as { min?: unknown; max?: unknown } | undefined;
    const out: { min?: string; max?: string } = {};
    const min = limitDay(this.kind, src?.min, "min");
    const max = limitDay(this.kind, src?.max, "max");
    if (min) out.min = min;
    if (max) out.max = max;
    return out;
  }

  /** The chosen periods: one, or a range's first and last. */
  get #picked(): { from?: string; to?: string } {
    const v = this.field?.value.peek();
    if (this.#range) return periodRangeOf(this.kind, v);
    return isPeriod(this.kind, v) ? { from: v, to: v } : {};
  }

  protected build(): void {
    const locale = this.locale;
    this.trigger = el("div", { class: "ui-control ui-select__trigger", id: `${this.id_}-input`, tabIndex: 0 });
    for (const [k, v] of [["role", "combobox"], ["aria-haspopup", "dialog"], ["aria-expanded", "false"], ["aria-controls", this.#id], ["aria-labelledby", `${this.labelEl.id} ${this.id_}-input`]]) this.trigger.setAttribute(k!, v!);
    this.#text = el("span", { class: "ui-select__value" });
    const chevron = el("span", { class: "ui-select__chevron" });
    chevron.setAttribute("aria-hidden", "true");
    this.trigger.append(this.#text, chevron);
    const nav = (dir: "prev" | "next"): HTMLButtonElement => {
      const b = el("button", { type: "button", class: "ui-button ui-period__nav", "data-ui-variant": "ghost", "data-ui-dir": dir });
      b.setAttribute("aria-label", t(locale, `ui.period.${dir}`));
      b.addEventListener("click", () => this.#turn(dir === "prev" ? -1 : 1));
      return b;
    };
    this.#title = el("span", { class: "ui-period__title" });
    this.#title.setAttribute("aria-live", "polite");
    this.#grid = el("table", { class: "ui-period__grid" });
    this.#grid.setAttribute("role", "grid");
    this.#grid.setAttribute("aria-labelledby", `${this.labelEl.id} ${this.id_}-title`);
    this.#title.id = `${this.id_}-title`;
    this.#popup = el("div", { class: "ui-surface ui-select__popup ui-period__popup", id: this.#id }, el("div", { class: "ui-period__head" }, nav("prev"), this.#title, nav("next")), this.#grid);
    this.#popup.setAttribute("popover", "auto");
    this.#popup.setAttribute("role", "dialog");
    this.#popup.setAttribute("aria-labelledby", this.labelEl.id);
    this.#popup.dataset["uiKind"] = this.kind;
    new ResizeObserver(() => this.#place()).observe(this.#popup);
    this.labelEl.addEventListener("click", () => this.trigger.focus());
    this.trigger.addEventListener("click", () => (this.#open ? this.#close() : this.#show()));
    this.trigger.addEventListener("keydown", (e) => {
      if (["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key)) {
        e.preventDefault();
        this.#show();
      }
    });
    this.#grid.addEventListener("keydown", (e) => this.#key(e));
    this.#grid.addEventListener("click", (e) => {
      const c = this.#cellAt(e.target);
      if (!c) return;
      this.#active = c;
      this.#choose(c);
    });
    this.#grid.addEventListener("pointerover", (e) => {
      const c = this.#cellAt(e.target);
      if (this.#anchor && c && c !== this.#hover) {
        this.#hover = c;
        this.#paint();
      }
    });
    this.#popup.addEventListener("toggle", (e) => {
      const open = (e as ToggleEvent).newState === "open";
      this.trigger.setAttribute("aria-expanded", String(open));
      if (!open) {
        this.#anchor = this.#hover = null;
        if (this.contains(document.activeElement) || document.activeElement === document.body) this.trigger.focus();
      }
    });
    this.frame(this.trigger);
    this.append(this.#popup);
  }

  #cellAt(target: EventTarget | null): string | null {
    return (target as Element | null)?.closest<HTMLElement>("[data-ui-period]")?.dataset["uiPeriod"] ?? null;
  }

  get #open(): boolean {
    return this.#popup.matches(":popover-open");
  }

  protected show(): void {
    const locale = this.locale;
    const r = this.#picked;
    const empty = !r.from && !r.to;
    this.#text.classList.toggle("ui-select__placeholder", empty);
    this.#text.textContent = empty ? t(locale, "ui.select.placeholder") : r.from === r.to || !this.#range ? periodLabel(this.kind, r.from ?? r.to!, locale) : `${r.from ? periodLabel(this.kind, r.from, locale) : "…"} – ${r.to ? periodLabel(this.kind, r.to, locale) : "…"}`;
    if (this.#open) this.#paint();
  }

  protected lock(locked: boolean): void {
    this.#locked = locked;
    if (locked) this.trigger.setAttribute("aria-readonly", "true");
    else this.trigger.removeAttribute("aria-readonly");
  }

  #show(): void {
    if (this.#locked || this.#open) return;
    this.#active = this.#picked.from ?? periodOf(this.kind, today());
    this.#page = periodPage(this.kind, this.#active);
    this.#popup.showPopover();
    this.#draw();
    this.#focus();
  }

  #close(): void {
    if (this.#open) this.#popup.hidePopover();
  }

  #turn(n: number): void {
    if (!this.#page) return;
    // The keyboard period keeps its place on the page.
    const at = Math.max(0, this.#page.rows.flat().indexOf(this.#active));
    this.#page = stepPage(this.kind, this.#page, n);
    const all = this.#page.rows.flat();
    this.#active = all[Math.min(at, all.length - 1)]!;
    this.#draw();
  }

  #choose(code: string): void {
    const l = this.#limits;
    if (!periodAllowed(this.kind, code, l.min, l.max)) return;
    if (!this.#range) {
      this.commit(code);
      return this.#close();
    }
    if (!this.#anchor) {
      this.#anchor = this.#hover = code;
      return this.#paint();
    }
    const v = periodRangeValue(this.kind, this.#anchor, code);
    this.#anchor = this.#hover = null;
    this.commit(v);
    this.#close();
  }

  #key(e: KeyboardEvent): void {
    const rows = this.#page?.rows ?? [];
    const r = rows.findIndex((row) => row.includes(this.#active));
    const c = rows[r]?.indexOf(this.#active) ?? 0;
    const rtl = getComputedStyle(this).direction === "rtl";
    const flat = rows.flat();
    const i = flat.indexOf(this.#active);
    let next: string | undefined;
    switch (e.key) {
      case "ArrowLeft":
      case "ArrowRight": {
        const back = (e.key === "ArrowLeft") !== rtl;
        next = flat[i + (back ? -1 : 1)];
        if (next === undefined) {
          this.#turn(back ? -1 : 1);
          next = back ? this.#page!.rows.flat().at(-1) : this.#page!.rows.flat()[0];
        }
        break;
      }
      case "ArrowUp":
      case "ArrowDown": {
        const up = e.key === "ArrowUp";
        next = rows[r + (up ? -1 : 1)]?.[c];
        if (next === undefined) {
          this.#turn(up ? -1 : 1);
          const page = this.#page!.rows;
          next = (up ? page.at(-1) : page[0])?.[Math.min(c, (up ? page.at(-1)! : page[0]!).length - 1)];
        }
        break;
      }
      case "Home":
      case "End":
        next = e.key === "Home" ? rows[r]?.[0] : rows[r]?.at(-1);
        break;
      case "PageUp":
      case "PageDown":
        this.#turn(e.key === "PageUp" ? -1 : 1);
        next = this.#active;
        break;
      case "Enter":
      case " ":
        e.preventDefault();
        return this.#choose(this.#active);
      case "Escape":
        if (this.#anchor) {
          e.preventDefault();
          e.stopPropagation();
          this.#anchor = this.#hover = null;
          this.#paint();
        }
        return;
      default:
        return;
    }
    e.preventDefault();
    if (next) this.#active = next;
    if (this.#anchor) this.#hover = this.#active;
    this.#paint();
    this.#focus();
  }

  #focus(): void {
    this.#grid.querySelector<HTMLElement>(`[data-ui-period="${this.#active}"]`)?.focus();
  }

  #draw(): void {
    const page = this.#page;
    if (!page) return;
    const locale = this.locale;
    const had = this.#grid.contains(document.activeElement);
    const day = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", timeZone: "UTC" });
    const short = (code: string): string => {
      if (this.kind === "month") return new Intl.DateTimeFormat(locale, { month: "short", timeZone: "UTC" }).format(new Date(`${code}-15T12:00:00Z`));
      if (this.kind === "quarter") return `Q${code.slice(-1)}`;
      if (this.kind === "year") return periodLabel("year", code, locale);
      const s = periodStart("week", code);
      const last = dayString(dayNumber(periodEnd("week", code)) - 1);
      return `${code.slice(-3)} · ${day.formatRange(new Date(`${s}T12:00:00Z`), new Date(`${last}T12:00:00Z`))}`;
    };
    const first = page.rows[0]![0]!;
    const last = page.rows.at(-1)!.at(-1)!;
    this.#title.textContent =
      this.kind === "year" ? `${periodLabel("year", first, locale)} – ${periodLabel("year", last, locale)}`
      : this.kind === "week" ? periodLabel("month", page.key, locale)
      : periodLabel("year", page.key, locale);
    const body = el("tbody");
    for (const row of page.rows) {
      const tr = el("tr");
      for (const code of row) {
        const td = el("td", { class: "ui-period__cell" }, short(code));
        td.setAttribute("role", "gridcell");
        td.dataset["uiPeriod"] = code;
        td.setAttribute("aria-label", periodLabel(this.kind, code, locale));
        tr.append(td);
      }
      body.append(tr);
    }
    this.#grid.replaceChildren(body);
    this.#paint();
    if (had) this.#focus();
  }

  #paint(): void {
    const r = this.#picked;
    const l = this.#limits;
    const now = periodOf(this.kind, today());
    let from = r.from ? periodStart(this.kind, r.from) : undefined;
    let to = r.to ? periodStart(this.kind, r.to) : undefined;
    if (this.#anchor) [from, to] = [periodStart(this.kind, this.#anchor), periodStart(this.kind, this.#hover ?? this.#anchor)].sort() as [string, string];
    for (const td of this.#grid.querySelectorAll<HTMLElement>("[data-ui-period]")) {
      const code = td.dataset["uiPeriod"]!;
      const s = periodStart(this.kind, code);
      const a = (name: string, v: string | null): void => (v === null ? td.removeAttribute(name) : td.setAttribute(name, v));
      const inside = !!from && !!to && s >= from && s <= to;
      a("aria-selected", String(!this.#anchor && inside));
      a("aria-disabled", periodAllowed(this.kind, code, l.min, l.max) ? null : "true");
      a("aria-current", code === now ? "date" : null);
      a("data-ui-range", this.#range && inside && from !== to ? (s === from ? "start" : s === to ? "end" : "inside") : null);
      a("tabindex", code === this.#active ? "0" : "-1");
    }
  }

  #place(): void {
    if (!this.#open) return;
    const sheet = innerWidth < 480 || matchMedia("(pointer: coarse)").matches || !!this.closest('[data-ui-input="touch"]');
    this.#popup.toggleAttribute("data-ui-sheet", sheet);
    const s = this.#popup.style;
    if (sheet) {
      s.insetBlockStart = s.insetInlineStart = s.inlineSize = "";
      return;
    }
    placeBelow(this.#popup, this.trigger, innerHeight);
    s.inlineSize = "";
    const box = this.#popup.getBoundingClientRect();
    if (getComputedStyle(this).direction !== "rtl" && box.right > innerWidth - 8) s.insetInlineStart = `${Math.max(8, innerWidth - box.width - 8)}px`;
  }
}

export class UiMonth extends UiPeriod {
  protected readonly kind = "month";
}
export class UiQuarter extends UiPeriod {
  protected readonly kind = "quarter";
}
export class UiYear extends UiPeriod {
  protected readonly kind = "year";
}
export class UiWeek extends UiPeriod {
  protected readonly kind = "week";
}

if (!customElements.get("ui-month")) customElements.define("ui-month", UiMonth);
if (!customElements.get("ui-quarter")) customElements.define("ui-quarter", UiQuarter);
if (!customElements.get("ui-year")) customElements.define("ui-year", UiYear);
if (!customElements.get("ui-week")) customElements.define("ui-week", UiWeek);
