/**
 * <ui-otp path="/code">: a one-time code or PIN (components.md 9.3) shown as a row of boxes. It is
 * one real input under the boxes, so the phone's code suggestion (`autocomplete="one-time-code"`),
 * pasting the whole code, and screen readers all work as with any text field. Length:
 * `x-ui-options.length`, else the schema's `maxLength` (default 6). Digits only unless
 * `x-ui-options.chars` is "alphanumeric" (letters made upper case); `secret` hides them as dots.
 * When the code is complete the element fires `ui-complete` with it (a page may submit at once).
 */
import { el, UiFieldElement } from "../../dom/field-element.ts";

export class UiOtp extends UiFieldElement {
  protected input!: HTMLInputElement;
  #boxes!: HTMLElement;
  #length = 6;

  protected get control(): HTMLElement {
    return this.input;
  }

  get #opts(): { length?: number; chars?: "digits" | "alphanumeric"; secret?: boolean } {
    return (this.field?.schema?.["x-ui-options"] ?? {}) as { length?: number; chars?: "digits" | "alphanumeric"; secret?: boolean };
  }

  readonly #onSelection = (): void => {
    if (document.activeElement === this.input) this.#paint();
  };

  override connectedCallback(): void {
    super.connectedCallback();
    document.addEventListener("selectionchange", this.#onSelection);
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    document.removeEventListener("selectionchange", this.#onSelection);
  }

  protected build(): void {
    this.input = el("input", { class: "ui-otp__input", id: `${this.id_}-input`, type: "text", autocomplete: "one-time-code", spellcheck: false });
    (this.labelEl as HTMLLabelElement).htmlFor = this.input.id;
    this.#boxes = el("div", { class: "ui-otp__boxes" });
    this.#boxes.setAttribute("aria-hidden", "true");
    const sync = (): void => this.#paint();
    this.input.addEventListener("input", () => {
      const alnum = this.#opts.chars === "alphanumeric";
      const clean = (alnum ? this.input.value.toUpperCase().replace(/[^\p{L}\p{Nd}]+/gu, "") : this.input.value.replace(/\D+/g, "")).slice(0, this.#length);
      if (this.input.value !== clean) this.input.value = clean;
      this.commit(clean || undefined);
      this.#paint();
      if (clean.length === this.#length) this.dispatchEvent(new CustomEvent("ui-complete", { detail: { code: clean }, bubbles: true }));
    });
    for (const type of ["focus", "blur", "select", "keyup", "pointerup"]) this.input.addEventListener(type, sync);
    this.frame(el("div", { class: "ui-otp__field" }, this.#boxes, this.input));
  }

  /** The boxes: one character each, the one the caret is at marked. */
  #paint(): void {
    const text = this.input.value;
    const focused = document.activeElement === this.input;
    const at = Math.min(this.input.selectionStart ?? text.length, this.#length - 1);
    const secret = this.#opts.secret === true;
    if (this.#boxes.childElementCount !== this.#length) this.#boxes.replaceChildren(...Array.from({ length: this.#length }, () => el("span", { class: "ui-otp__box" })));
    [...this.#boxes.children].forEach((box, i) => {
      box.textContent = text[i] ? (secret ? "•" : text[i]!) : "";
      box.toggleAttribute("data-ui-caret", focused && i === at);
    });
  }

  protected show(value: unknown): void {
    const s = this.field?.schema;
    this.#length = this.#opts.length ?? s?.maxLength ?? 6;
    this.input.maxLength = this.#length;
    this.input.inputMode = this.#opts.chars === "alphanumeric" ? "text" : "numeric";
    this.input.type = this.#opts.secret ? "password" : "text";
    this.style.setProperty("--ui-otp-length", String(this.#length));
    const text = typeof value === "string" ? value : "";
    if (this.input.value !== text) this.input.value = text;
    this.#paint();
  }

  protected lock(locked: boolean): void {
    this.input.readOnly = locked;
  }
}

if (!customElements.get("ui-otp")) customElements.define("ui-otp", UiOtp);
