/**
 * Saved views of a table (components.md 2.10): a name for what the person set up (search, column
 * filters, built conditions, sort, page size, grouping, and the columns: shown, order, widths, pins), to come
 * back to it in one pick. DOM-free.
 *
 * Where they live is a `UiViewStore`: on this device (`localViews`, in the table's state store),
 * or shared through the backend (`resourceViews`: records of an app-named resource, backend-contract
 * 2.3), so a link or a colleague sees the same view. A view read back is checked like an address:
 * only sortable / filterable fields, known operators, within the limits.
 */
import type { UiDataClient } from "../../data/client.ts";
import { readConditions, type UiConditionGroup } from "../../data/conditions.ts";
import type { UiGroup, UiId } from "../../data/types.ts";
import type { UiStateStore } from "../../dom/state-store.ts";
import type { UiColumnLayout } from "./table-columns.ts";
import type { UiSortKey } from "./table-model.ts";

/** What a view restores. */
export interface UiViewState {
  sort: UiSortKey[];
  q: string;
  filters: Record<string, string>;
  where?: UiConditionGroup;
  size: number;
  layout?: UiColumnLayout;
  group?: UiGroup;
}

export interface UiSavedView {
  id: UiId;
  name: string;
  state: UiViewState;
  /** Kept by the server: who may change it is the server's call. */
  version?: number;
  shared?: boolean;
}

export interface UiViewStore {
  list(table: string): Promise<UiSavedView[]>;
  /** Saves a new view, or replaces the one with the same name. */
  save(table: string, name: string, state: UiViewState): Promise<UiSavedView>;
  remove(table: string, view: UiSavedView): Promise<void>;
}

/** What a view may hold, from the table's columns. */
export interface UiViewRules {
  sortable: ReadonlySet<string>;
  filterable: ReadonlySet<string>;
  maxSize: number;
  /** The groupable columns, each with its grouping. */
  groupable?: ReadonlyMap<string, UiGroup>;
}

const text = (x: unknown): x is string => typeof x === "string";

/** A view's state read from outside, keeping only what the table allows; null when it is not one. */
export function readViewState(raw: unknown, rules: UiViewRules): UiViewState | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const sort = (Array.isArray(o["sort"]) ? o["sort"] : [])
    .filter((k): k is UiSortKey => !!k && typeof k === "object" && text((k as UiSortKey).field) && rules.sortable.has((k as UiSortKey).field))
    .map((k) => ({ field: k.field, desc: k.desc === true }));
  const filters: Record<string, string> = {};
  if (o["filters"] && typeof o["filters"] === "object") {
    for (const [f, v] of Object.entries(o["filters"] as Record<string, unknown>)) if (rules.filterable.has(f) && text(v) && v.trim()) filters[f] = v;
  }
  const where = o["where"] === undefined ? null : readConditions(o["where"], rules.filterable);
  const size = Number(o["size"]);
  const layout = o["layout"] && typeof o["layout"] === "object" ? (o["layout"] as UiColumnLayout) : undefined;
  const group = rules.groupable?.get(String((o["group"] as UiGroup | undefined)?.field));
  return {
    sort,
    q: text(o["q"]) ? o["q"] : "",
    filters,
    ...(where?.items.length ? { where } : {}),
    size: Number.isInteger(size) && size >= 1 && size <= rules.maxSize ? size : 0,
    ...(layout ? { layout } : {}),
    ...(group ? { group } : {}),
  };
}

/** Views kept on this device, under `key` in a state store (localStorage by default). */
export function localViews(store: UiStateStore, key: (table: string) => string): UiViewStore {
  const all = (table: string): UiSavedView[] => {
    const raw = store.get(key(table));
    return Array.isArray(raw) ? (raw as UiSavedView[]).filter((v) => v && text(v.name) && v.state) : [];
  };
  return {
    async list(table) {
      return all(table);
    },
    async save(table, name, state) {
      const rest = all(table).filter((v) => v.name !== name);
      const view: UiSavedView = { id: name, name, state };
      store.set(key(table), [...rest, view].sort((a, b) => a.name.localeCompare(b.name)));
      return view;
    },
    async remove(table, view) {
      store.set(key(table), all(table).filter((v) => v.name !== view.name));
    },
  };
}

/**
 * Views as records of `resource` on the backend: `{ id, version, table, name, state, shared }`.
 * Listing asks for this table's (`filter[table]=…`); which ones a person sees (their own and
 * shared ones) is the server's rule.
 */
export function resourceViews(client: UiDataClient, resource: string): UiViewStore {
  const list = async (table: string): Promise<UiSavedView[]> => {
    const page = await client.list(resource, { filter: { table }, sort: "name", size: 200, page: 1 });
    return page.items
      .filter((r) => text(r["name"]) && r["state"] && typeof r["state"] === "object")
      .map((r) => ({ id: r["id"] as UiId, name: r["name"] as string, state: r["state"] as UiViewState, ...(typeof r["version"] === "number" ? { version: r["version"] } : {}), ...(r["shared"] === true ? { shared: true } : {}) }));
  };
  return {
    list,
    async save(table, name, state) {
      const same = (await list(table)).find((v) => v.name === name);
      const saved = await client.save(resource, { ...(same ? { id: same.id, version: same.version ?? 0 } : {}), table, name, state });
      return { id: saved["id"] as UiId, name, state, ...(typeof saved["version"] === "number" ? { version: saved["version"] } : {}) };
    },
    async remove(_table, view) {
      await client.remove(resource, view.id, view.version ?? 0);
    },
  };
}

/** Whether `state` is what `view` holds (the view is the one in use). */
export function sameView(view: UiViewState, state: UiViewState): boolean {
  const norm = (s: UiViewState): string => JSON.stringify([s.sort, s.q.trim(), Object.entries(s.filters).filter(([, v]) => v.trim()).sort(), s.where ?? null, s.size, s.group?.field ?? null]);
  return norm(view) === norm(state);
}
