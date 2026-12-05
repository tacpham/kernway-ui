/**
 * A table's query in the address (acceptance T2: F5 and a shared link restore it), DOM-free.
 * `x-ui-table.url: true` uses plain names, a string prefixes them so two tables on one page do
 * not clash ("orders" → `orders.page`):
 *   ?page=3&size=50&sort=-total,code&q=lee&f.status=paid&where={"match":"any","items":[…]}&group=status
 * Defaults are left out, and what the schema does not allow (a column that is not sortable or
 * filterable, a size out of range) is ignored when read, so a hand-edited link cannot ask more of the server.
 */
import { effect, type UiCleanup, type UiReadonlySignal, type UiSignal } from "../../core/signal.ts";
import type { UiSchema } from "../../schema/types.ts";
import type { UiGroup } from "../../data/types.ts";
import { tableSpec, type UiSortKey, type UiTableColumn } from "./table-model.ts";
import { readConditions, type UiConditionGroup } from "../../data/conditions.ts";

export interface UiTableUrlState {
  page: number;
  size: number;
  sort: UiSortKey[];
  q: string;
  filters: Record<string, string>;
  /** Built conditions (JSON in the address), kept only on filterable fields and within limits. */
  where?: UiConditionGroup;
  /** Rows grouped by a field (only a groupable column; its bucket comes from the column). */
  group?: UiGroup;
}

export interface UiTableUrlRules {
  /** Page size when the URL has none. */
  size: number;
  sortable: ReadonlySet<string>;
  filterable: ReadonlySet<string>;
  /** The groupable columns, each with its grouping. */
  groupable?: ReadonlyMap<string, UiGroup>;
}

const MAX_SIZE = 500;
const name = (prefix: string, key: string): string => (prefix ? `${prefix}.${key}` : key);

export function readTableUrl(search: string, prefix: string, rules: UiTableUrlRules): UiTableUrlState {
  const p = new URLSearchParams(search);
  const int = (key: string, fallback: number, max: number): number => {
    const n = Number(p.get(name(prefix, key)));
    return Number.isInteger(n) && n >= 1 && n <= max ? n : fallback;
  };
  const sort: UiSortKey[] = [];
  for (const part of (p.get(name(prefix, "sort")) ?? "").split(",")) {
    const field = part.replace(/^-/, "");
    if (rules.sortable.has(field) && !sort.some((k) => k.field === field)) sort.push({ field, desc: part.startsWith("-") });
  }
  const filters: Record<string, string> = {};
  const head = name(prefix, "f.");
  for (const [key, value] of p) {
    const field = key.slice(head.length);
    if (key.startsWith(head) && rules.filterable.has(field) && value.trim()) filters[field] = value;
  }
  let where: UiConditionGroup | null = null;
  try {
    const text = p.get(name(prefix, "where"));
    if (text) where = readConditions(JSON.parse(text), rules.filterable);
  } catch {
    where = null;
  }
  const group = rules.groupable?.get(p.get(name(prefix, "group")) ?? "");
  return { page: int("page", 1, Number.MAX_SAFE_INTEGER), size: int("size", rules.size, MAX_SIZE), sort, q: p.get(name(prefix, "q")) ?? "", filters, ...(where?.items.length ? { where } : {}), ...(group ? { group } : {}) };
}

/** `search` with this table's keys replaced by `state` (other parameters are kept, in order). */
export function writeTableUrl(search: string, prefix: string, state: UiTableUrlState, defaultSize: number): string {
  const p = new URLSearchParams(search);
  const head = name(prefix, "f.");
  for (const key of [...p.keys()]) if (key.startsWith(head)) p.delete(key);
  const put = (key: string, value: string, unset: boolean): void => {
    if (unset) p.delete(name(prefix, key));
    else p.set(name(prefix, key), value);
  };
  put("page", String(state.page), state.page <= 1);
  put("size", String(state.size), state.size === defaultSize);
  put("sort", state.sort.map((k) => (k.desc ? `-${k.field}` : k.field)).join(","), state.sort.length === 0);
  put("q", state.q.trim(), !state.q.trim());
  put("where", JSON.stringify(state.where ?? null), !state.where?.items.length);
  put("group", state.group?.field ?? "", !state.group);
  for (const [field, text] of Object.entries(state.filters)) if (text.trim()) p.set(`${head}${field}`, text.trim());
  const out = p.toString();
  return out ? `?${out}` : "";
}

/** The columns rows may be grouped by, each with its grouping (a date column's bucket). */
export function groupable(columns: readonly UiTableColumn[]): Map<string, UiGroup> {
  return new Map(columns.filter((c) => c["x-ui-groupable"]).map((c) => [c.field, { field: c.field, ...(typeof c["x-ui-groupable"] === "string" ? { bucket: c["x-ui-groupable"] } : {}) }]));
}

/** The prefix of `x-ui-table.url` ("" for plain names), or null when the table keeps no state in the URL. */
function prefixOf(schema: UiSchema): string | null {
  const url = tableSpec(schema).url;
  return typeof url === "string" ? url : url ? "" : null;
}

/** A table's starting query from `search`, or null when it keeps none in the URL. */
export function tableUrlQuery(schema: UiSchema, columns: readonly UiTableColumn[], search: string): UiTableUrlState | null {
  const prefix = prefixOf(schema);
  if (prefix === null) return null;
  const has = (k: "x-ui-sortable" | "x-ui-filterable"): Set<string> => new Set(columns.filter((c) => c[k]).map((c) => c.field));
  // Quick filters' fields are filterable too (their picks are kept in the address).
  const filterable = has("x-ui-filterable");
  for (const q of tableSpec(schema).quickFilters ?? []) filterable.add(q.field);
  return readTableUrl(search, prefix, { size: tableSpec(schema).pageSize, sortable: has("x-ui-sortable"), filterable, groupable: groupable(columns) });
}

/** `search` with the table's query written in, or null when it keeps none in the URL. */
export function tableUrlSearch(schema: UiSchema, state: UiTableUrlState, search: string): string | null {
  const prefix = prefixOf(schema);
  const spec = tableSpec(schema);
  // A fitted size follows the screen: it is not written down.
  return prefix === null ? null : writeTableUrl(search, prefix, state, spec.fit ? state.size : spec.pageSize);
}

/**
 * Keeps a table's query and the address in step while the table is on screen: a discrete change
 * (page, sort, size) is a new history entry, so Back undoes it; typing (`typing()` true) replaces
 * the entry, so a search is not one entry per key. Back / Forward read the address again and call
 * `restored` so the table can show the restored texts in its inputs.
 */
export function syncTableUrl(
  schema: UiReadonlySignal<UiSchema | null>,
  query: UiSignal<UiTableUrlState>,
  columns: () => readonly UiTableColumn[],
  typing: () => boolean,
  restored: (state: UiTableUrlState) => void,
): UiCleanup {
  const stop = effect(() => {
    const s = schema.value;
    const search = s && tableUrlSearch(s, query.value, location.search);
    if (search == null || search === location.search) return;
    history[typing() ? "replaceState" : "pushState"](history.state, "", location.pathname + search + location.hash);
  });
  const back = (): void => {
    const s = schema.peek();
    const state = s && tableUrlQuery(s, columns(), location.search);
    if (!state) return;
    query.value = state;
    restored(state);
  };
  addEventListener("popstate", back);
  return () => {
    stop();
    removeEventListener("popstate", back);
  };
}
