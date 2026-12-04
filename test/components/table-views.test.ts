import assert from "node:assert/strict";
import { test } from "node:test";
import { localViews, readViewState, resourceViews, sameView, type UiViewState } from "../../src/components/table/table-views.ts";
import { UiDataClient } from "../../src/data/client.ts";
import { UiMemoryAdapter } from "../../src/data/memory-adapter.ts";
import type { UiStateStore } from "../../src/dom/state-store.ts";

const rules = { sortable: new Set(["code", "total"]), filterable: new Set(["code", "status"]), maxSize: 500 };
const paid: UiViewState = { sort: [{ field: "total", desc: true }], q: "", filters: { code: "A" }, where: { match: "any", items: [{ field: "status", op: "eq", value: "paid" }] }, size: 50 };

test("views: read back keeps only what the table allows", () => {
  const raw = { sort: [{ field: "total", desc: true }, { field: "secret", desc: false }], q: "lee", filters: { code: "A", secret: "x", status: " " }, where: { match: "all", items: [{ field: "secret", op: "eq", value: 1 }] }, size: 9999, layout: { hidden: [] } };
  assert.deepEqual(readViewState(raw, rules), { sort: [{ field: "total", desc: true }], q: "lee", filters: { code: "A" }, size: 0, layout: { hidden: [] } });
  assert.deepEqual(readViewState(paid, rules), paid);
  assert.equal(readViewState("nope", rules), null);
});

test("views on this device: saved by name (same name replaces), listed in order, removed", async () => {
  const kept = new Map<string, unknown>();
  const store: UiStateStore = { get: (k) => kept.get(k), set: (k, v) => void (v === undefined ? kept.delete(k) : kept.set(k, v)) };
  const views = localViews(store, (t) => `views:${t}`);
  await views.save("orders", "Paid", paid);
  await views.save("orders", "Big", { ...paid, where: undefined } as unknown as UiViewState);
  await views.save("orders", "Paid", { ...paid, size: 20 });
  const list = await views.list("orders");
  assert.deepEqual(list.map((v) => [v.name, v.state.size]), [["Big", 50], ["Paid", 20]]);
  await views.remove("orders", list[0]!);
  assert.deepEqual((await views.list("orders")).map((v) => v.name), ["Paid"]);
  assert.deepEqual(await views.list("other"), []);
});

test("views on the backend: records of a resource, per table, replaced by name", async () => {
  const db = new UiMemoryAdapter({ views: [] });
  const views = resourceViews(new UiDataClient(db), "views");
  await views.save("orders", "Paid", paid);
  await views.save("customers", "Paid", paid);
  const again = await views.save("orders", "Paid", { ...paid, q: "x" });
  const list = await views.list("orders");
  assert.equal(list.length, 1);
  assert.equal(list[0]!.state.q, "x");
  assert.equal(list[0]!.id, again.id);
  await views.remove("orders", list[0]!);
  assert.deepEqual(await views.list("orders"), []);
  assert.equal((await views.list("customers")).length, 1);
});

test("views: the one in use is the one whose query matches (blank texts aside)", () => {
  assert.ok(sameView(paid, { ...paid, filters: { code: "A", status: " " }, layout: { hidden: ["x"], order: [], widths: {}, pinned: {} } }));
  assert.ok(!sameView(paid, { ...paid, size: 20 }));
});

test("views: grouping is kept on a groupable column, with that column's bucket", () => {
  const groupable = new Map([["on", { field: "on", bucket: "month" as const }]]);
  assert.deepEqual(readViewState({ ...paid, group: { field: "on", bucket: "day" } }, { ...rules, groupable })?.group, { field: "on", bucket: "month" });
  assert.equal(readViewState({ ...paid, group: { field: "secret" } }, { ...rules, groupable })?.group, undefined);
  assert.ok(!sameView(paid, { ...paid, group: { field: "on" } }));
});
