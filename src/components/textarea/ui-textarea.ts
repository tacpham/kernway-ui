// <ui-textarea path="/note">: several lines; grows with its content (CSS field-sizing where supported).
import { el, UiFieldElement } from "../../dom/field-element.ts";

export class UiTextarea extends UiFieldElement {
  protected area!: HTMLTextAreaElement;

  protected get control(): HTMLElement {
    return this.area;
  }

  protected build(): void {
    this.area = el("textarea", { class: "ui-control ui-textarea__input", id: `${this.id_}-input`, rows: 3 });
    (this.labelEl as HTMLLabelElement).htmlFor = this.area.id;
    this.area.addEventListener("input", () => this.commit(this.area.value));
    this.frame(this.area);
  }

  protected show(value: unknown): void {
    const max = this.field?.schema?.maxLength;
    if (max !== undefined) this.area.maxLength = max;
    const text = value === undefined || value === null ? "" : String(value);
    if (this.area.value !== text) this.area.value = text;
  }

  protected lock(locked: boolean): void {
    this.area.readOnly = locked;
  }
}

if (!customElements.get("ui-textarea")) customElements.define("ui-textarea", UiTextarea);
