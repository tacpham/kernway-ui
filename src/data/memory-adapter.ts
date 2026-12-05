/**
 * An adapter over records kept in memory: for tests, demos, prototypes and offline pages. It follows
 * the same rules as a real backend (backend-contract.md 2–3): filters and their operators, `q`, a
 * stable sort, paging, `fields`, versions with 409 on a stale write, 404 for a missing record.
 */
import { UiProblem } from "../core/problem.ts";
import { jsonEqual } from "../schema/condition.ts";
import type { UiActionResult, UiAdapter, UiAggregate, UiCallOptions, UiFilter, UiId, UiListQuery, UiPage, UiRecord, UiSelectionRequest } from "./types.ts";
import { groupRows } from "./group.ts";

export interface UiMemoryOptions {
  /** Milliseconds every call waits, to see loading states and cancellation. */
  latency?: number;
  /** Called on every request, as it would go over the wire (for request logs in demos and tests). */
  onRequest?: (call: { method: string; resource: string; id?: UiId; query?: UiListQuery; signal?: AbortSignal }) => void;
  /**
   * Bulk actions by name (`delete` is built in): the record after the action, or nothing to leave it;
   * a throw fails that row only.
   */
  actions?: Record<string, (record: UiRecord) => UiRecord | void>;
}

const copy = <T>(v: T): T => structuredClone(v);

function wait(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) return Promise.reject(signal.reason);
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => {
      clearTimeout(t);
      reject(signal.reason);
    }, { once: true });
  });
}

function compare(a: unknown, b: unknown): number {
  if (a === b) return 0;
  if (a === undefined || a === null) return 1;
  if (b === undefined || b === null) return -1;
  if (typeof a === "number" && typeof b === "number") return a - b;
  return String(a).localeCompare(String(b));
}

function matchOne(value: unknown, op: string, arg: unknown): boolean {
  const list = (x: unknown): unknown[] => (Array.isArray(x) ? x : String(x).split(","));
  switch (op) {
    case "eq":
      return jsonEqual(value, arg) || String(value) === String(arg);
    case "ne":
      return !(jsonEqual(value, arg) || String(value) === String(arg));
    case "in":
      return list(arg).some((x) => jsonEqual(value, x) || String(value) === String(x));
    case "null":
      return (value === undefined || value === null) === (arg === true || String(arg) === "true");
    case "contains":
      return String(value ?? "").toLowerCase().includes(String(arg).toLowerCase());
    case "lt":
      return compare(value, arg) < 0 && value !== undefined && value !== null;
    case "lte":
      return compare(value, arg) <= 0 && value !== undefined && value !== null;
    case "gt":
      return compare(value, arg) > 0 && value !== undefined && value !== null;
    case "gte":
      return compare(value, arg) >= 0 && value !== undefined && value !== null;
    default:
      throw new UiProblem(400, [], `unknown filter operator "${op}"`);
  }
}

export function matches(record: UiRecord, filter: UiFilter = {}): boolean {
  return Object.entries(filter).every(([field, cond]) => {
    if (field === "$or") return (cond as UiFilter[]).some((f) => matches(record, f));
    if (field === "$and") return (cond as UiFilter[]).every((f) => matches(record, f));
    const value = record[field];
    if (cond !== null && typeof cond === "object" && !Array.isArray(cond)) {
      return Object.entries(cond).every(([op, arg]) => matchOne(value, op, arg));
    }
    return matchOne(value, "eq", cond);
  });
}

export class UiMemoryAdapter implements UiAdapter {
  readonly #tables = new Map<string, UiRecord[]>();
  readonly #opts: UiMemoryOptions;
  #nextId = 1;

  constructor(data: Record<string, UiRecord[]> = {}, opts: UiMemoryOptions = {}) {
    this.#opts = opts;
    for (const [resource, rows] of Object.entries(data)) {
      this.#tables.set(resource, rows.map((r) => ({ version: 1, ...copy(r) })));
    }
  }

  #table(resource: string): UiRecord[] {
    let t = this.#tables.get(resource);
    if (!t) this.#tables.set(resource, (t = []));
    return t;
  }

  #find(resource: string, id: UiId): UiRecord {
    const r = this.#table(resource).find((x) => String(x["id"]) === String(id));
    if (!r) throw new UiProblem(404, [], `${resource}/${id} not found`);
    return r;
  }

  async list(resource: string, query: UiListQuery = {}, opts: UiCallOptions = {}): Promise<UiPage> {
    this.#opts.onRequest?.({ method: "GET", resource, query, ...(opts.signal ? { signal: opts.signal } : {}) });
    await wait(this.#opts.latency ?? 0, opts.signal);
    let rows = this.#matching(resource, query);
    const keys = (query.sort ?? "").split(",").filter(Boolean).map((k) => (k.startsWith("-") ? { f: k.slice(1), d: -1 } : { f: k, d: 1 }));
    rows = [...rows].sort((a, b) => {
      for (const { f, d } of keys) {
        const c = compare(a[f], b[f]);
        if (c !== 0) return c * d;
      }
      return compare(a["id"], b["id"]);
    });
    const total = rows.length;
    let page: UiPage;
    if (query.page !== undefined) {
      const size = Math.min(query.size ?? 20, 500);
      page = { items: rows.slice((query.page - 1) * size, query.page * size), total, page: query.page, size };
    } else {
      const offset = query.offset ?? 0;
      const limit = Math.min(query.limit ?? 50, 500);
      page = { items: rows.slice(offset, offset + limit), total };
    }
    if (query.aggregate?.length) page.aggregates = aggregates(rows, query.aggregate);
    if (query.group?.length) page.groups = groupRows(rows, query.group, query.aggregate ?? [], aggregates, query.tz);
    const fields = query.fields;
    page.items = page.items.map((r) => (fields ? Object.fromEntries(fields.filter((f) => f in r).map((f) => [f, copy(r[f])])) : copy(r)));
    return page;
  }

  #matching(resource: string, query: { q?: string; filter?: UiFilter }): UiRecord[] {
    const rows = this.#table(resource).filter((r) => matches(r, query.filter));
    const q = query.q?.toLowerCase();
    return q ? rows.filter((r) => Object.values(r).some((v) => typeof v === "string" && v.toLowerCase().includes(q))) : rows;
  }

  async action(resource: string, name: string, selection: UiSelectionRequest, opts: UiCallOptions = {}): Promise<UiActionResult> {
    this.#opts.onRequest?.({ method: "POST", resource, ...(opts.signal ? { signal: opts.signal } : {}) });
    await wait(this.#opts.latency ?? 0, opts.signal);
    const fn = this.#opts.actions?.[name];
    if (name !== "delete" && !fn) throw new UiProblem(404, [], `no action "${name}" on ${resource}`);
    const has = (ids: UiId[], r: UiRecord): boolean => ids.some((id) => String(id) === String(r["id"]));
    const picked = "ids" in selection ? this.#table(resource).filter((r) => has(selection.ids, r)) : this.#matching(resource, selection).filter((r) => !has(selection.except, r));
    const table = this.#table(resource);
    const out: UiActionResult = { done: 0, failed: [] };
    for (const r of picked) {
      try {
        if (fn) {
          const next = fn(copy(r));
          if (next) table[table.indexOf(r)] = { ...next, id: r["id"], version: Number(r["version"] ?? 0) + 1 };
        } else table.splice(table.indexOf(r), 1);
        out.done++;
      } catch (error) {
        out.failed!.push({ id: r["id"] as UiId, error: error instanceof Error ? error.message : error });
      }
    }
    return out;
  }

  async get(resource: string, id: UiId, opts: UiCallOptions = {}): Promise<UiRecord> {
    this.#opts.onRequest?.({ method: "GET", resource, id, ...(opts.signal ? { signal: opts.signal } : {}) });
    await wait(this.#opts.latency ?? 0, opts.signal);
    return copy(this.#find(resource, id));
  }

  async create(resource: string, data: UiRecord): Promise<UiRecord> {
    this.#opts.onRequest?.({ method: "POST", resource });
    await wait(this.#opts.latency ?? 0);
    const table = this.#table(resource);
    let id = data["id"] as UiId | undefined;
    while (id === undefined || table.some((r) => String(r["id"]) === String(id))) id = this.#nextId++;
    const record = { ...copy(data), id, version: 1 };
    table.push(record);
    return copy(record);
  }

  async update(resource: string, id: UiId, data: UiRecord, version: number): Promise<UiRecord> {
    this.#opts.onRequest?.({ method: "PUT", resource, id });
    await wait(this.#opts.latency ?? 0);
    const current = this.#find(resource, id);
    if (current["version"] !== version) throw new UiProblem(409, [], `${resource}/${id} was changed by someone else`);
    const next = { ...copy(data), id: current["id"], version: version + 1 };
    const table = this.#table(resource);
    table[table.indexOf(current)] = next;
    return copy(next);
  }

  async remove(resource: string, id: UiId, version: number): Promise<void> {
    this.#opts.onRequest?.({ method: "DELETE", resource, id });
    await wait(this.#opts.latency ?? 0);
    const current = this.#find(resource, id);
    if (current["version"] !== version) throw new UiProblem(409, [], `${resource}/${id} was changed by someone else`);
    const table = this.#table(resource);
    table.splice(table.indexOf(current), 1);
  }
}

/** The totals of `rows` (all those matching the filter): numbers only; `count` counts filled values. */
export function aggregates(rows: readonly UiRecord[], asked: readonly UiAggregate[]): NonNullable<UiPage["aggregates"]> {
  const out: NonNullable<UiPage["aggregates"]> = {};
  for (const { field, op } of asked) {
    const values = rows.map((r) => r[field]).filter((v): v is number => typeof v === "number");
    const filled = rows.filter((r) => r[field] !== undefined && r[field] !== null && r[field] !== "").length;
    const sum = values.reduce((a, b) => a + b, 0);
    const v =
      op === "count" ? filled
      : op === "sum" ? sum
      : !values.length ? undefined
      : op === "avg" ? sum / values.length
      : op === "min" ? Math.min(...values)
      : Math.max(...values);
    if (v !== undefined) (out[field] ??= {})[op] = v;
  }
  return out;
}
