// <ui-radio-group path="/kind">: one of a few options (the schema's `enum`), as native radios in a
// fieldset, so arrow keys, the group name and the legend work as everywhere else. Option labels
// come from `x-ui-options.labels` (`{ "person": "Person" }`) or the values themselves.
import { labelText } from "../../dom/i18n.ts";
import { el, uid, UiFieldElement } from "../../dom/field-element.ts";

export class UiRadioGroup extends UiFieldElement {
  protected group!: HTMLFieldSetElement;
  #name = uid("ui-radio");
  #options: unknown[] = [];

  protected get control(): HTMLElement {
    return this.group;
  }

  protected build(): void {
    this.group = el("fieldset", { class: "ui-choices" });
    this.group.setAttribute("role", "radiogroup");
    this.group.setAttribute("aria-labelledby", this.labelEl.id);
    this.labelEl = this.#legend(this.labelEl);
    this.group.append(this.labelEl);
    this.group.addEventListener("change", (e) => {
      const i = Number((e.target as HTMLInputElement).value);
      this.commit(this.#options[i]);
    });
    this.append(this.group, this.hintEl, this.errorEl);
  }

  #legend(label: HTMLElement): HTMLElement {
    const legend = el("legend", { class: "ui-field__label", id: label.id });
    return legend;
  }

  protected show(value: unknown): void {
    const s = this.field?.schema;
    const options = s?.enum ?? [];
    if (options !== this.#options) {
      this.#options = options;
      const labels = (s?.["x-ui-options"] as { labels?: Record<string, string> } | undefined)?.labels ?? {};
      this.group.querySelectorAll(".ui-choice").forEach((o) => o.remove());
      options.forEach((opt, i) => {
        const input = el("input", { type: "radio", name: this.#name, value: String(i), id: `${this.#name}-${i}`, class: "ui-choice__input" });
        const text = labelText(this.locale, labels, opt, opt === null ? "—" : String(opt));
        this.group.append(el("label", { class: "ui-choice", htmlFor: input.id }, input, el("span", {}, text)));
      });
    }
    this.group.querySelectorAll<HTMLInputElement>("input").forEach((r, i) => {
      r.checked = JSON.stringify(options[i]) === JSON.stringify(value);
    });
  }

  protected lock(locked: boolean): void {
    this.group.disabled = locked;
  }
}

if (!customElements.get("ui-radio-group")) customElements.define("ui-radio-group", UiRadioGroup);
