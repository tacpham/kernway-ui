/**
 * Quick filters (components.md 2.3): a button per field on the toolbar, "All kinds ▾" until a value is
 * picked from its menu, then that value's name. The values are the field's `enum` (named by
 * `x-ui-options.labels`) or a resource's records (`resource`, `labelField`, `filter`):
 *
 *   "x-ui-table": { "quickFilters": [
 *     { "field": "kind", "all": "app.items.all" },
 *     { "field": "categoryId", "resource": "categories", "labelField": "name" } ] }
 *
 * `label`: the button shows the field's name too (`true`: its title; a text: that, a key of the app's),
 * in `.ui-table__quick-label` before the value in `.ui-table__quick-value`, for the app to lay out
 * (beside it by default; above it, notched into an outline, as the app's style wants).
 *
 * `default` is picked when the table opens with nothing in its address. A pick is an exact filter on the field, kept with the column filters (`filters[field] = "=<json>"`,
 * sent as `filter[field]=value`): it goes into the address, saved views and "Clear filters" like them.
 */
import type { UiDataClient, UiOption } from "../../data/client.ts";
import { el } from "../../dom/field-element.ts";
import { localeOf, t, labelText } from "../../dom/i18n.ts";
import { schemaAt } from "../../schema/at.ts";
import type { UiSchema } from "../../schema/types.ts";
import { openMenu } from "../menu/ui-menu.ts";

export interface UiQuickFilterSpec {
  field: string;
  /** The "all" choice's text key (default "All"). */
  all?: string;
  /** The field's name on the button: true for its title, or a text (key). */
  label?: boolean | string;
  /** The value picked when the table opens with nothing in its address (All removes it). */
  default?: unknown;
  resource?: string;
  labelField?: string;
  filter?: Record<string, unknown>;
}

export interface UiQuickHost {
  element: HTMLElement;
  schema(): UiSchema | null;
  client(): UiDataClient | null;
  /** The column filters now. */
  filters(): Record<string, string>;
  /** Sets (or clears, null) the exact filter on `field`. */
  pick(field: string, text: string | null): void;
}

/** The exact filters of the quick filters that have a `default`. */
export function quickDefaults(specs: readonly UiQuickFilterSpec[] | undefined): Record<string, string> {
  return Object.fromEntries((specs ?? []).filter((s) => s.default !== undefined && s.default !== null).map((s) => [s.field, exactText(s.default)]));
}

/** An exact filter's text: "=" and the value as JSON. */
export const exactText = (value: unknown): string => `=${JSON.stringify(value)}`;

/** The value of an exact filter's text, or undefined when the text is not one. */
export function exactValue(text: string | undefined): unknown {
  if (!text?.startsWith("=")) return undefined;
  try {
    return JSON.parse(text.slice(1)) as unknown;
  } catch {
    return text.slice(1);
  }
}

export class UiQuickFilters {
  /** Where the buttons go (shown as part of the toolbar's row). */
  readonly element: HTMLElement;
  readonly #h: UiQuickHost;
  #specs = "";
  #buttons: { spec: UiQuickFilterSpec; button: HTMLButtonElement }[] = [];
  /** A resource's options, read once per spec. */
  readonly #read = new Map<string, Promise<UiOption[]>>();

  constructor(host: UiQuickHost) {
    this.#h = host;
    this.element = el("span", { class: "ui-table__quick" });
  }

  /** After a draw: the buttons for `specs`, each showing its pick. */
  update(specs: readonly UiQuickFilterSpec[] | undefined): void {
    const key = JSON.stringify(specs ?? []);
    if (key !== this.#specs) {
      this.#specs = key;
      this.#read.clear();
      this.#buttons = (specs ?? []).map((spec) => {
        const button = el("button", { type: "button", class: "ui-button ui-table__button ui-table__quick-button" });
        button.setAttribute("aria-haspopup", "menu");
        button.setAttribute("aria-expanded", "false");
        button.dataset["field"] = spec.field;
        button.addEventListener("click", () => void this.#open(spec, button));
        return { spec, button };
      });
      this.element.replaceChildren(...this.#buttons.map((b) => b.button));
    }
    for (const { spec, button } of this.#buttons) void this.#label(spec, button);
  }

  /** The options of `spec`'s field: its enum, or the resource's records. */
  #options(spec: UiQuickFilterSpec): Promise<UiOption[]> {
    if (spec.resource) {
      const client = this.#h.client();
      if (!client) return Promise.resolve([]);
      let read = this.#read.get(spec.field);
      if (!read) {
        read = client.options(spec.resource, { ...(spec.labelField ? { labelField: spec.labelField } : {}), ...(spec.filter ? { filter: spec.filter } : {}) }).catch(() => []);
        this.#read.set(spec.field, read);
      }
      return read;
    }
    const s = this.#field(spec);
    const labels = ((s?.["x-ui-options"] ?? {}) as { labels?: Record<string, string> }).labels ?? {};
    // A yes/no field without an enum: Yes and No.
    const type = Array.isArray(s?.type) ? s.type.find((x) => x !== "null") : s?.type;
    const locale = localeOf(this.#h.element);
    const values = s?.enum ?? (type === "boolean" ? [true, false] : []);
    const named = (v: unknown): string => labels[String(v)] !== undefined ? labelText(locale, labels, v) : (typeof v === "boolean" ? t(locale, v ? "ui.value.yes" : "ui.value.no") : String(v));
    return Promise.resolve(values.map((v) => ({ id: v as string, label: named(v) })));
  }

  #field(spec: UiQuickFilterSpec): UiSchema | undefined {
    const schema = this.#h.schema();
    return schema ? schemaAt(schema, `/${spec.field}`) : undefined;
  }

  async #label(spec: UiQuickFilterSpec, button: HTMLButtonElement): Promise<void> {
    const locale = localeOf(this.#h.element);
    const value = exactValue(this.#h.filters()[spec.field]);
    const all = t(locale, spec.all ?? "ui.table.quickAll");
    let text = all;
    if (value !== undefined) {
      const found = (await this.#options(spec)).find((o) => String(o.id) === String(value));
      text = found?.label ?? String(value);
    }
    // The field's title may be an app's text key, as everywhere else.
    const title = t(locale, typeof spec.label === "string" ? spec.label : this.#field(spec)?.title ?? spec.field);
    if (spec.label) button.replaceChildren(el("span", { class: "ui-table__quick-label" }, title), el("span", { class: "ui-table__quick-value" }, text));
    else button.textContent = text;
    button.toggleAttribute("data-ui-picked", value !== undefined);
    button.setAttribute("aria-label", `${title}: ${text}`);
  }

  async #open(spec: UiQuickFilterSpec, button: HTMLButtonElement): Promise<void> {
    const locale = localeOf(this.#h.element);
    const options = await this.#options(spec);
    const value = exactValue(this.#h.filters()[spec.field]);
    openMenu({
      anchor: button,
      label: t(locale, this.#field(spec)?.title ?? spec.field),
      items: [
        { name: "ui:all", label: t(locale, spec.all ?? "ui.table.quickAll"), radio: true, checked: value === undefined },
        ...options.map((o, i) => ({ name: String(i), label: o.label, radio: true, checked: value !== undefined && String(o.id) === String(value) })),
      ],
      onPick: (item) => {
        const o = item.name === "ui:all" ? undefined : options[Number(item.name)];
        this.#h.pick(spec.field, o ? exactText(o.id) : null);
      },
    });
  }
}
