import assert from "node:assert/strict";
import { test } from "node:test";
import { effect } from "../../src/core/signal.ts";
import { parseSort, queryFilter, rangeOf, rangeText, registerQuery, UiQueryStore, watchQuery } from "../../src/data/query-store.ts";

test("query store: patch goes back to page 1, a page change keeps it, same state changes nothing", () => {
  const s = new UiQueryStore("orders", "orders", { sort: parseSort("-createdAt") });
  let runs = 0;
  const stop = effect(() => {
    s.state.value;
    runs++;
  });
  s.patch({ page: 3 });
  assert.equal(s.state.peek().page, 3);
  s.patch({ q: "lamp" });
  assert.deepEqual(s.state.peek(), { page: 1, size: 20, sort: [{ field: "createdAt", desc: true }], q: "lamp", filters: {} });
  const before = runs;
  s.patch({ q: "lamp" });
  assert.equal(runs, before);
  stop();
});

test("query registry: a watcher gets the store when it comes, null when it goes", () => {
  const seen: (string | null)[] = [];
  const stop = watchQuery("late", (st) => seen.push(st ? st.resource : null));
  const a = new UiQueryStore("late", "customers");
  const drop = registerQuery(a);
  const b = new UiQueryStore("late", "orders");
  const dropB = registerQuery(b);
  drop(); // a was replaced: no effect
  dropB();
  assert.deepEqual(seen, [null, "customers", "orders", null]);
  stop();
});

test("parse sort", () => {
  assert.deepEqual(parseSort("-total, name"), [{ field: "total", desc: true }, { field: "name", desc: false }]);
  assert.deepEqual(parseSort(null), []);
});

test("a range filter text: half-open [from,to), either end may be left out; read back", () => {
  const filters = { at: rangeText("2026-12-01T00:00:00.000Z", "2026-12-06T00:00:00.000Z"), day: rangeText("2026-12-01"), open: rangeText(), name: "ann" };
  assert.deepEqual(queryFilter({ filters }), {
    at: { gte: "2026-12-01T00:00:00.000Z", lt: "2026-12-06T00:00:00.000Z" },
    day: { gte: "2026-12-01" },
    name: { contains: "ann" },
  });
  assert.deepEqual(rangeOf(filters.at), { from: "2026-12-01T00:00:00.000Z", to: "2026-12-06T00:00:00.000Z" });
  assert.deepEqual(rangeOf("[,2026-12-06)"), { to: "2026-12-06" });
  assert.equal(rangeOf("2026-12-01"), null);
});
