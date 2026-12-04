import { test } from "node:test";
import assert from "node:assert/strict";
import { groupable, readTableUrl, writeTableUrl } from "../../src/components/table/table-url.ts";

const rules = { size: 10, sortable: new Set(["code", "total"]), filterable: new Set(["code", "status"]) };
const empty = { page: 1, size: 10, sort: [], q: "", filters: {} };

test("table url: written without defaults, read back the same (T2)", () => {
  const state = { page: 3, size: 50, sort: [{ field: "total", desc: true }, { field: "code", desc: false }], q: " lee ", filters: { status: "paid", code: "" } };
  const search = writeTableUrl("?theme=dark", "", state, 10);
  assert.equal(search, "?theme=dark&page=3&size=50&sort=-total%2Ccode&q=lee&f.status=paid");
  assert.deepEqual(readTableUrl(search, "", rules), { ...state, q: "lee", filters: { status: "paid" } });
  assert.equal(writeTableUrl(search, "", empty, 10), "?theme=dark", "back to defaults: the table's keys go, others stay");
  assert.equal(writeTableUrl("", "", empty, 10), "");
});

test("table url: a prefix keeps two tables apart", () => {
  const search = writeTableUrl("?page=2", "orders", { ...empty, page: 4, filters: { code: "ORD" } }, 10);
  assert.equal(search, "?page=2&orders.page=4&orders.f.code=ORD");
  assert.equal(readTableUrl(search, "orders", rules).page, 4);
  assert.equal(readTableUrl(search, "", rules).page, 2);
  assert.deepEqual(readTableUrl(search, "", rules).filters, {});
});

test("table url: a hand-edited link asks no more than the schema allows", () => {
  const s = readTableUrl("?page=-2&size=100000&sort=secret,-total,total&f.password=x&f.code=%20", "", rules);
  assert.deepEqual(s, { page: 1, size: 10, sort: [{ field: "total", desc: true }], q: "", filters: {} });
  assert.equal(readTableUrl("?page=1.5&size=abc", "", rules).page, 1);
});

test("table url: built conditions go in as JSON and come back only on filterable fields", () => {
  const where = { match: "any" as const, items: [{ field: "status", op: "eq" as const, value: "paid" }, { field: "total", op: "gte" as const, value: 100 }] };
  const search = writeTableUrl("", "", { page: 1, size: 20, sort: [], q: "", filters: {}, where }, 20);
  const rules = { size: 20, sortable: new Set<string>(), filterable: new Set(["status", "total"]) };
  assert.deepEqual(readTableUrl(search, "", rules).where, where);
  assert.equal(readTableUrl(search, "", { ...rules, filterable: new Set(["status"]) }).where, undefined);
  assert.equal(readTableUrl("?where=%7Bbroken", "", rules).where, undefined);
  assert.equal(writeTableUrl("", "", { page: 1, size: 20, sort: [], q: "", filters: {}, where: { match: "all", items: [] } }, 20), "");
});

test("table url: grouping goes in by field, its bucket comes from the column", () => {
  const cols = [{ field: "status", "x-ui-groupable": true as const }, { field: "on", "x-ui-groupable": "month" as const }, { field: "code" }];
  const groups = groupable(cols);
  const rules = { size: 20, sortable: new Set<string>(), filterable: new Set<string>(), groupable: groups };
  const search = writeTableUrl("", "", { page: 1, size: 20, sort: [], q: "", filters: {}, group: { field: "on", bucket: "month" } }, 20);
  assert.equal(search, "?group=on");
  assert.deepEqual(readTableUrl(search, "", rules).group, { field: "on", bucket: "month" });
  assert.equal(readTableUrl("?group=code", "", rules).group, undefined);
});
