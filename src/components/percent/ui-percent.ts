// <ui-percent path="/discount">: a percentage, the value being the percent number (12.5 = 12.5 %).
// Shown with the locale's pattern while the person is not in the field ("12,5 %"), plain while they
// type ("12,5"). Text that is not a number stays text, so the validator reports it.
import { el, UiFieldElement } from "../../dom/field-element.ts";
import { parseMoney } from "../money/money-format.ts";
import { formatPercent, percentDigits } from "./percent-format.ts";

export class UiPercent extends UiFieldElement {
  protected input!: HTMLInputElement;
  #editing = false;

  protected get control(): HTMLElement {
    return this.input;
  }

  protected build(): void {
    this.input = el("input", { class: "ui-control ui-percent__input", id: `${this.id_}-input`, type: "text", inputMode: "decimal", autocomplete: "off" });
    (this.labelEl as HTMLLabelElement).htmlFor = this.input.id;
    this.input.addEventListener("input", () => this.commit(parseMoney(this.input.value.replace(/\s*%\s*$/, ""), this.numberLocale)));
    this.input.addEventListener("focus", () => {
      this.#editing = true;
      const v = this.field?.value.peek();
      if (typeof v === "number") this.input.value = new Intl.NumberFormat(this.numberLocale, { useGrouping: false, maximumFractionDigits: 20 }).format(v);
    });
    this.input.addEventListener("blur", () => {
      this.#editing = false;
      this.show(this.field?.value.peek());
    });
    this.frame(this.input);
  }

  protected show(value: unknown): void {
    if (this.#editing && parseMoney(this.input.value, this.numberLocale) === value) return;
    const text = value === undefined || value === null ? "" : typeof value === "number" && !this.#editing ? formatPercent(value, this.numberLocale, percentDigits(this.field?.schema)) : String(value);
    if (this.input.value !== text) this.input.value = text;
  }

  protected lock(locked: boolean): void {
    this.input.readOnly = locked;
  }
}

if (!customElements.get("ui-percent")) customElements.define("ui-percent", UiPercent);
