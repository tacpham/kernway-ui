// <ui-text path="/name" label="Name">: one line of text. `format` in the schema picks the keyboard
// (email, uri) and the browser's autofill hint; the value is always a string, "" when cleared.
import { el, UiFieldElement } from "../../dom/field-element.ts";

const INPUT_TYPE: Record<string, string> = { email: "email", uri: "url" };

export class UiText extends UiFieldElement {
  protected input!: HTMLInputElement;

  protected get control(): HTMLElement {
    return this.input;
  }

  protected build(): void {
    this.input = el("input", { class: "ui-control", id: `${this.id_}-input`, type: "text" });
    (this.labelEl as HTMLLabelElement).htmlFor = this.input.id;
    this.input.addEventListener("input", () => this.commit(this.input.value));
    this.frame(this.input);
  }

  /** The input's type: from the schema's format (email, uri), else text. */
  protected inputType(): string {
    const format = this.field?.schema?.format;
    return (format && INPUT_TYPE[format]) ?? "text";
  }

  protected show(value: unknown): void {
    const s = this.field?.schema;
    const type = this.inputType();
    if (this.input.type !== type) this.input.type = type;
    if (s?.maxLength !== undefined) this.input.maxLength = s.maxLength;
    const text = value === undefined || value === null ? "" : String(value);
    if (this.input.value !== text) this.input.value = text;
  }

  protected lock(locked: boolean): void {
    this.input.readOnly = locked;
  }
}

if (!customElements.get("ui-text")) customElements.define("ui-text", UiText);
