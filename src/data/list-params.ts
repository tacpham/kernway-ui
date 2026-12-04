/**
 * The server side of the list parameters (backend-contract.md 2): reads a query string written by
 * `listParams` (or by hand) back into a list query. For a JS backend, and the mock server.
 *
 *   const q = readListParams(new URL(req.url, "http://x").searchParams);
 *   // { page: 1, size: 20, sort: "-createdAt", filter: { status: "active", qty: { gte: "0" } }, … }
 *
 * Values stay strings (the server knows each field's type); `in` lists stay comma-joined, as the
 * contract writes them. Numbers that are not numbers throw a `UiListParamError`.
 */
import { UI_FILTER_CONDITIONS, UI_FILTER_DEPTH, type UiAggregateOp, type UiFilter, type UiGroupBucket, type UiListQuery } from "./types.ts";

const OPS: readonly string[] = ["sum", "avg", "min", "max", "count"];
const BUCKETS: readonly string[] = ["day", "week", "month", "quarter", "year"];

export interface UiServerListQuery extends UiListQuery {
  /** Present (maybe empty) when the client pages by cursor. */
  cursor?: string;
}

export class UiListParamError extends Error {}

const OPERATORS: readonly string[] = ["eq", "ne", "lt", "lte", "gt", "gte", "in", "contains", "null"];

/**
 * `filter[…]` keys back into a filter: `[field]` or `[field][op]`, inside any number of
 * `[$or][i]` / `[$and][i]` groups (at most UI_FILTER_DEPTH deep, UI_FILTER_CONDITIONS in all).
 */
function readFilter(p: URLSearchParams): UiFilter | undefined {
  const root: Record<string, unknown> = {};
  let count = 0;
  for (const [key, value] of p) {
    if (!key.startsWith("filter[")) continue;
    const parts = [...key.slice(6).matchAll(/\[([^\]]*)\]/g)].map((m) => m[1]!);
    if (parts.join("").length + parts.length * 2 !== key.length - 6) throw new UiListParamError(`bad filter key "${key}"`);
    let node = root;
    let depth = 0;
    let i = 0;
    while (parts[i] === "$or" || parts[i] === "$and") {
      const group = parts[i]!;
      const index = Number(parts[i + 1]);
      if (!Number.isInteger(index) || index < 0 || index > UI_FILTER_CONDITIONS) throw new UiListParamError(`"${key}": ${group} needs an index`);
      if (++depth > UI_FILTER_DEPTH) throw new UiListParamError(`"${key}": groups nest at most ${UI_FILTER_DEPTH} deep`);
      const list = (node[group] ??= []) as Record<string, unknown>[];
      node = list[index] ??= {};
      i += 2;
    }
    const field = parts[i];
    const op = parts[i + 1];
    if (!field || parts.length > i + 2 || field.startsWith("$")) throw new UiListParamError(`bad filter key "${key}"`);
    if (op !== undefined && !OPERATORS.includes(op)) throw new UiListParamError(`"${key}": unknown operator "${op}"`);
    if (++count > UI_FILTER_CONDITIONS) throw new UiListParamError(`a filter holds at most ${UI_FILTER_CONDITIONS} conditions`);
    if (op === undefined) node[field] = value;
    else {
      const own = node[field];
      const ops = own !== null && typeof own === "object" ? (own as Record<string, unknown>) : own === undefined ? {} : { eq: own };
      ops[op] = value;
      node[field] = ops;
    }
  }
  // Indexes with gaps (filter[$or][0], filter[$or][2]) close up.
  const tidy = (f: Record<string, unknown>): void => {
    for (const g of ["$or", "$and"]) {
      if (!f[g]) continue;
      const list = (f[g] as (Record<string, unknown> | undefined)[]).filter((x): x is Record<string, unknown> => x !== undefined);
      list.forEach(tidy);
      f[g] = list;
    }
  };
  tidy(root);
  return Object.keys(root).length ? (root as UiFilter) : undefined;
}

export function readListParams(p: URLSearchParams): UiServerListQuery {
  const q: UiServerListQuery = {};
  const num = (name: "page" | "size" | "offset" | "limit"): void => {
    const v = p.get(name);
    if (v === null || v === "") return;
    const n = Number(v);
    if (!Number.isInteger(n) || n < (name === "page" || name === "size" ? 1 : 0)) throw new UiListParamError(`"${name}" must be a whole number, got "${v}"`);
    q[name] = n;
  };
  num("page");
  num("size");
  num("offset");
  num("limit");
  const text = (name: "sort" | "q"): void => {
    const v = p.get(name);
    if (v) q[name] = v;
  };
  text("sort");
  text("q");
  const fields = p.get("fields");
  if (fields) q.fields = fields.split(",").map((f) => f.trim()).filter(Boolean);
  if (p.has("cursor")) q.cursor = p.get("cursor") ?? "";
  const aggregate = p.get("aggregate");
  if (aggregate) {
    q.aggregate = aggregate.split(",").map((a) => {
      const [field, op] = a.split(":");
      if (!field || !op || !OPS.includes(op)) throw new UiListParamError(`"aggregate" takes field:op pairs (op: ${OPS.join(", ")}), got "${a}"`);
      return { field, op: op as UiAggregateOp };
    });
  }
  const group = p.get("group");
  if (group) {
    q.group = group.split(",").map((g) => {
      const [field, bucket] = g.split(":");
      if (!field || (bucket !== undefined && !BUCKETS.includes(bucket))) throw new UiListParamError(`"group" takes field or field:bucket (bucket: ${BUCKETS.join(", ")}), got "${g}"`);
      return bucket ? { field, bucket: bucket as UiGroupBucket } : { field };
    });
    if (q.group.length > 2) throw new UiListParamError(`"group" takes at most two fields, got ${q.group.length}`);
  }
  const tz = p.get("tz");
  if (tz) {
    try {
      new Intl.DateTimeFormat("en", { timeZone: tz });
    } catch {
      throw new UiListParamError(`"tz" is an IANA time zone, got "${tz}"`);
    }
    q.tz = tz;
  }
  const filter = readFilter(p);
  if (filter) q.filter = filter;
  return q;
}

/** Every field a filter names, inside its groups too (to check them against what may be filtered). */
export function filterFields(filter: UiFilter = {}): string[] {
  return Object.entries(filter).flatMap(([k, v]) => (k === "$or" || k === "$and" ? (v as UiFilter[]).flatMap(filterFields) : [k]));
}

/** A copy of `filter` with each condition's value(s) passed through `fn(field, value)` (text to numbers, say). */
export function mapFilter(filter: UiFilter, fn: (field: string, value: unknown) => unknown): UiFilter {
  return Object.fromEntries(
    Object.entries(filter).map(([k, c]) => {
      if (k === "$or" || k === "$and") return [k, (c as UiFilter[]).map((f) => mapFilter(f, fn))];
      return [k, c !== null && typeof c === "object" && !Array.isArray(c) ? Object.fromEntries(Object.entries(c).map(([op, v]) => [op, fn(k, v)])) : fn(k, c)];
    }),
  ) as UiFilter;
}
