/**
 * <ui-pivot> (components.md 2.10): one value by two fields, as a table people read across and down:
 *   <ui-pivot resource="orders" rows="customer" columns="orderedOn:month" value="total:sum" label="Sales"></ui-pivot>
 * - `value`: "field:op" (sum, avg, min, max, count) or "count" for the number of rows.
 * - `rows` / `columns`: a group field, a date one with its bucket ("orderedOn:month").
 * - The data comes from a shared query (`query="orders"`: the screen's filters apply) or a resource,
 *   through the data client (`data`, else the one an ancestor provides). Three grouped requests
 *   (`limit=0`) give the cells and every total, each computed by the server.
 * - With a `schema`, three selects let people change the rows, the columns and the value: fields
 *   marked `x-ui-groupable` (a date one with its bucket), and number fields (sum, average) or the
 *   row count. The schema also gives titles, option labels and money formats.
 * - `heat`: cells shaded by their size. The table scrolls inside its box, the row titles stay.
 * - A native table: a caption, column and row headers, a total row and column.
 */
import { effect, signal, type UiCleanup } from "../../core/signal.ts";
import type { UiDataClient } from "../../data/client.ts";
import { queryFilter, watchQuery, type UiQueryState } from "../../data/query-store.ts";
import type { UiFilter, UiGroup, UiGroupBucket } from "../../data/types.ts";
import { consume } from "../../dom/context.ts";
import { el } from "../../dom/field-element.ts";
import { localeOf, t } from "../../dom/i18n.ts";
import type { UiSchema } from "../../schema/types.ts";
import { bucketLabel, parseAxis } from "../chart/chart-model.ts";
import { cellText } from "../table/table-model.ts";
import { cellKey, keyOf, largest, parseValue, pivotFrom, pivotQueries, type UiPivotData, type UiPivotKey, type UiPivotValue } from "./pivot-model.ts";

export class UiPivot extends HTMLElement {
  static readonly observedAttributes = ["query", "resource", "rows", "columns", "value", "label", "heat", "lang"];
  #client = signal<UiDataClient | null>(null);
  #given: UiDataClient | null = null;
  #schema: UiSchema | null = null;
  #data: UiPivotData | null = null;
  #cleanups: UiCleanup[] = [];
  #built = false;
  #request = 0;
  #controls!: HTMLElement;
  #scroll!: HTMLElement;
  #status!: HTMLElement;

  /** The data client to read through (else the one an ancestor provides as context). */
  get data(): UiDataClient | null {
    return this.#client.peek();
  }
  set data(c: UiDataClient | null) {
    this.#given = c;
    this.#client.value = c;
  }

  /** The record schema: titles, labels, formats, and what the selects offer. */
  get schema(): UiSchema | null {
    return this.#schema;
  }
  set schema(s: UiSchema | null) {
    this.#schema = s;
    if (this.#built) {
      this.#drawControls();
      this.#draw();
    }
  }

  /** The numbers shown (null before they arrive). */
  get pivot(): UiPivotData | null {
    return this.#data;
  }

  connectedCallback(): void {
    if (!this.#built) this.#build();
    if (!this.#given) this.#cleanups.push(consume<UiDataClient>(this, "data", (d) => (this.#client.value = d.peek())));
    this.#follow();
  }

  disconnectedCallback(): void {
    this.#cleanups.splice(0).forEach((c) => c());
  }

  attributeChangedCallback(name: string): void {
    if (!this.#built) return;
    if (name === "label" || name === "heat") return this.#draw();
    this.#drawControls();
    if (this.isConnected) {
      this.#cleanups.splice(0).forEach((c) => c());
      this.connectedCallback();
    }
  }

  #build(): void {
    this.#built = true;
    this.classList.add("ui-pivot");
    this.#controls = el("div", { class: "ui-pivot__controls" });
    this.#scroll = el("div", { class: "ui-pivot__scroll", tabIndex: 0 });
    this.#scroll.setAttribute("role", "region");
    this.#status = el("p", { class: "ui-pivot__status" });
    this.#status.setAttribute("role", "status");
    this.append(this.#controls, this.#scroll, this.#status);
    this.#drawControls();
  }

  get #rowKey(): string {
    return ((this.#schema?.["x-ui-table"] as { rowKey?: string } | undefined)?.rowKey ?? "id");
  }

  #prop(field: string): UiSchema {
    return (this.#schema?.properties?.[field] ?? {}) as UiSchema;
  }

  #title(field: string): string {
    return this.#prop(field).title ?? field;
  }

  /** The value as people read it: "Sum of Total", "Number of rows". */
  #valueName(v: UiPivotValue): string {
    const locale = localeOf(this);
    return v.op === "count" ? t(locale, "ui.pivot.count") : t(locale, `ui.pivot.${v.op}`, { field: this.#title(v.field) });
  }

  /** The three selects, when a schema says what may be picked. */
  #drawControls(): void {
    const locale = localeOf(this);
    const props = this.#schema?.properties ?? {};
    const groupable = Object.entries(props).filter(([, s]) => (s as UiSchema)["x-ui-groupable"]);
    if (!this.#schema || groupable.length < 2) return void this.#controls.replaceChildren();
    const axes = groupable.map(([f, s]) => {
      const b = (s as UiSchema)["x-ui-groupable"];
      return [typeof b === "string" ? `${f}:${b}` : f, (s as UiSchema).title ?? f] as const;
    });
    const numbers = Object.entries(props).filter(([, s]) => (s as UiSchema).type === "number" || (s as UiSchema).type === "integer");
    const values: (readonly [string, string])[] = [["count", this.#valueName({ field: this.#rowKey, op: "count" })]];
    for (const [f] of numbers) for (const op of ["sum", "avg"] as const) values.push([`${f}:${op}`, this.#valueName({ field: f, op })]);
    const select = (attr: "rows" | "columns" | "value", options: readonly (readonly [string, string])[]): HTMLElement => {
      const s = el("select", { class: "ui-control", id: `${this.id || "ui-pivot"}-${attr}` });
      const now = this.getAttribute(attr) ?? "";
      for (const [v, text] of options) s.append(el("option", { value: v, selected: v === now }, text));
      s.addEventListener("change", () => this.setAttribute(attr, s.value));
      return el("label", { class: "ui-pivot__control" }, el("span", {}, t(locale, `ui.pivot.${attr}`)), s);
    };
    this.#controls.replaceChildren(select("rows", axes), select("columns", axes), select("value", values));
  }

  /** Reads the three answers whenever the query, the resource or the client changes. */
  #follow(): void {
    const rows = this.getAttribute("rows");
    const columns = this.getAttribute("columns");
    if (!rows || !columns) return;
    const value = parseValue(this.getAttribute("value") ?? "count", this.#rowKey);
    const r = parseAxis(rows) as UiGroup;
    const c = parseAxis(columns) as UiGroup;
    const read = (resource: string, state: UiQueryState | null): void => {
      const client = this.#client.peek();
      if (!client) return;
      const filter: UiFilter = queryFilter(state);
      const extra = { ...(state?.q ? { q: state.q } : {}), ...(Object.keys(filter).length ? { filter } : {}) };
      const request = ++this.#request;
      this.#say("ui.pivot.loading");
      this.#scroll.setAttribute("aria-busy", "true");
      Promise.all(pivotQueries(r, c, value).map((q) => client.list(resource, { ...q, ...extra }))).then(
        ([a, b, d]) => {
          if (request !== this.#request) return;
          this.#data = pivotFrom(a!, b!, d!, value);
          this.#scroll.removeAttribute("aria-busy");
          this.#say(this.#data.rows.length ? "" : "ui.pivot.empty");
          this.#draw();
        },
        () => {
          if (request !== this.#request) return;
          this.#scroll.removeAttribute("aria-busy");
          this.#say("ui.pivot.failed");
        },
      );
    };
    const name = this.getAttribute("query");
    if (name) {
      this.#cleanups.push(
        watchQuery(name, (store) => {
          if (store) this.#cleanups.push(effect(() => (this.#client.value, read(store.resource, store.state.value))));
        }),
      );
    } else {
      const resource = this.getAttribute("resource");
      if (resource) this.#cleanups.push(effect(() => (this.#client.value, read(resource, null))));
    }
  }

  #say(key: string): void {
    this.#status.textContent = key ? t(localeOf(this), key) : "";
  }

  /** A row or column key as people read it. */
  #keyText(k: UiPivotKey, axis: { field: string; bucket?: UiGroupBucket }): string {
    const locale = localeOf(this);
    if (k === null) return t(locale, "ui.value.none");
    if (axis.bucket) return bucketLabel(String(k), axis.bucket, locale);
    const s = this.#prop(axis.field);
    return cellText(k, { field: axis.field, title: "", schema: s }, locale, [t(locale, "ui.value.yes"), t(locale, "ui.value.no")]) || String(k);
  }

  #draw(): void {
    const p = this.#data;
    const label = this.getAttribute("label") ?? "";
    this.#scroll.setAttribute("aria-label", label || t(localeOf(this), "ui.pivot.label"));
    if (!p || !p.rows.length) return void this.#scroll.replaceChildren();
    const locale = localeOf(this);
    const rows = parseAxis(this.getAttribute("rows") ?? "");
    const columns = parseAxis(this.getAttribute("columns") ?? "");
    const value = parseValue(this.getAttribute("value") ?? "count", this.#rowKey);
    const format = { field: value.field, title: "", schema: value.op === "count" ? ({ type: "integer" } as UiSchema) : this.#prop(value.field) };
    const text = (v: number | undefined): string => (v === undefined ? "" : cellText(v, format, locale));
    const heat = this.hasAttribute("heat") ? largest(p) : 0;
    const td = (v: number | undefined, className = ""): HTMLTableCellElement => {
      const cell = el("td", { class: className });
      if (v === undefined) {
        cell.append(el("span", { class: "ui-pivot__empty", title: t(locale, "ui.value.none") }, "—"));
      } else cell.textContent = text(v);
      if (heat && v !== undefined && !className) cell.style.setProperty("--_share", `${Math.round((Math.abs(v) / heat) * 100)}%`);
      return cell;
    };
    const total = t(locale, "ui.pivot.total");
    const corner = el("th", { scope: "col", class: "ui-pivot__corner" }, `${this.#title(rows.field)} / ${this.#title(columns.field)}`);
    const head = el("tr", {}, corner, ...p.columns.map((c) => el("th", { scope: "col" }, this.#keyText(c, columns))), el("th", { scope: "col", class: "ui-pivot__total" }, total));
    const body = p.rows.map((r) =>
      el("tr", {}, el("th", { scope: "row" }, this.#keyText(r, rows)), ...p.columns.map((c) => td(p.cells.get(cellKey(r, c)))), td(p.rowTotals.get(keyOf(r)), "ui-pivot__total")),
    );
    const foot = el("tr", {}, el("th", { scope: "row" }, total), ...p.columns.map((c) => td(p.columnTotals.get(keyOf(c)), "ui-pivot__total")), td(p.total ?? undefined, "ui-pivot__total"));
    const caption = el("caption", {}, label ? `${label} · ${this.#valueName(value)}` : this.#valueName(value));
    this.#scroll.replaceChildren(el("table", { class: "ui-pivot__table" }, caption, el("thead", {}, head), el("tbody", {}, ...body), el("tfoot", {}, foot)));
    this.toggleAttribute("data-ui-heat", heat > 0);
  }
}

if (!customElements.get("ui-pivot")) customElements.define("ui-pivot", UiPivot);
