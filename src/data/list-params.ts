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
import type { UiAggregateOp, UiFilter, UiGroupBucket, UiListQuery } from "./types.ts";

const OPS: readonly string[] = ["sum", "avg", "min", "max", "count"];
const BUCKETS: readonly string[] = ["day", "week", "month", "quarter", "year"];

export interface UiServerListQuery extends UiListQuery {
  /** Present (maybe empty) when the client pages by cursor. */
  cursor?: string;
}

export class UiListParamError extends Error {}

const FILTER = /^filter\[([^\]]+)\](?:\[([a-z]+)\])?$/;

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
  const filter: Record<string, unknown> = {};
  for (const [key, value] of p) {
    const m = FILTER.exec(key);
    if (!m) continue;
    const field = m[1] as string;
    const op = m[2];
    if (!op) filter[field] = value;
    else {
      const own = filter[field];
      const ops = own !== null && typeof own === "object" ? (own as Record<string, unknown>) : own === undefined ? {} : { eq: own };
      ops[op] = value;
      filter[field] = ops;
    }
  }
  if (Object.keys(filter).length) q.filter = filter as UiFilter;
  return q;
}
