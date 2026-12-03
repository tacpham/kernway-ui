// <ui-checkbox path="/active">: true / false. The whole label row is the touch target.
import { el, UiFieldElement } from "../../dom/field-element.ts";

export class UiCheckbox extends UiFieldElement {
  protected box!: HTMLInputElement;

  protected get control(): HTMLElement {
    return this.box;
  }

  protected build(): void {
    this.box = el("input", { class: "ui-checkbox__input", id: `${this.id_}-input`, type: "checkbox" });
    (this.labelEl as HTMLLabelElement).htmlFor = this.box.id;
    this.box.addEventListener("change", () => this.commit(this.box.checked));
    const row = el("div", { class: "ui-checkbox__row" }, this.box, this.labelEl);
    this.append(row, this.hintEl, this.errorEl);
  }

  protected show(value: unknown): void {
    this.box.checked = value === true;
  }

  protected lock(locked: boolean): void {
    this.box.disabled = locked;
  }
}

if (!customElements.get("ui-checkbox")) customElements.define("ui-checkbox", UiCheckbox);
