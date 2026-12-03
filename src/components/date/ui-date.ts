/**
 * <ui-date>, <ui-time>, <ui-datetime>: the browser's own date and time controls (a calendar or
 * wheels on touch, typed parts with arrow keys, the person's locale), around the stored values of
 * components.md 4.1:
 * - ui-date "2026-12-02", ui-time "14:30": as typed, no time zone.
 * - ui-datetime: ISO UTC ("2026-12-02T07:30:00.000Z"), shown in the browser's zone or the field's
 *   `x-ui-timezone` (then named after the label, so nobody misreads the hour).
 * Empty is "no value". Limits: `x-ui-options.min` / `max` in the stored form.
 */
import { el, UiFieldElement } from "../../dom/field-element.ts";
import type { UiField } from "../../form/form.ts";
import { localToUtc, utcToLocal } from "./date-format.ts";

type Kind = "date" | "time" | "datetime-local";

abstract class UiDateBase extends UiFieldElement {
  protected input!: HTMLInputElement;
  protected abstract readonly kind: Kind;

  protected get control(): HTMLElement {
    return this.input;
  }

  protected build(): void {
    this.input = el("input", { class: "ui-control ui-date__input", id: `${this.id_}-input`, type: this.kind });
    (this.labelEl as HTMLLabelElement).htmlFor = this.input.id;
    this.input.addEventListener("input", () => this.commit(this.input.value ? this.toValue(this.input.value) : undefined));
    this.frame(this.input);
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
    const o = (this.field?.schema?.["x-ui-options"] ?? {}) as { min?: string; max?: string };
    if (o.min) this.input.min = this.toText(o.min);
    if (o.max) this.input.max = this.toText(o.max);
    const text = typeof value === "string" ? this.toText(value) : "";
    if (this.input.value !== text) this.input.value = text;
  }

  protected lock(locked: boolean): void {
    this.input.readOnly = locked;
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
