// <ui-number path="/age">: a number typed as text (inputmode decimal: no spinner, any locale's
// keyboard). Empty is "no value"; text that is not a number is kept as typed, so the validator
// reports it (`type`) instead of the widget silently dropping it.
import { el, UiFieldElement } from "../../dom/field-element.ts";
import { parseNumber } from "./parse-number.ts";

export { parseNumber };

export class UiNumber extends UiFieldElement {
  protected input!: HTMLInputElement;

  protected get control(): HTMLElement {
    return this.input;
  }

  protected build(): void {
    this.input = el("input", { class: "ui-control ui-number__input", id: `${this.id_}-input`, type: "text", inputMode: "decimal", autocomplete: "off" });
    (this.labelEl as HTMLLabelElement).htmlFor = this.input.id;
    this.input.addEventListener("input", () => this.commit(parseNumber(this.input.value)));
    this.frame(this.input);
  }

  protected show(value: unknown): void {
    if (this.field?.schema?.type === "integer") this.input.inputMode = "numeric";
    if (parseNumber(this.input.value) === value) return;
    const text = value === undefined || value === null ? "" : String(value);
    if (this.input.value !== text) this.input.value = text;
  }

  protected lock(locked: boolean): void {
    this.input.readOnly = locked;
  }
}

if (!customElements.get("ui-number")) customElements.define("ui-number", UiNumber);
