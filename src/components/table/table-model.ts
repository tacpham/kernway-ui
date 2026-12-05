/**
 * The parts of ui-table that need no DOM: columns from the schema, sort cycling, the selection
 * (including "all rows matching the filter" without their ids, components.md 2.5), cell text.
 */
import { labelText, t } from "../../dom/i18n.ts";
import type { UiQuickFilterSpec } from "./table-quick.ts";
import type { UiAggregate, UiAggregateOp, UiFilter, UiGroupBucket, UiId, UiRecord, UiSelectionRequest } from "../../data/types.ts";
import { deref } from "../../schema/at.ts";
import { formatMoney, moneyCurrency, moneyDigits } from "../money/money-format.ts";
import type { UiSchema } from "../../schema/types.ts";
import { queryFilter } from "../../data/query-store.ts";

export interface UiTableColumn {
  field: string;
  title?: string;
  widget?: string;
  width?: number;
  hidden?: boolean;
  truncate?: boolean;
  /** Where the values sit; numbers and money at the end unless said. */
  align?: "start" | "center" | "end";
  /** Options of the cell's widget (a swatch's text colour field, an avatar's name field). */
  "x-ui-options"?: Record<string, unknown>;
  /** The column's total in the footer, over every row matching the filter (the server's). */
  aggregate?: UiAggregateOp;
  "x-ui-sortable"?: boolean;
  /** "text" (or true): a box in the header row; any kind: a field of the condition builder. */
  "x-ui-filterable"?: "text" | "enum" | "range" | "date-range" | "boolean" | boolean;
  /** Rows may be grouped by this column (components.md 2.10); a date column names its bucket ("month"). */
  "x-ui-groupable"?: boolean | UiGroupBucket;
}

/** An entry of a row's `⋯` menu (components.md 2.6). */
export interface UiRowAction {
  name?: string;
  /** An i18n key (`ui.action.delete`) or plain text. */
  label?: string;
  type?: "separator";
  danger?: boolean;
  /** Ask before running it. */
  confirm?: boolean;
  /** Shown only to people with one of these roles. */
  roles?: string[];
  /** A button in the row itself instead of an entry of the `⋯` menu. */
  inline?: boolean;
  /** What an inline button shows (a character or emoji); its label names it. Default: the label. */
  icon?: string;
}

/**
 * What an expanded row shows: `"table"`, a nested ui-table of `resource` (`{field}` filled from the
 * row) with `schema`'s columns; `"record"`, the row's own values read-only (ui-descriptions, `fields`
 * picking them, `schema` default the table's); any other name, an app's renderer
 * (registerRowRenderer). `single`: one row open at a time.
 */
export interface UiTableExpandSpec {
  type: string;
  resource?: string;
  schema?: UiSchema;
  fields?: string[];
  single?: boolean;
}

export interface UiTableSpec {
  mode?: "pages" | "virtual" | "infinite";
  rowKey?: string;
  selection?: "none" | "single" | "multi";
  rowClick?: "open" | "select" | "expand" | "none";
  detailRoute?: string;
  /** Row expansion (components.md 2.6): what an expanded row shows under it. */
  expand?: UiTableExpandSpec;
  /** Rows per page; "fit": as many as the table's height holds (table-fit.ts). */
  pageSize?: number | "fit";
  columns?: UiTableColumn[];
  rowActions?: UiRowAction[];
  /** Buttons of the selection bar: "export", or actions like the row ones (run on the selection). */
  bulkActions?: (string | UiRowAction)[];
  /** Export formats offered; default all the client can make; false: no Export button. */
  export?: string[] | false;
  /** false: no Columns button (the column menu on a title stays). */
  columnsButton?: boolean;
  /** false: no Filter button (no condition builder). */
  filterButton?: boolean;
  /** "compact": rows per page, the range and ‹ › together at the end (components.md 2.9). */
  pager?: "numbers" | "compact";
  /** A button per field on the toolbar picking one value (table-quick.ts). */
  quickFilters?: UiQuickFilterSpec[];
  /** In-cell editing (components.md 2.10): saved per row, or kept as drafts until "Save changes". */
  edit?: "row" | "batch";
  /**
   * Saved views (components.md 2.10): `true` keeps them on this device (the table's state store), a
   * resource name keeps them on the backend, shared (backend-contract.md 2.3).
   */
  views?: boolean | string;
  /** Keep page, size, sort, search and filters in the address (true), under a prefix (a string). */
  url?: boolean | string;
  /** A Refresh button in the toolbar: reads the current page again. */
  refresh?: boolean;
  /** The field that names a row and carries its link (default: the first column that is not a picture). */
  titleField?: string;
  /** A sign before the Refresh button's text ("⟳"); `icons.refresh` too. */
  refreshIcon?: string;
  /** The toolbar's parts in this order; the others follow (table-toolbar.ts `toolbarLook`). */
  toolbar?: string[];
  /** A sign before a toolbar button's text, by part: refresh, filter, group, views, columns, export, clear. */
  icons?: Record<string, string>;
  /** Buttons with a sign show it alone (true: all of them; or a list of parts); the text stays their name. */
  iconOnly?: boolean | string[];
  /** With every column's width set, stretch the grid to its frame (default: just their sum). */
  fill?: boolean;
  /** The search box at the end of the toolbar (default: first). */
  search?: "start" | "end";
}

export interface UiResolvedColumn extends UiTableColumn {
  title: string;
  schema: UiSchema;
}

/** Whether a column holds amounts (numbers, money, percents): tabular figures at the end. */
/** A column holding another resource's id (`x-ui-options.resource`): its record's name is shown. */
export const refOf = (c: UiResolvedColumn): { resource?: string; labelField?: string } => (c.schema["x-ui-options"] ?? {}) as { resource?: string; labelField?: string };

export function numericColumn(c: UiResolvedColumn): boolean {
  if (refOf(c).resource) return false;
  return c.schema.type === "number" || c.schema.type === "integer" || ["money", "percent"].includes(c.widget ?? c.schema.widget ?? "");
}

/** Cell widgets that show a picture, not a name. */
const PICTURES = new Set(["avatar", "swatch", "image", "photo", "color", "signature", "qrcode", "barcode"]);

/**
 * The column that names a row (its link, a button's "Edit, Ann Lee"): `x-ui-table.titleField` when it
 * is one of `columns`, else the first that is not a picture (avatar, swatch…), else the first.
 */
export function titleColumn<C extends UiResolvedColumn>(columns: readonly C[], spec: { titleField?: string }): C | undefined {
  const named = spec.titleField ? columns.find((c) => c.field === spec.titleField) : undefined;
  return named ?? columns.find((c) => !PICTURES.has(String(c.widget ?? c.schema?.widget ?? ""))) ?? columns[0];
}

/** The class of a column's cells: "ui-table__num" for amounts, and its alignment. */
export function columnClass(c: UiResolvedColumn): string {
  const align = c.align ?? (numericColumn(c) ? "end" : "start");
  return [numericColumn(c) ? "ui-table__num" : "", align !== "start" ? `ui-table__align-${align}` : ""].filter(Boolean).join(" ");
}

export type { UiSortKey } from "../../data/query-store.ts";
import type { UiSortKey } from "../../data/query-store.ts";

const humanize = (s: string): string => {
  const w = s.replace(/[_-]+/g, " ").replace(/([a-z\d])([A-Z])/g, "$1 $2").toLowerCase();
  return w.charAt(0).toUpperCase() + w.slice(1);
};

/** The table's settings (`x-ui-table`) with defaults. */
export function tableSpec(schema: UiSchema): Required<Pick<UiTableSpec, "mode" | "rowKey" | "selection" | "rowClick">> & Omit<UiTableSpec, "pageSize"> & { pageSize: number; fit: boolean } {
  const spec = (schema["x-ui-table"] ?? {}) as UiTableSpec;
  const fit = spec.pageSize === "fit";
  // "fit" starts from 20 rows until the table is measured.
  return { mode: "pages", rowKey: "id", selection: "none", rowClick: spec.detailRoute ? "open" : "none", ...spec, pageSize: typeof spec.pageSize === "number" ? spec.pageSize : 20, fit };
}

/** The columns: `x-ui-table.columns` when given, else every non-object property; titles from the schema. */
/** The columns of `schema` (none without one), their titles written through `t()` (an app's text keys). */
export const titledColumns = (schema: UiSchema | null, locale: string): UiResolvedColumn[] => (schema ? columnsFrom(schema).map((c) => ({ ...c, title: t(locale, c.title) })) : []);

export function columnsFrom(schema: UiSchema): UiResolvedColumn[] {
  const root = deref(schema, schema) ?? schema;
  const props = root.properties ?? {};
  const declared = tableSpec(schema).columns;
  const list: UiTableColumn[] =
    declared ??
    Object.entries(props)
      .filter(([, s]) => (deref(schema, s) ?? s).type !== "object" && (deref(schema, s) ?? s).type !== "array")
      .map(([field, s]) => ({
        field,
        ...(s["x-ui-sortable"] !== undefined ? { "x-ui-sortable": s["x-ui-sortable"] as boolean } : {}),
        ...(s["x-ui-filterable"] !== undefined ? { "x-ui-filterable": s["x-ui-filterable"] as NonNullable<UiTableColumn["x-ui-filterable"]> } : {}),
        ...(s["x-ui-groupable"] !== undefined ? { "x-ui-groupable": s["x-ui-groupable"] as NonNullable<UiTableColumn["x-ui-groupable"]> } : {}),
      }));
  return list.map((c) => {
    const s = deref(schema, props[c.field]) ?? props[c.field] ?? {};
    return { ...c, title: c.title ?? s.title ?? humanize(c.field), schema: s };
  });
}

/** Click on a header: ascending → descending → off. With `multi` (Shift) the other keys stay. */
export function nextSort(sort: readonly UiSortKey[], field: string, multi: boolean): UiSortKey[] {
  const current = sort.find((k) => k.field === field);
  if (!multi) return !current ? [{ field, desc: false }] : !current.desc ? [{ field, desc: true }] : [];
  if (!current) return [...sort, { field, desc: false }];
  if (!current.desc) return sort.map((k) => (k.field === field ? { field, desc: true } : k));
  return sort.filter((k) => k.field !== field);
}

/** The `sort` parameter of the contract: "name,-createdAt". */
export const sortParam = (sort: readonly UiSortKey[]): string => sort.map((k) => (k.desc ? `-${k.field}` : k.field)).join(",");

/** Text filters → the contract's `filter[field][contains]`. Empty texts are dropped. */
export function filterParam(texts: Record<string, string>): UiFilter {
  return queryFilter({ filters: texts });
}

/** What the server receives for "these rows" (components.md 2.5, backend-contract.md 2.2). */
export type { UiSelectionRequest } from "../../data/types.ts";

/**
 * Selected rows. Either a set of ids, or "all rows matching the query" minus some: the second form
 * never needs the ids of rows not loaded.
 */
export class UiSelection {
  all = false;
  /** Keyed by String(id) so 7 and "7" are one row; the values keep the id as the server sent it. */
  readonly ids = new Map<string, UiId>();
  readonly except = new Map<string, UiId>();
  #anchor: number | null = null;
  /** The search and filter the selection was made under (a key, see `scopeTo`). */
  #scope = "";
  /** "All matching" as `scopeTo` dropped it, for `restore`. */
  #dropped: { scope: string; except: Map<string, UiId> } | null = null;

  has(id: UiId): boolean {
    const k = String(id);
    return this.all ? !this.except.has(k) : this.ids.has(k);
  }

  set(id: UiId, on: boolean): void {
    const k = String(id);
    if (this.all) {
      if (on) this.except.delete(k);
      else this.except.set(k, id);
    } else if (on) this.ids.set(k, id);
    else this.ids.delete(k);
  }

  /** A click on row `index` of `rowIds`: toggles it, or with `range` (Shift) sets the rows from the last click to it. */
  click(rowIds: readonly UiId[], index: number, range = false): void {
    const id = rowIds[index];
    if (id === undefined) return;
    if (range && this.#anchor !== null) {
      const on = this.has(rowIds[this.#anchor] ?? id);
      const [a, b] = this.#anchor < index ? [this.#anchor, index] : [index, this.#anchor];
      for (let i = a; i <= b; i++) this.set(rowIds[i] as UiId, on);
    } else this.set(id, !this.has(id));
    this.#anchor = index;
  }

  /**
   * The header checkbox: "all" / "some" / "none" of the rows shown; with no rows given (virtual mode,
   * where no page is shown whole), of every matching row.
   */
  pageState(rowIds?: readonly UiId[]): "all" | "some" | "none" {
    if (!rowIds) return this.all && !this.except.size ? "all" : this.all || this.ids.size ? "some" : "none";
    const n = rowIds.filter((id) => this.has(id)).length;
    return n === 0 ? "none" : n === rowIds.length ? "all" : "some";
  }

  /** Header checkbox: selects the rows shown, or clears them when all are; with none given, every matching row. */
  togglePage(rowIds?: readonly UiId[]): void {
    if (!rowIds) return this.pageState() === "all" ? this.clear() : this.selectAllMatching();
    const on = this.pageState(rowIds) !== "all";
    for (const id of rowIds) this.set(id, on);
  }

  selectAllMatching(): void {
    this.all = true;
    this.ids.clear();
    this.except.clear();
  }

  clear(): void {
    this.all = false;
    this.ids.clear();
    this.except.clear();
    this.#anchor = null;
  }

  /**
   * The query's search and filter are now `scope` (a key of them). Rows picked by id under another
   * scope stay selected, and the table asks whether to keep them ("ask"); "all matching" would now
   * mean other rows, so it is dropped and saved for `restore` ("dropped"). Nothing selected, or the
   * same scope: null.
   */
  scopeTo(scope: string): "ask" | "dropped" | null {
    const was = this.#scope;
    this.#scope = scope;
    if (was === scope || (!this.all && !this.ids.size)) return null;
    if (!this.all) return "ask";
    const except = new Map(this.except);
    this.clear();
    this.#dropped = { scope: was, except };
    return "dropped";
  }

  /** "All matching" back as `scopeTo` dropped it; the scope it had, which the query goes back to. */
  restore(): string | null {
    const d = this.#dropped;
    if (!d) return null;
    this.#dropped = null;
    this.selectAllMatching();
    d.except.forEach((id, k) => this.except.set(k, id));
    this.#scope = d.scope;
    return d.scope;
  }

  count(total: number): number {
    return this.all ? Math.max(0, total - this.except.size) : this.ids.size;
  }

  request(q?: string, filter?: UiFilter): UiSelectionRequest {
    if (!this.all) return { ids: [...this.ids.values()] };
    return { all: true, ...(q ? { q } : {}), ...(filter && Object.keys(filter).length ? { filter } : {}), except: [...this.except.values()] };
  }
}

/**
 * The text of a cell in `locale`: numbers grouped (in `numbers`, the number locale, when it differs),
 * money with its decimals and currency symbol, enum labels, yes/no, dates.
 */
export function cellText(value: unknown, column: UiResolvedColumn, locale: string, yesNo: [string, string] = ["Yes", "No"], numbers = locale, dates = locale): string {
  if (value === undefined || value === null || value === "") return "";
  const s = column.schema;
  const labels = (s["x-ui-options"] as { labels?: Record<string, string> } | undefined)?.labels;
  if (labels && labels[String(value)] !== undefined) return labelText(locale, labels, value);
  if (typeof value === "boolean") return value ? yesNo[0] : yesNo[1];
  if (typeof value === "number") {
    const money = (column.widget ?? s.widget) === "money";
    return money ? formatMoney(value, numbers, moneyDigits(s), moneyCurrency(s)) : new Intl.NumberFormat(numbers).format(value);
  }
  if (typeof value === "string" && s.format === "date" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return new Intl.DateTimeFormat(dates, { dateStyle: "medium", timeZone: "UTC" }).format(new Date(`${value}T00:00:00Z`));
  }
  if (typeof value === "string" && s.format === "date-time") {
    const d = new Date(value);
    if (!Number.isNaN(d.getTime())) return new Intl.DateTimeFormat(dates, { dateStyle: "medium", timeStyle: "short" }).format(d);
  }
  if (value !== null && typeof value === "object" && "label" in value) return String((value as { label: unknown }).label);
  return String(value);
}

/** Page numbers to show around `page` (1-based), with null for a gap: 1 … 4 5 6 … 20. */
export function pageWindow(page: number, pages: number, around = 1): (number | null)[] {
  const out: (number | null)[] = [];
  for (let p = 1; p <= pages; p++) {
    if (p === 1 || p === pages || Math.abs(p - page) <= around) out.push(p);
    else if (out[out.length - 1] !== null) out.push(null);
  }
  return out;
}

/** `detailRoute` with `{field}` filled from the row: "/orders/{id}" → "/orders/7". */
/** The `aggregate` part of a list read: the columns' totals (none: nothing). */
export function aggregateQuery(columns: readonly UiTableColumn[]): { aggregate?: UiAggregate[] } {
  const aggregate = columns.filter((c) => c.aggregate).map((c) => ({ field: c.field, op: c.aggregate! }));
  return aggregate.length ? { aggregate } : {};
}

export const routeFor = (route: string, row: UiRecord): string =>
  route.replace(/\{(\w+)\}/g, (_, f: string) => encodeURIComponent(String(row[f] ?? "")));

/**
 * The row actions a person may use: those without `roles`, or with one of `roles` (null: no role
 * check). Separators at the ends or next to each other are dropped.
 */
export function allowedActions(actions: readonly UiRowAction[], roles: readonly string[] | null): UiRowAction[] {
  const allowed = actions.filter((a) => a.type === "separator" || !a.roles || roles === null || a.roles.some((r) => roles.includes(r)));
  return allowed.filter((a, i) => a.type !== "separator" || (i > 0 && i < allowed.length - 1 && allowed[i - 1]?.type !== "separator"));
}

/**
 * Where a navigation key moves the focus in the grid (row `r`, column `c`; rows include the header
 * rows, `last` is the last row): null when the key does not move it. In a search box only the keys
 * that leave the text alone move it (up, down, page).
 */
export function gridMove(key: string, r: number, c: number, o: { last: number; page: number; ctrl: boolean; typing: boolean }): [number, number] | null {
  const across = ["ArrowRight", "ArrowLeft", "Home", "End"].includes(key);
  if (o.typing && across) return null;
  switch (key) {
    case "ArrowDown": r++; break;
    case "ArrowUp": r--; break;
    case "ArrowRight": c++; break;
    case "ArrowLeft": c--; break;
    case "Home": c = 0; if (o.ctrl) r = 0; break;
    case "End": c = 99; if (o.ctrl) r = o.last; break;
    case "PageDown": r += o.page; break;
    case "PageUp": r -= o.page; break;
    default: return null;
  }
  return [Math.max(0, Math.min(r, o.last)), Math.max(0, c)];
}

/** The bulk actions of a table spec, names written alone made full ("delete" asks first and is red). */
export function bulkActionList(spec: UiTableSpec): UiRowAction[] {
  return (spec.bulkActions ?? []).map((a) => (typeof a === "string" ? { name: a, label: `ui.action.${a}`, ...(a === "delete" ? { danger: true, confirm: true } : {}) } : a));
}
