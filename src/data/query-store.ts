/**
 * Shared query state (architecture.md 4.4): a named store several components read and change, so a
 * filter bar, a table, a chart and an export button follow one query with no wiring code. It holds
 * only the query (search, filters, sort, page, selection); the rows live in the data client, which
 * shares identical reads, so two components on one query make one request.
 *
 * DOM-free: `<ui-query>` creates a store and registers it by name; components find it with
 * `watchQuery(name, use)`, which also waits for a store that is not there yet.
 */
import { signal, type UiSignal } from "../core/signal.ts";
import type { UiFilter, UiGroup, UiId } from "./types.ts";
import { conditionsToFilter, type UiConditionGroup } from "./conditions.ts";

export interface UiSortKey {
  field: string;
  desc: boolean;
}

export interface UiQueryState {
  page: number;
  size: number;
  sort: UiSortKey[];
  q: string;
  /** Text typed per field, turned into the contract's filter by its reader. */
  filters: Record<string, string>;
  /** Conditions the user built (all / any groups), on top of the per-field texts. */
  where?: UiConditionGroup;
  /** Rows shown in groups by this field (a table's group by), each with its subtotals. */
  group?: UiGroup;
}

/**
 * The contract's filter for a query: each field's text as `contains`, and the built conditions
 * beside them (all of it must hold). Every reader of a shared query sends the same filter.
 */
const RANGE = /^\[([^,]*),([^,]*)\)$/;

/** A half-open range's filter text, "[from,to)" (either end may be left out). */
export const rangeText = (from?: string, to?: string): string => `[${from ?? ""},${to ?? ""})`;

/** The ends of a range's filter text, or null when the text is not one. */
export function rangeOf(text: string | undefined): { from?: string; to?: string } | null {
  const m = RANGE.exec(text?.trim() ?? "");
  return m ? { ...(m[1] ? { from: m[1] } : {}), ...(m[2] ? { to: m[2] } : {}) } : null;
}

function exact(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
}

export function queryFilter(state: Pick<UiQueryState, "filters" | "where"> | null | undefined): UiFilter {
  const out: UiFilter = {};
  for (const [field, text] of Object.entries(state?.filters ?? {})) {
    const s = text.trim();
    // "=<json>": an exact value (a quick filter's pick), sent as filter[field]=value.
    if (s.startsWith("=")) out[field] = exact(s.slice(1));
    // "[from,to)": a half-open range (a report's period), sent as gte / lt; an end may be empty.
    else if (RANGE.test(s)) {
      const [, from, to] = RANGE.exec(s)!;
      if (from || to) out[field] = { ...(from ? { gte: from } : {}), ...(to ? { lt: to } : {}) };
    }
    else if (s) out[field] = { contains: s };
  }
  const built = state?.where ? conditionsToFilter(state.where) : null;
  if (!built) return out;
  // A built filter on plain fields could clash with a text one on the same field: keep both by
  // putting the built one in a group of its own.
  return Object.keys(built).some((k) => k in out) ? { ...out, $and: [built] } : { ...out, ...built };
}

/** "-createdAt,name" → sort keys. */
export function parseSort(text: string | null | undefined): UiSortKey[] {
  return (text ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => (s.startsWith("-") ? { field: s.slice(1), desc: true } : { field: s, desc: false }));
}

const same = (a: UiQueryState, b: UiQueryState): boolean => JSON.stringify(a) === JSON.stringify(b);

export class UiQueryStore {
  readonly name: string;
  readonly resource: string;
  readonly state: UiSignal<UiQueryState>;
  /** Ids of the selected records (what a bulk action or an export of the selection uses). */
  readonly selected: UiSignal<readonly UiId[]> = signal([]);

  constructor(name: string, resource: string, initial: Partial<UiQueryState> = {}) {
    this.name = name;
    this.resource = resource;
    this.state = signal({ page: 1, size: 20, sort: [], q: "", filters: {}, ...initial });
  }

  /** Changes part of the query; anything but a page change goes back to page 1. Same state: no change. */
  patch(change: Partial<UiQueryState>): void {
    const next = { ...this.state.peek(), ...change };
    if (!("page" in change)) next.page = 1;
    this.set(next);
  }

  /** Replaces the query, unless it is the same (readers do not reload for nothing). */
  set(next: UiQueryState): void {
    if (!same(next, this.state.peek())) this.state.value = next;
  }
}

type Use = (store: UiQueryStore | null) => void;
const stores = new Map<string, UiQueryStore>();
const watchers = new Map<string, Set<Use>>();

/** The stores registered now (for ui-devtools). */
export function queryStores(): UiQueryStore[] {
  return [...stores.values()];
}

/** Makes `store` the one named `store.name` (replacing any other) and tells its watchers. */
export function registerQuery(store: UiQueryStore): () => void {
  stores.set(store.name, store);
  watchers.get(store.name)?.forEach((use) => use(store));
  return () => {
    if (stores.get(store.name) !== store) return;
    stores.delete(store.name);
    watchers.get(store.name)?.forEach((use) => use(null));
  };
}

/** The store named `name` now (or null), and again whenever it comes or goes; returns a stop function. */
export function watchQuery(name: string, use: Use): () => void {
  let set = watchers.get(name);
  if (!set) watchers.set(name, (set = new Set()));
  set.add(use);
  use(stores.get(name) ?? null);
  return () => {
    set.delete(use);
    if (set.size === 0) watchers.delete(name);
  };
}
