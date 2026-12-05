/**
 * <ui-date-range path="/period">, <ui-datetime-range>: a from/to range (components.md 4.2).
 * - Two native date controls (the platform's calendar, keyboard and locale) and the schema's
 *   presets (`x-ui-range.presets`: "today", "last7", "thisMonth"…), computed in the display zone.
 * - The controls cannot reach a wrong range: `to` stops at `from` and at `maxSpanDays`, `from` the
 *   other way round, both within `min` / `max`.
 * - The value is stored half-open (range-model.ts): `ui-date-range` dates with `to` the day after
 *   the last one picked; `ui-datetime-range` UTC instants of 00:00 in the display zone
 *   (`x-ui-timezone`, else the browser's). The validator checks it the same way on the server.
 * - The drawn picker (`x-ui-options.picker: "drawn"` or `data-ui-picker="drawn"` on an
 *   ancestor, date/date-picker.ts): both days typed in the person's order, or chosen as a range in
 *   the months of a popover.
 */
import type { UiCleanup } from "../../core/signal.ts";
import { el, UiFieldElement } from "../../dom/field-element.ts";
import { t } from "../../dom/i18n.ts";
import type { UiField, UiForm } from "../../form/form.ts";
import { dayHint, dayText, parseDay } from "../date/date-format.ts";
import { UiDatePicker, wantsDrawn } from "../date/date-picker.ts";
import { fromValue, pickLimits, presetRange, toValue, UI_RANGE_PRESETS, type UiDayRange, type UiRangePreset, type UiRangeRules } from "./range-model.ts";

export class UiDateRange extends UiFieldElement {
  protected group!: HTMLElement;
  #from!: HTMLInputElement;
  #to!: HTMLInputElement;
  #presets!: HTMLElement;
  protected readonly instants: boolean = false;
  #picker: UiDatePicker | null = null;
  #locked = false;

  protected get control(): HTMLElement {
    return this.group;
  }

  get #zone(): string | undefined {
    const z = this.field?.schema?.["x-ui-timezone"];
    return typeof z === "string" ? z : undefined;
  }

  get #rules(): UiRangeRules & { presets?: string[] } {
    const r = (this.field?.schema?.["x-ui-range"] ?? {}) as Record<string, unknown>;
    const day = (x: unknown): string | undefined => (typeof x === "string" ? x.slice(0, 10) : undefined);
    const out: UiRangeRules & { presets?: string[] } = {};
    const min = day(r["min"]);
    const max = day(r["max"]);
    if (min) out.min = min;
    if (max) out.max = max;
    if (typeof r["maxSpanDays"] === "number") out.maxSpanDays = r["maxSpanDays"];
    if (r["openEnded"] === true) out.openEnded = true;
    if (Array.isArray(r["presets"])) out.presets = r["presets"].filter((p): p is string => typeof p === "string");
    return out;
  }

  #picked(): UiDayRange {
    const r: UiDayRange = {};
    const read = (input: HTMLInputElement): string | undefined => (this.#picker ? parseDay(input.value, this.dateLocale) : input.value || undefined);
    const from = read(this.#from);
    const to = read(this.#to);
    if (from) r.from = from;
    if (to) r.to = to;
    return r;
  }

  /** What an end's box shows for day `d`. */
  #text(d: string | undefined): string {
    return !d ? "" : this.#picker ? dayText(d, this.dateLocale) : d;
  }

  #limit(): void {
    if (this.#picker) return;
    const r = this.#picked();
    for (const [input, end] of [[this.#from, "from"], [this.#to, "to"]] as const) {
      const l = pickLimits(r, end, this.#rules);
      input.min = l.min ?? "";
      input.max = l.max ?? "";
    }
  }

  #set(r: UiDayRange): void {
    this.#from.value = this.#text(r.from);
    this.#to.value = this.#text(r.to);
    this.#limit();
    this.commit(toValue(r, this.instants, this.#zone));
  }

  #weekStart(): number {
    try {
      const info = (new Intl.Locale(this.locale) as Intl.Locale & { getWeekInfo?: () => { firstDay: number } }).getWeekInfo?.();
      return info?.firstDay ?? 1;
    } catch {
      return 1;
    }
  }

  protected build(): void {
    const locale = this.locale;
    const end = (key: "from" | "to"): HTMLInputElement => {
      const input = el("input", { type: "date", class: "ui-control ui-date-range__input", id: `${this.id_}-${key}` });
      input.setAttribute("aria-label", t(locale, `ui.range.${key}`));
      input.addEventListener("input", () => {
        if (!this.#picker) return this.#set(this.#picked());
        // Typed: committed as the days read; a box that does not read is marked, and left alone.
        const r = this.#picked();
        this.commit(toValue(r, this.instants, this.#zone));
      });
      input.addEventListener("change", () => {
        if (this.#picker) input.setAttribute("aria-invalid", String(input.value.trim() !== "" && !parseDay(input.value, this.dateLocale)));
      });
      return input;
    };
    this.#from = end("from");
    this.#to = end("to");
    const dash = el("span", { class: "ui-date-range__dash" }, "–");
    dash.setAttribute("aria-hidden", "true");
    this.#presets = el("div", { class: "ui-date-range__presets", hidden: true });
    this.#presets.setAttribute("role", "group");
    this.#presets.setAttribute("aria-label", t(locale, "ui.range.presets"));
    this.group = el("div", { class: "ui-date-range__ends" }, this.#from, dash, this.#to);
    this.group.setAttribute("role", "group");
    this.group.setAttribute("aria-labelledby", this.labelEl.id);
    // The label names the group; a click on it goes to the first date.
    (this.labelEl as HTMLLabelElement).htmlFor = this.#from.id;
    this.append(this.labelEl, this.group, this.#presets, this.hintEl, this.errorEl);
  }

  protected override bound(form: UiForm, field: UiField): UiCleanup[] {
    if (!this.#picker && wantsDrawn(this, field.schema?.["x-ui-options"])) this.#drawn();
    return this.#presetButtons();
  }

  /** Both ends become text boxes, with one button that opens the months to choose the range. */
  #drawn(): void {
    const locale = this.locale;
    const hint = dayHint(locale, { day: t(locale, "ui.date.dd"), month: t(locale, "ui.date.mm"), year: t(locale, "ui.date.yyyy") });
    for (const input of [this.#from, this.#to]) {
      input.type = "text";
      input.inputMode = "numeric";
      input.autocomplete = "off";
      input.placeholder = hint;
      input.addEventListener("keydown", (e) => this.#picker?.key(e));
    }
    const picker = new UiDatePicker({
      element: this,
      locale: () => this.locale,
      range: () => true,
      picked: () => fromValue(this.field?.value.peek(), this.instants, this.#zone),
      rules: () => {
        const r = this.#rules;
        const out: { min?: string; max?: string; span?: number } = {};
        if (r.min) out.min = r.min;
        if (r.max) out.max = r.max;
        if (r.maxSpanDays) out.span = r.maxSpanDays;
        return out;
      },
      locked: () => this.#locked,
      choose: (r) => this.#set(r),
      back: () => this.#from,
      labelledBy: this.labelEl.id,
    });
    this.#picker = picker;
    this.group.append(picker.button);
    this.append(picker.popup);
    this.show(this.field?.value.peek());
  }

  #presetButtons(): never[] {
    const presets = (this.#rules.presets ?? []).filter((p): p is UiRangePreset => (UI_RANGE_PRESETS as readonly string[]).includes(p));
    this.#presets.hidden = presets.length === 0;
    this.#presets.replaceChildren(
      ...presets.map((p) => {
        const b = el("button", { type: "button", class: "ui-button ui-date-range__preset", "data-ui-size": "small" }, t(this.locale, `ui.range.${p}`));
        b.dataset["preset"] = p;
        b.addEventListener("click", () => this.#set(presetRange(p, this.#zone, Date.now(), this.#weekStart())));
        return b;
      }),
    );
    return [];
  }

  protected show(value: unknown): void {
    const r = fromValue(value, this.instants, this.#zone);
    // While a day is typed, its box keeps the person's text when it already says that day.
    for (const [input, d] of [[this.#from, r.from], [this.#to, r.to]] as const) {
      const typing = !!this.#picker && input.matches(":focus") && parseDay(input.value, this.dateLocale) === d;
      if (!typing && input.value !== this.#text(d)) input.value = this.#text(d);
    }
    this.#limit();
    this.#picker?.paint();
    // The preset that gives exactly this range is shown pressed.
    const picked = JSON.stringify(r);
    for (const b of this.#presets.querySelectorAll<HTMLButtonElement>("button")) {
      const p = presetRange(b.dataset["preset"] as UiRangePreset, this.#zone, Date.now(), this.#weekStart());
      b.setAttribute("aria-pressed", String(JSON.stringify(p) === picked));
    }
  }

  protected override labelSuffix(field: UiField): string {
    const zone = field.schema?.["x-ui-timezone"];
    return this.instants && typeof zone === "string" ? ` (${zone.replace(/_/g, " ")})` : "";
  }

  protected lock(locked: boolean): void {
    this.#locked = locked;
    if (this.#picker) this.#picker.button.disabled = locked;
    this.#from.readOnly = locked;
    this.#to.readOnly = locked;
    this.#presets.querySelectorAll("button").forEach((b) => (b.disabled = locked));
  }
}

export class UiDateTimeRange extends UiDateRange {
  protected override readonly instants = true;
}

if (!customElements.get("ui-date-range")) customElements.define("ui-date-range", UiDateRange);
if (!customElements.get("ui-datetime-range")) customElements.define("ui-datetime-range", UiDateTimeRange);
