/**
 * ui-table's row expansion (components.md 2.6), loaded on the first expansion.
 * - The ▸ button at the start of a row (or `rowClick: "expand"`, or → / ← on the button) opens a
 *   detail row under it: a nested ui-table, the record read-only, or an app's renderer.
 * - The content is made on the first opening and kept by row key: opening the row again, a new
 *   page drawn or the row scrolled back into view shows it again without reading anything.
 * - `single`: opening a row closes the others.
 * - Content that changes height (a nested table loading) tells the table (`onResize`), so a
 *   virtual table keeps its scroll range.
 */
import type { UiDataClient } from "../../data/client.ts";
import type { UiRecord } from "../../data/types.ts";
import { uid } from "../../dom/field-element.ts";
import type { UiSchema } from "../../schema/types.ts";
import "../descriptions/ui-descriptions.ts";
import { routeFor, tableSpec, type UiTableExpandSpec } from "./table-model.ts";
import { rowRenderer } from "./table-renderers.ts";

export class UiRowExpander {
  readonly #open = new Set<string>();
  readonly #content = new Map<string, HTMLElement>();
  readonly #resize: ResizeObserver;

  constructor(onResize: () => void) {
    this.#resize = new ResizeObserver(() => onResize());
  }

  isOpen(key: string): boolean {
    return this.#open.has(key);
  }

  /** Opens or closes the row drawn as `tr` (`open`: the state wanted; default the other one). */
  toggle(tr: HTMLElement, row: UiRecord, schema: UiSchema, data: UiDataClient | null, locale: string, open?: boolean): void {
    const key = tr.dataset["key"] ?? "";
    const spec = tableSpec(schema).expand;
    if (!spec) return;
    if (!(open ?? !this.#open.has(key))) {
      this.#open.delete(key);
      return;
    }
    if (spec.single) this.#open.clear();
    this.#open.add(key);
    if (this.#content.has(key)) return;
    const box = content(row, spec, schema, data, locale);
    this.#content.set(key, box);
    this.#resize.observe(box);
  }

  /** After the body is drawn: a detail row under each open row, the buttons' state. */
  place(body: HTMLElement): void {
    for (const old of body.querySelectorAll(":scope > .ui-table__detail")) old.remove();
    for (const tr of body.querySelectorAll<HTMLTableRowElement>(":scope > tr[data-key]")) {
      const box = this.#open.has(tr.dataset["key"] ?? "") ? this.#content.get(tr.dataset["key"] ?? "") : undefined;
      const button = tr.querySelector<HTMLElement>(".ui-table__expander");
      button?.setAttribute("aria-expanded", String(!!box));
      button?.removeAttribute("aria-controls");
      if (!box) continue;
      const detail = document.createElement("tr");
      detail.className = "ui-table__detail";
      detail.setAttribute("role", "row");
      const cell = detail.insertCell();
      cell.setAttribute("role", "gridcell");
      cell.colSpan = tr.cells.length;
      cell.id = uid("ui-detail");
      cell.append(box);
      button?.setAttribute("aria-controls", cell.id);
      tr.after(detail);
    }
  }

  stop(): void {
    this.#resize.disconnect();
  }
}

function content(row: UiRecord, spec: UiTableExpandSpec, schema: UiSchema, data: UiDataClient | null, locale: string): HTMLElement {
  const box = document.createElement("div");
  box.className = "ui-table__expanded";
  if (spec.type === "table") {
    const table = document.createElement("ui-table") as HTMLElement & { schema: UiSchema; data: UiDataClient };
    table.schema = { type: "object", ...spec.schema, resource: routeFor(spec.resource ?? "", row) } as UiSchema;
    if (data) table.data = data;
    box.append(table);
  } else if (spec.type === "record") {
    const record = document.createElement("ui-descriptions") as HTMLElement & { schema: UiSchema; value: UiRecord; fields: string[] };
    record.schema = spec.schema ?? schema;
    if (spec.fields) record.fields = spec.fields;
    record.value = row;
    box.append(record);
  } else void rowRenderer(spec.type)?.(box, row, { data, locale });
  return box;
}
