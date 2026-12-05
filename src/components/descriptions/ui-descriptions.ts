/**
 * <ui-descriptions>: label/value pairs for a detail page (components.md 1.5), from the same schema
 * the form and the table use:
 *
 *   const d = document.createElement("ui-descriptions");
 *   d.schema = orderSchema;   // titles, enum labels, formats, widgets
 *   d.value = order;          // the record
 *
 * - Values are formatted like table cells (enum labels, yes/no, money, dates in the page's locale);
 *   `"widget": "badge"` shows a toned badge; an empty value shows "—" so the row is not mistaken
 *   for a missing one.
 * - `fields` (["code", "customer", …]) picks and orders the rows; by default every property that is
 *   not an object or an array.
 * - As many columns as fit (`@container`): one on a phone, two or three on a wide page.
 */
import { el } from "../../dom/field-element.ts";
import { localeOf, numberLocaleOf, t } from "../../dom/i18n.ts";
import type { UiSchema } from "../../schema/types.ts";
import { badge, toneFor } from "../badge/ui-badge.ts";
import { cellText, columnsFrom } from "../table/table-model.ts";

export class UiDescriptions extends HTMLElement {
  #schema: UiSchema | null = null;
  #value: Record<string, unknown> = {};
  #fields: string[] | null = null;
  #list: HTMLDListElement | null = null;

  get schema(): UiSchema | null {
    return this.#schema;
  }
  set schema(s: UiSchema | null) {
    this.#schema = s;
    this.#draw();
  }

  get value(): Record<string, unknown> {
    return this.#value;
  }
  set value(v: Record<string, unknown>) {
    this.#value = v ?? {};
    this.#draw();
  }

  get fields(): string[] | null {
    return this.#fields;
  }
  set fields(f: string[] | null) {
    this.#fields = f;
    this.#draw();
  }

  connectedCallback(): void {
    if (!this.#list) {
      this.classList.add("ui-descriptions");
      this.#list = el("dl", { class: "ui-descriptions__list" });
      this.append(this.#list);
    }
    this.#draw();
  }

  #draw(): void {
    if (!this.#list || !this.#schema) return;
    const locale = localeOf(this);
    let columns = columnsFrom({ ...this.#schema, "x-ui-table": {} } as UiSchema);
    if (this.#fields) columns = this.#fields.map((f) => columns.find((c) => c.field === f)).filter((c) => c !== undefined);
    this.#list.replaceChildren(
      ...columns.map((c) => {
        const raw = this.#value[c.field];
        const text = cellText(raw, c, locale, [t(locale, "ui.value.yes"), t(locale, "ui.value.no")], numberLocaleOf(this));
        const dd = el("dd", { class: "ui-descriptions__value" });
        if (text === "") dd.append(el("span", { class: "ui-descriptions__empty", title: t(locale, "ui.value.none") }, "—"));
        else if (c.schema.widget === "badge") dd.append(badge(text, toneFor(c.schema["x-ui-options"], raw)));
        else dd.textContent = text;
        if (c.schema.type === "number" || c.schema.type === "integer") dd.classList.add("ui-descriptions__num");
        return el("div", { class: "ui-descriptions__row" }, el("dt", { class: "ui-descriptions__label" }, c.title), dd);
      }),
    );
  }
}

if (!customElements.get("ui-descriptions")) customElements.define("ui-descriptions", UiDescriptions);
