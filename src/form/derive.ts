/**
 * Values the form writes by itself (components.md 3.2):
 *
 * - `"x-ui-compute": { "fn": "lineTotal", "deps": ["/lines/*\/qty", "/lines/*\/price"] }`: the value is
 *   `registry.computes.lineTotal(qty, price)`, written again whenever the draft changes; the field
 *   is read-only.
 * - `"x-ui-default": { "$field": "/billingAddress" }`: the value follows another field's until it is
 *   edited by hand (or holds something other than that field's last value).
 *
 * In a pointer, `*` is "the same row": in `/lines/3/total`, `/lines/*\/qty` is `/lines/3/qty`.
 */
import { deref } from "../schema/at.ts";
import { jsonEqual } from "../schema/condition.ts";
import { escapeToken, getAt, parsePointer, setAt } from "../schema/pointer.ts";
import type { UiRegistry, UiSchema } from "../schema/types.ts";

interface UiDerived {
  /** Tokens of the field, `*` for any row. */
  at: string[];
  compute?: { fn: string; deps: string[] };
  from?: string;
}

/** The fields of `schema` the form writes by itself. */
export function derivedFields(schema: UiSchema): UiDerived[] {
  const out: UiDerived[] = [];
  const walk = (s: UiSchema | undefined, at: string[]): void => {
    s = deref(schema, s);
    if (!s || at.length > 12) return;
    const c = s["x-ui-compute"] as { fn?: unknown; deps?: unknown } | undefined;
    const d = s["x-ui-default"] as { $field?: unknown } | undefined;
    const f: UiDerived = { at };
    if (c && typeof c.fn === "string") f.compute = { fn: c.fn, deps: Array.isArray(c.deps) ? c.deps.map(String) : [] };
    if (d && typeof d.$field === "string") f.from = d.$field;
    if (f.compute || f.from) out.push(f);
    for (const [k, p] of Object.entries(s.properties ?? {})) walk(p, [...at, k]);
    if (s.items) walk(s.items, [...at, "*"]);
  };
  walk(schema, []);
  return out;
}

/** The concrete paths of a field in `data`: one per row for each `*`, with the rows' indexes. */
function paths(data: unknown, at: string[]): { path: string; rows: string[] }[] {
  let found = [{ path: "", rows: [] as string[] }];
  for (const t of at) {
    if (t !== "*") {
      found = found.map((f) => ({ path: `${f.path}/${escapeToken(t)}`, rows: f.rows }));
      continue;
    }
    found = found.flatMap((f) => {
      const v = getAt(data, f.path);
      return Array.isArray(v) ? v.map((_, i) => ({ path: `${f.path}/${i}`, rows: [...f.rows, String(i)] })) : [];
    });
  }
  return found;
}

/** A pointer's `*` replaced by the field's rows, in order. */
function inRow(pointer: string, rows: string[]): string {
  let i = 0;
  return `${parsePointer(pointer).map((t) => (t === "*" ? (rows[i++] ?? t) : t)).map((t) => `/${escapeToken(t)}`).join("")}`;
}

const blank = (v: unknown): boolean => v === undefined || v === null || v === "";

/**
 * `next` with every derived field written. `prev` is the draft before the change (a default follows
 * its source while the field holds the source's old value); `byHand(path)` is true for a field the
 * person edited, which a default leaves alone.
 */
export function derive(fields: readonly UiDerived[], registry: UiRegistry, prev: unknown, next: unknown, byHand: (path: string) => boolean): unknown {
  // Again while something changes (a total over line totals declared before the lines), at most 4 times.
  for (let pass = 0; pass < 4; pass++) {
    const before = next;
    next = once(fields, registry, prev, next, byHand);
    if (next === before) break;
  }
  return next;
}

function once(fields: readonly UiDerived[], registry: UiRegistry, prev: unknown, next: unknown, byHand: (path: string) => boolean): unknown {
  for (const f of fields) {
    for (const { path, rows } of paths(next, f.at)) {
      const cur = getAt(next, path);
      if (f.compute) {
        const fn = registry.computes?.[f.compute.fn];
        if (!fn) continue;
        const value = fn(...f.compute.deps.map((d) => getAt(next, inRow(d, rows))));
        if (!jsonEqual(cur, value)) next = setAt(next, path, value);
      } else if (f.from && !byHand(path)) {
        const src = inRow(f.from, rows);
        const value = getAt(next, src);
        if (!jsonEqual(cur, value) && (blank(cur) || jsonEqual(cur, getAt(prev, src)))) next = setAt(next, path, structuredClone(value));
      }
    }
  }
  return next;
}
