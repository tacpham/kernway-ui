/**
 * <ui-checkbox-group path="/channels">: several of a few options (components.md 1.1), for an array
 * whose `items.enum` lists them (the default up to 5 options; more go to ui-chips). Native checkboxes
 * in a fieldset whose legend is the label; labels from `items["x-ui-options"].labels`.
 * - The value keeps the order of the enum, whatever order they were ticked in; none is "no value".
 * - `x-ui-options.selectAll: true` adds an "All" box first: ticked when all are, mixed
 *   (indeterminate, aria-checked="mixed") when some are; clicking it ticks or clears them all.
 */
import { el, uid, UiFieldElement } from "../../dom/field-element.ts";
import { t, labelText } from "../../dom/i18n.ts";
import { jsonEqual } from "../../schema/condition.ts";
import type { UiSchema } from "../../schema/types.ts";

export class UiCheckboxGroup extends UiFieldElement {
  protected group!: HTMLFieldSetElement;
  #name = uid("ui-checks");
  #options: unknown[] = [];
  #all: HTMLInputElement | null = null;

  protected get control(): HTMLElement {
    return this.group;
  }

  protected build(): void {
    this.group = el("fieldset", { class: "ui-choices" });
    this.labelEl = el("legend", { class: "ui-field__label", id: this.labelEl.id });
    this.group.append(this.labelEl);
    this.group.addEventListener("change", (e) => {
      const box = e.target as HTMLInputElement;
      const boxes = this.#boxes();
      if (box === this.#all) boxes.forEach((b) => (b.checked = box.checked));
      const picked = this.#options.filter((_, i) => boxes[i]?.checked);
      this.commit(picked.length ? picked : undefined);
    });
    this.append(this.group, this.hintEl, this.errorEl);
  }

  #boxes(): HTMLInputElement[] {
    return [...this.group.querySelectorAll<HTMLInputElement>("input[data-index]")];
  }

  #row(id: string, text: string, index?: number): { row: HTMLLabelElement; input: HTMLInputElement } {
    const input = el("input", { type: "checkbox", name: this.#name, id, class: "ui-choice__input" });
    if (index !== undefined) input.dataset["index"] = String(index);
    return { row: el("label", { class: "ui-choice", htmlFor: id }, input, el("span", {}, text)), input };
  }

  protected show(value: unknown): void {
    const s = this.field?.schema;
    const items = (s?.items ?? {}) as UiSchema;
    const options = items.enum ?? [];
    if (options !== this.#options) {
      this.#options = options;
      const labels = (items["x-ui-options"] as { labels?: Record<string, string> } | undefined)?.labels ?? {};
      this.group.querySelectorAll(".ui-choice").forEach((o) => o.remove());
      this.#all = null;
      if ((s?.["x-ui-options"] as { selectAll?: boolean } | undefined)?.selectAll) {
        const { row, input } = this.#row(`${this.#name}-all`, t(this.locale, "ui.choices.all"));
        this.#all = input;
        this.group.append(row);
      }
      options.forEach((opt, i) => {
        this.group.append(this.#row(`${this.#name}-${i}`, labelText(this.locale, labels, opt, opt === null ? "—" : String(opt)), i).row);
      });
    }
    const picked = Array.isArray(value) ? value : [];
    const boxes = this.#boxes();
    boxes.forEach((b, i) => (b.checked = picked.some((v) => jsonEqual(v, options[i]))));
    if (this.#all) {
      const on = boxes.filter((b) => b.checked).length;
      this.#all.checked = on > 0 && on === boxes.length;
      this.#all.indeterminate = on > 0 && on < boxes.length;
    }
  }

  protected lock(locked: boolean): void {
    this.group.disabled = locked;
  }
}

if (!customElements.get("ui-checkbox-group")) customElements.define("ui-checkbox-group", UiCheckboxGroup);
