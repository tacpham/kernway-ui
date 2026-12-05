// <ui-money path="/creditLimit">: an amount, grouped in the person's locale while they are not in
// the field ("20.000.000,00"), plain while they type ("20000000"). The currency (`x-ui-options.currency`)
// goes into the label, so it is read with it, and its symbol into the amount shown ("$12.50"). Numbers
// follow `data-ui-number-locale` when an ancestor has it, else the language. Text that is not an amount stays text, so the validator reports it.
import { el, UiFieldElement } from "../../dom/field-element.ts";
import type { UiField } from "../../form/form.ts";
import { formatMoney, moneyCurrency, moneyDigits, parseMoney } from "./money-format.ts";

export class UiMoney extends UiFieldElement {
  protected input!: HTMLInputElement;
  #editing = false;

  protected get control(): HTMLElement {
    return this.input;
  }

  protected build(): void {
    this.input = el("input", { class: "ui-control ui-money__input", id: `${this.id_}-input`, type: "text", inputMode: "decimal", autocomplete: "off" });
    (this.labelEl as HTMLLabelElement).htmlFor = this.input.id;
    this.input.addEventListener("input", () => this.commit(parseMoney(this.input.value, this.numberLocale)));
    this.input.addEventListener("focus", () => {
      this.#editing = true;
      const v = this.field?.value.peek();
      if (typeof v === "number") this.input.value = String(v).replace(".", this.#decimal());
    });
    this.input.addEventListener("blur", () => {
      this.#editing = false;
      this.show(this.field?.value.peek());
    });
    this.frame(this.input);
  }

  protected show(value: unknown): void {
    if (this.#editing) {
      if (parseMoney(this.input.value, this.numberLocale) === value) return;
    }
    const text = value === undefined || value === null ? "" : typeof value === "number" && !this.#editing ? formatMoney(value, this.numberLocale, moneyDigits(this.field?.schema), moneyCurrency(this.field?.schema)) : String(value);
    if (this.input.value !== text) this.input.value = text;
  }

  protected override labelSuffix(field: UiField): string {
    const currency = (field.schema?.["x-ui-options"] as { currency?: string } | undefined)?.currency;
    return currency ? ` (${currency})` : "";
  }

  protected lock(locked: boolean): void {
    this.input.readOnly = locked;
  }

  #decimal(): string {
    return new Intl.NumberFormat(this.numberLocale).formatToParts(1.5).find((p) => p.type === "decimal")?.value ?? ".";
  }
}

if (!customElements.get("ui-money")) customElements.define("ui-money", UiMoney);
