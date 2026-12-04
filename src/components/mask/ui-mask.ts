/**
 * <ui-mask path="/taxId">: text typed into a mask (components.md 9.1): `x-ui-options.mask`, as in
 * mask-model.ts ("99/99/9999", "AA-9999-*"). The literals appear as one types; pasted text keeps what
 * fits; deleting a literal deletes the character before it. Stored as the raw characters
 * (`"12032026"`), or with the literals when `x-ui-options.store` is "masked". A schema `pattern` or
 * `minLength` says when it is complete (the server checks the same).
 */
import { el, UiFieldElement } from "../../dom/field-element.ts";
import { caretAfter, formatMask, maskPlaceholder, parseMask, rawOf, slotCount, type UiMaskToken } from "./mask-model.ts";

/** The position just after the n-th slot (0: before the first slot's leading literals end). */
function slotEnd(tokens: readonly UiMaskToken[], n: number): number {
  if (n === 0) return 0;
  let seen = 0;
  for (let i = 0; i < tokens.length; i++) if ("slot" in tokens[i]! && ++seen === n) return i + 1;
  return tokens.length;
}

export class UiMask extends UiFieldElement {
  protected input!: HTMLInputElement;
  #tokens: UiMaskToken[] = [];
  #mask = "";
  #raw = "";
  #deleting = false;

  protected get control(): HTMLElement {
    return this.input;
  }

  get #opts(): { mask?: string; store?: "raw" | "masked" } {
    return (this.field?.schema?.["x-ui-options"] ?? {}) as { mask?: string; store?: "raw" | "masked" };
  }

  protected build(): void {
    this.input = el("input", { class: "ui-control ui-mask__input", id: `${this.id_}-input`, type: "text", autocomplete: "off", spellcheck: false });
    (this.labelEl as HTMLLabelElement).htmlFor = this.input.id;
    this.input.addEventListener("beforeinput", (e) => (this.#deleting = e.inputType.startsWith("deleteContentBackward")));
    this.input.addEventListener("input", () => this.#typed());
    this.frame(this.input);
  }

  #typed(): void {
    const tokens = this.#tokens;
    const value = this.input.value;
    const caret = this.input.selectionStart ?? value.length;
    let n = rawOf(tokens, value.slice(0, caret)).length;
    let raw = rawOf(tokens, value).slice(0, slotCount(tokens));
    // Backspace over a literal: the character before it goes instead.
    const deleting = this.#deleting;
    this.#deleting = false;
    if (deleting && raw === this.#raw && n > 0) {
      raw = raw.slice(0, n - 1) + raw.slice(n);
      n--;
    }
    this.#raw = raw;
    const text = formatMask(tokens, raw);
    this.input.value = text;
    // After the n-th character: typing forward, past the literals that follow; deleting, right after it.
    const pos = deleting ? slotEnd(tokens, n) : caretAfter(tokens, raw, n);
    this.input.setSelectionRange(pos, pos);
    this.commit(raw ? (this.#opts.store === "masked" ? text : raw) : "");
  }

  protected show(value: unknown): void {
    const mask = this.#opts.mask ?? "";
    if (mask !== this.#mask) {
      this.#mask = mask;
      this.#tokens = parseMask(mask);
      this.input.placeholder = maskPlaceholder(this.#tokens);
      this.input.maxLength = this.#tokens.length;
      this.input.inputMode = this.#tokens.every((t) => !("slot" in t) || t.slot === "9") ? "numeric" : "text";
    }
    const raw = rawOf(this.#tokens, value === undefined || value === null ? "" : String(value));
    this.#raw = raw;
    const text = formatMask(this.#tokens, raw);
    if (this.input.value !== text) this.input.value = text;
  }

  protected lock(locked: boolean): void {
    this.input.readOnly = locked;
  }
}

if (!customElements.get("ui-mask")) customElements.define("ui-mask", UiMask);
