/**
 * <ui-date>, <ui-time>, <ui-datetime>: the browser's own date and time controls (a calendar or
 * wheels on touch, typed parts with arrow keys, the person's locale), around the stored values of
 * components.md 4.1:
 * - ui-date "2026-12-02", ui-time "14:30": as typed, no time zone.
 * - ui-datetime: ISO UTC ("2026-12-02T07:30:00.000Z"), shown in the browser's zone or the field's
 *   `x-ui-timezone` (then named after the label, so nobody misreads the hour).
 * Empty is "no value". Limits: `x-ui-options.min` / `max` in the stored form.
 * ui-date and ui-datetime can draw their own calendar instead (`x-ui-options.picker: "drawn"`, or
 * `data-ui-picker="drawn"` on an ancestor, date-picker.ts): the day is typed in the person's order
 * or chosen in a popover; ui-datetime adds a typed time ("14:30").
 */
import type { UiCleanup } from "../../core/signal.ts";
import { el, UiFieldElement } from "../../dom/field-element.ts";
import { localize, t } from "../../dom/i18n.ts";
import type { UiField, UiForm } from "../../form/form.ts";
import { isDay } from "../calendar/calendar-model.ts";
import { dayHint, dayText, localToUtc, parseDay, parseTime, utcToLocal } from "./date-format.ts";
import { UiDatePicker, wantsDrawn } from "./date-picker.ts";

type Kind = "date" | "time" | "datetime-local";

abstract class UiDateBase extends UiFieldElement {
  protected input!: HTMLInputElement;
  protected abstract readonly kind: Kind;
  /** The drawn picker, when the field asks for it; then `input` is a text box for the day. */
  #picker: UiDatePicker | null = null;
  #time: HTMLInputElement | null = null;
  #locked = false;

  protected get control(): HTMLElement {
    return this.input;
  }

  protected build(): void {
    this.input = el("input", { class: "ui-control ui-date__input", id: `${this.id_}-input`, type: this.kind });
    (this.labelEl as HTMLLabelElement).htmlFor = this.input.id;
    this.input.addEventListener("input", () => {
      if (!this.#picker) this.commit(this.input.value ? this.toValue(this.input.value) : undefined);
      else this.#typed(false);
    });
    this.input.addEventListener("change", () => this.#picker && this.#typed(true));
    this.frame(this.input);
  }

  protected override bound(form: UiForm, field: UiField): UiCleanup[] {
    if (this.kind !== "time" && !this.#picker && wantsDrawn(this, field.schema?.["x-ui-options"])) this.#drawn();
    return super.bound(form, field);
  }

  /** Turns the native control into a text box, (a time box,) and the button of the drawn months. */
  #drawn(): void {
    const locale = this.locale;
    const box = el("div", { class: "ui-date__box" });
    this.input.replaceWith(box);
    this.input.type = "text";
    this.input.inputMode = "numeric";
    this.input.autocomplete = "off";
    this.input.placeholder = dayHint(locale, { day: t(locale, "ui.date.dd"), month: t(locale, "ui.date.mm"), year: t(locale, "ui.date.yyyy") });
    this.input.addEventListener("keydown", (e) => this.#picker?.key(e));
    box.append(this.input);
    if (this.kind === "datetime-local") {
      this.#time = localize(el("input", { type: "text", class: "ui-control ui-date__input ui-date__time", inputMode: "numeric", autocomplete: "off", placeholder: "hh:mm" }), "ui.date.time", "aria-label", this);
      this.#time.addEventListener("input", () => this.#typed(false));
      this.#time.addEventListener("change", () => this.#typed(true));
      box.append(this.#time);
    }
    this.#picker = new UiDatePicker({
      element: this,
      locale: () => this.locale,
      range: () => false,
      picked: () => {
        const d = this.#day(this.field?.value.peek());
        return d ? { from: d, to: d } : {};
      },
      rules: () => {
        const o = (this.field?.schema?.["x-ui-options"] ?? {}) as { min?: string; max?: string };
        const out: { min?: string; max?: string } = {};
        const min = o.min ? this.#day(o.min) : undefined;
        const max = o.max ? this.#day(o.max) : undefined;
        if (min) out.min = min;
        if (max) out.max = max;
        return out;
      },
      locked: () => this.#locked,
      choose: (r) => {
        if (!r.from) return;
        this.input.value = dayText(r.from, this.dateLocale);
        this.#commitDrawn(r.from);
      },
      back: () => this.input,
      labelledBy: this.labelEl.id,
      // x-ui-options.footer: ["clear", "today"], or footer="clear today" on the element.
      footer: () => {
        const own = (this.field?.schema?.["x-ui-options"] as { footer?: unknown } | undefined)?.footer;
        return Array.isArray(own) ? own.map(String) : (this.getAttribute("footer") ?? "").split(/[\s,]+/).filter(Boolean);
      },
      required: () => this.field?.required.peek() ?? false,
      clear: () => {
        this.input.value = "";
        if (this.#time) this.#time.value = "";
        this.commit(undefined);
      },
    });
    box.append(this.#picker.button);
    this.append(this.#picker.popup);
    this.show(this.field?.value.peek());
  }

  /** The day of a stored value as shown (ui-datetime: in its zone). */
  #day(value: unknown): string | undefined {
    if (typeof value !== "string") return undefined;
    const d = this.toText(value).slice(0, 10);
    return isDay(d) ? d : undefined;
  }

  /** The day (and time) typed: committed once it reads; at the end (`done`) also when it does not. */
  #typed(done: boolean): void {
    const day = parseDay(this.input.value, this.dateLocale);
    const empty = this.input.value.trim() === "" && (!this.#time || this.#time.value.trim() === "");
    if (empty) return this.commit(undefined);
    if (day) return this.#commitDrawn(day);
    // Text that is not a day: kept as typed, so the field says what is wrong.
    if (done) this.commit(this.input.value.trim());
  }

  #commitDrawn(day: string): void {
    if (this.kind !== "datetime-local") return this.commit(day);
    const time = parseTime(this.#time?.value ?? "") ?? "00:00";
    if (this.#time && !this.#time.matches(":focus")) this.#time.value = time;
    this.commit(this.toValue(`${day}T${time}`));
  }

  /** Control text → stored value. */
  protected toValue(text: string): unknown {
    return text;
  }

  /** Stored value → control text ("" when it cannot be shown). */
  protected toText(value: string): string {
    return value;
  }

  protected show(value: unknown): void {
    if (this.#picker) {
      const text = typeof value === "string" ? this.toText(value) : "";
      const day = text.slice(0, 10);
      // While the person types, the box keeps their text when it already says this day.
      const typing = this.input.matches(":focus") && parseDay(this.input.value, this.dateLocale) === day;
      if (!typing) this.input.value = isDay(day) ? dayText(day, this.dateLocale) : typeof value === "string" ? value : "";
      if (this.#time && !this.#time.matches(":focus")) this.#time.value = text.length > 10 ? text.slice(11, 16) : "";
      this.#picker.paint();
      return;
    }
    const o = (this.field?.schema?.["x-ui-options"] ?? {}) as { min?: string; max?: string };
    if (o.min) this.input.min = this.toText(o.min);
    if (o.max) this.input.max = this.toText(o.max);
    const text = typeof value === "string" ? this.toText(value) : "";
    if (this.input.value !== text) this.input.value = text;
  }

  protected lock(locked: boolean): void {
    this.#locked = locked;
    this.input.readOnly = locked;
    if (this.#time) this.#time.readOnly = locked;
    if (this.#picker) this.#picker.button.disabled = locked;
  }
}

export class UiDate extends UiDateBase {
  protected readonly kind = "date";
}

export class UiTime extends UiDateBase {
  protected readonly kind = "time";
}

export class UiDateTime extends UiDateBase {
  protected readonly kind = "datetime-local";

  get #zone(): string | undefined {
    return this.field?.schema?.["x-ui-timezone"] as string | undefined;
  }

  protected override toValue(text: string): unknown {
    return localToUtc(text, this.#zone) ?? text;
  }

  protected override toText(value: string): string {
    return utcToLocal(value, this.#zone);
  }

  protected override labelSuffix(field: UiField): string {
    const zone = field.schema?.["x-ui-timezone"];
    return typeof zone === "string" ? ` (${zone.replace(/_/g, " ")})` : "";
  }
}

if (!customElements.get("ui-date")) customElements.define("ui-date", UiDate);
if (!customElements.get("ui-time")) customElements.define("ui-time", UiTime);
if (!customElements.get("ui-datetime")) customElements.define("ui-datetime", UiDateTime);
