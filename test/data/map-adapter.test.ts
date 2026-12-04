import { test } from "node:test";
import assert from "node:assert/strict";
import { mapAdapter } from "../../src/data/map-adapter.ts";
import { UiMemoryAdapter } from "../../src/data/memory-adapter.ts";
import type { UiFilter, UiRecord } from "../../src/data/types.ts";

// A backend that keeps times as epoch seconds; the UI works with ISO strings.
const iso = (s: unknown): string => new Date(Number(s) * 1000).toISOString();
const secs = (v: unknown): number => Date.parse(String(v)) / 1000;
const map = {
  read: (_: string, r: UiRecord): UiRecord => ({ ...r, at: iso(r["at"]) }),
  write: (_: string, r: UiRecord): UiRecord => ({ ...r, at: secs(r["at"]) }),
  filter: (_: string, f: UiFilter): UiFilter => {
    const at = f["at"] as Record<string, unknown> | undefined;
    return at ? { ...f, at: Object.fromEntries(Object.entries(at).map(([op, v]) => [op, secs(v)])) } : f;
  },
};

test("mapAdapter: reads, writes and filters in the backend's shape", async () => {
  const inner = new UiMemoryAdapter({ visits: [{ id: 1, at: 1_780_000_000 }, { id: 2, at: 1_790_000_000 }] });
  const adapter = mapAdapter(inner, map);

  const page = await adapter.list("visits", { filter: { at: { gte: "2026-06-01T00:00:00.000Z" } } });
  assert.deepEqual(page.items.map((r) => [r["id"], r["at"]]), [[2, iso(1_790_000_000)]], "the filter went to the backend as seconds");

  const one = await adapter.get("visits", 1);
  assert.equal(one["at"], iso(1_780_000_000));

  const made = await adapter.create("visits", { at: "2026-12-04T00:00:00.000Z" });
  assert.equal(made["at"], "2026-12-04T00:00:00.000Z", "comes back in the UI's shape");
  assert.equal((await inner.get("visits", made["id"] as number))["at"], secs("2026-12-04T00:00:00.000Z"), "kept as seconds");
});

test("mapAdapter: no map is the same adapter's data", async () => {
  const inner = new UiMemoryAdapter({ visits: [{ id: 1, at: 5 }] });
  assert.deepEqual((await mapAdapter(inner, {}).list("visits", {})).items, (await inner.list("visits", {})).items);
});

test("memory adapter: aggregates over every matching row, not the page", async () => {
  const db = new UiMemoryAdapter({ o: [{ id: 1, t: 10, s: "a" }, { id: 2, t: 20, s: "a" }, { id: 3, t: 5, s: "b" }, { id: 4, t: null, s: "a" }] });
  const page = await db.list("o", {
    page: 1,
    size: 1,
    filter: { s: "a" },
    aggregate: [{ field: "t", op: "sum" }, { field: "t", op: "avg" }, { field: "t", op: "count" }, { field: "t", op: "max" }],
  });
  assert.equal(page.items.length, 1);
  assert.deepEqual(page.aggregates, { t: { sum: 30, avg: 15, count: 2, max: 20 } });
  assert.equal((await db.list("o", {})).aggregates, undefined);
});
