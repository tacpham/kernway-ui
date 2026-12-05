/**
 * <ui-chips path="/tags">: several values as tags (components.md 1.2), for an array of strings.
 * - Enter, a comma or leaving the field adds what was typed; pasting "a, b, c" adds three.
 * - Each tag has a remove button; Backspace in the empty box removes the last tag.
 * - With `items.enum` only those values are taken (typed as the value or its label, any case), and
 *   the box suggests them; `maxItems` stops adding; the same value is never added twice.
 * Empty is "no value"; the value is otherwise the array.
 */
import { el, UiFieldElement } from "../../dom/field-element.ts";
import { t, labelText } from "../../dom/i18n.ts";
import type { UiSchema } from "../../schema/types.ts";

export class UiChips extends UiFieldElement {
  protected input!: HTMLInputElement;
  #box!: HTMLElement;
  #list!: HTMLElement;
  #options!: HTMLDataListElement;
  #locked = false;

  protected get control(): HTMLElement {
    return this.input;
  }

  get #items(): UiSchema | undefined {
    const items = this.field?.schema?.items;
    return items && !Array.isArray(items) ? (items as UiSchema) : undefined;
  }

  get #values(): string[] {
    const v = this.field?.value.peek();
    return Array.isArray(v) ? v.map(String) : [];
  }

  /** A typed word → the value it names (enum: by value or label), or null when not allowed. */
  #resolve(word: string): string | null {
    const text = word.trim();
    if (!text) return null;
    const allowed = this.#items?.enum;
    if (!allowed) return text;
    const labels = (this.#items?.["x-ui-options"] as { labels?: Record<string, string> } | undefined)?.labels ?? {};
    const hit = allowed.find((v) => String(v).toLowerCase() === text.toLowerCase() || labelText(this.locale, labels, v).toLowerCase() === text.toLowerCase());
    return hit === undefined ? null : String(hit);
  }

  #label(value: string): string {
    const labels = (this.#items?.["x-ui-options"] as { labels?: Record<string, string> } | undefined)?.labels;
    return labelText(this.locale, labels, value);
  }

  /** Adds the words of `text`; what cannot be added stays in the box. */
  #add(text: string): void {
    const max = this.field?.schema?.maxItems ?? Infinity;
    const values = this.#values;
    const rest: string[] = [];
    for (const word of text.split(/[,\n]/)) {
      const v = this.#resolve(word);
      if (v === null || values.length >= max) {
        if (word.trim()) rest.push(word.trim());
        continue;
      }
      if (!values.includes(v)) values.push(v);
    }
    this.input.value = rest.join(", ");
    this.commit(values.length ? values : undefined);
  }

  #remove(index: number): void {
    const values = this.#values;
    values.splice(index, 1);
    this.commit(values.length ? values : undefined);
    this.input.focus();
  }

  protected build(): void {
    this.input = el("input", { class: "ui-chips__input", id: `${this.id_}-input`, type: "text", autocomplete: "off" });
    (this.labelEl as HTMLLabelElement).htmlFor = this.input.id;
    this.#options = el("datalist", { id: `${this.id_}-options` });
    this.#list = el("ul", { class: "ui-chips__list" });
    this.#list.setAttribute("role", "list");
    this.#box = el("div", { class: "ui-control ui-chips__box" }, this.#list, this.input, this.#options);
    // A click on the box's empty space goes to the input, like a text field.
    this.#box.addEventListener("click", (e) => {
      if (e.target === this.#box) this.input.focus();
    });
    this.input.addEventListener("keydown", (e) => {
      if (e.isComposing) return;
      if (e.key === "Enter" || e.key === ",") {
        if (!this.input.value.trim()) return;
        e.preventDefault();
        this.#add(this.input.value);
      } else if (e.key === "Backspace" && this.input.value === "" && this.#values.length && !this.#locked) {
        e.preventDefault();
        this.#remove(this.#values.length - 1);
      }
    });
    this.input.addEventListener("input", (e) => {
      // A pasted list, or a suggestion picked from the list, is added at once.
      const picked = (e as InputEvent).inputType === "insertReplacementText" || (e as InputEvent).inputType === undefined;
      if (/[,\n]/.test(this.input.value) || (picked && this.#resolve(this.input.value) !== null)) this.#add(this.input.value);
    });
    this.input.addEventListener("blur", () => {
      if (this.input.value.trim()) this.#add(this.input.value);
    });
    this.frame(this.#box);
  }

  protected show(value: unknown): void {
    const values = Array.isArray(value) ? value.map(String) : [];
    const locale = this.locale;
    this.#list.replaceChildren(
      ...values.map((v, i) => {
        const label = this.#label(v);
        const remove = el("button", { type: "button", class: "ui-chips__remove", disabled: this.#locked }, "×");
        remove.setAttribute("aria-label", t(locale, "ui.chips.remove", { value: label }));
        remove.addEventListener("click", () => this.#remove(i));
        return el("li", { class: "ui-chips__chip" }, el("span", {}, label), remove);
      }),
    );
    const allowed = this.#items?.enum;
    if (allowed) {
      this.input.setAttribute("list", this.#options.id);
      this.#options.replaceChildren(...allowed.filter((v) => !values.includes(String(v))).map((v) => el("option", { value: this.#label(String(v)) })));
    }
    const max = this.field?.schema?.maxItems;
    this.input.placeholder = max !== undefined && values.length >= max ? "" : t(locale, "ui.chips.add");
  }

  protected lock(locked: boolean): void {
    this.#locked = locked;
    this.input.readOnly = locked;
    this.#list.querySelectorAll("button").forEach((b) => (b.disabled = locked));
  }
}

if (!customElements.get("ui-chips")) customElements.define("ui-chips", UiChips);
