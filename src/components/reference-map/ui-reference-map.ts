/**
 * <ui-reference-map path="/commission">: one value per record of another resource (components.md 1.3).
 * The value is an object keyed by the records' ids, `{ "<id>": 12.5, … }`; the schema says what a
 * value is with `additionalProperties`.
 *
 *   "commission": {
 *     "type": "object", "additionalProperties": { "type": "number", "minimum": 0, "maximum": 100, "default": 0 },
 *     "widget": "reference-map",
 *     "x-ui-options": { "resource": "departments", "filter": { "type": "service" }, "labelField": "name", "value": { "widget": "percent" }, "cols": 3 }
 *   }
 *
 * - A field per record (`resource`, `filter` with `{ "$field": … }` values, `labelField`), labelled
 *   with the record's name, drawn by `value.widget` (else by the type of `additionalProperties`).
 *   Each is a field of the form at `<path>/<id>`: validated, dirty and readonly like any other.
 * - There is a row for every record and only for them: none is added, removed or moved by hand.
 * - A record with no key shows the default of `additionalProperties` as a placeholder; the value keeps
 *   no key until it is typed (a server reads a missing key as the default).
 * - `sort`: the records' order, as a list's `sort` ("position", "-createdAt"); default their name.
 * - Keys of records that are gone (deleted, or out of the filter) stay in the value, not drawn.
 * - `cols`: at most that many per row (default 3), fewer when the room is short.
 */
import { effect, signal, type UiCleanup } from "../../core/signal.ts";
import type { UiDataClient, UiOption } from "../../data/client.ts";
import { consume } from "../../dom/context.ts";
import { el, UiFieldElement } from "../../dom/field-element.ts";
import { t } from "../../dom/i18n.ts";
import { widgetTag } from "../../dom/widgets.ts";
import type { UiField, UiForm } from "../../form/form.ts";
import { escapeToken } from "../../schema/pointer.ts";
import type { UiSchema } from "../../schema/types.ts";
import { resolveFilter } from "../select/ui-select.ts";

interface UiReferenceMapOptions {
  resource?: string;
  filter?: Record<string, unknown>;
  labelField?: string;
  sort?: string;
  value?: UiSchema;
  cols?: number;
}

export class UiReferenceMap extends UiFieldElement {
  #cells!: HTMLElement;
  #note!: HTMLElement;
  #data = signal<UiDataClient | null>(null);
  #stopData: UiCleanup = () => {};
  #load: AbortController | null = null;

  protected get control(): HTMLElement {
    return this.#cells;
  }

  get #options(): UiReferenceMapOptions {
    return (this.field?.schema?.["x-ui-options"] ?? {}) as UiReferenceMapOptions;
  }

  protected build(): void {
    this.#cells = el("div", { class: "ui-reference-map__cells" });
    this.#cells.setAttribute("role", "group");
    this.#cells.setAttribute("aria-labelledby", `${this.id_}-label`);
    this.#note = el("p", { class: "ui-reference-map__note", hidden: true });
    this.frame(el("div", { class: "ui-reference-map" }, this.#cells, this.#note));
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.#stopData = consume<UiDataClient>(this, "data", (d) => {
      this.#data.value = d.peek();
    });
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.#stopData();
    this.#load?.abort();
  }

  protected override bound(form: UiForm, field: UiField): UiCleanup[] {
    return [effect(() => void this.#draw(form, field, this.#data.value))];
  }

  async #draw(form: UiForm, field: UiField, data: UiDataClient | null): Promise<void> {
    const o = this.#options;
    const cols = Math.max(1, Math.floor(Number(o.cols ?? 3)) || 3);
    this.#cells.style.setProperty("--_cols", String(cols));
    if (!o.resource || !data) return;
    this.#load?.abort();
    const load = (this.#load = new AbortController());
    this.#cells.setAttribute("aria-busy", "true");
    let records: UiOption[];
    try {
      records = await data.options(o.resource, { filter: resolveFilter(o.filter, form.value.peek()), signal: load.signal, ...(o.labelField ? { labelField: o.labelField } : {}), ...(o.sort ? { sort: o.sort } : {}) });
    } catch {
      if (load.signal.aborted) return;
      this.#cells.removeAttribute("aria-busy");
      this.#note.hidden = false;
      this.#note.textContent = t(this.locale, "ui.select.failed");
      return;
    }
    if (load.signal.aborted) return;
    this.#cells.removeAttribute("aria-busy");
    const item = (field.schema?.additionalProperties ?? {}) as UiSchema;
    const tag = widgetTag({ ...item, ...(o.value ?? {}) });
    const placeholder = item.default === undefined ? null : String(item.default);
    // Fields already drawn keep their element (focus and typing survive a reload of the records).
    const drawn = new Map([...this.#cells.children].map((c) => [c.getAttribute("path"), c]));
    const cells = records.map((r) => {
      const path = `${this.path}/${escapeToken(String(r.id))}`;
      const cell = drawn.get(path)?.localName === tag ? drawn.get(path)! : document.createElement(tag);
      cell.setAttribute("path", path);
      cell.setAttribute("label", r.label);
      if (placeholder === null) cell.removeAttribute("placeholder");
      else cell.setAttribute("placeholder", placeholder);
      return cell;
    });
    this.#cells.replaceChildren(...cells);
    this.#note.hidden = records.length > 0;
    this.#note.textContent = records.length ? "" : t(this.locale, "ui.select.empty");
  }

  // Each record's field shows its own value.
  protected show(): void {}

  // Each record's field follows the form's readonly rules on its own path.
  protected lock(): void {}
}

if (!customElements.get("ui-reference-map")) customElements.define("ui-reference-map", UiReferenceMap);
