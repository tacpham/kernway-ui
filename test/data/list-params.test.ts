import assert from "node:assert/strict";
import { test } from "node:test";
import { readListParams, UiListParamError } from "../../src/data/list-params.ts";
import { listParams } from "../../src/data/rest-adapter.ts";
import { matches } from "../../src/data/memory-adapter.ts";

test("list params: what the client writes, the server reads back", () => {
  const sent = { page: 2, size: 20, sort: "-createdAt,code", q: "an", fields: ["id", "label"], filter: { status: "active", qty: { gte: 0, lt: 10 }, id: { in: [5, 9] } } };
  const back = readListParams(listParams(sent));
  assert.deepEqual(back, { page: 2, size: 20, sort: "-createdAt,code", q: "an", fields: ["id", "label"], filter: { status: "active", qty: { gte: "0", lt: "10" }, id: { in: "5,9" } } });
});

test("list params: cursor, aggregate, bad numbers", () => {
  assert.deepEqual(readListParams(new URLSearchParams("limit=2&cursor=")), { limit: 2, cursor: "" });
  assert.deepEqual(readListParams(new URLSearchParams("aggregate=qty:sum,total:avg")).aggregate, [
    { field: "qty", op: "sum" },
    { field: "total", op: "avg" },
  ]);
  assert.throws(() => readListParams(new URLSearchParams("page=0")), UiListParamError);
  assert.throws(() => readListParams(new URLSearchParams("limit=x")), UiListParamError);
  assert.throws(() => readListParams(new URLSearchParams("aggregate=qty")), UiListParamError);
});

test("list params: aggregate round trip, unknown ops refused", () => {
  const p = listParams({ page: 1, aggregate: [{ field: "total", op: "sum" }, { field: "qty", op: "avg" }] });
  assert.equal(p.get("aggregate"), "total:sum,qty:avg");
  assert.deepEqual(readListParams(p).aggregate, [{ field: "total", op: "sum" }, { field: "qty", op: "avg" }]);
  assert.throws(() => readListParams(new URLSearchParams("aggregate=qty:median")), UiListParamError);
});

test("list params: $or / $and groups go out by index and come back the same; limits hold", () => {
  const filter = { status: "new", $or: [{ total: { gte: 100 } }, { vip: "true", $and: [{ city: "Lyon" }, { name: { contains: "an" } }] }] };
  const p = listParams({ filter });
  assert.equal(decodeURIComponent(p.toString()), "filter[status]=new&filter[$or][0][total][gte]=100&filter[$or][1][vip]=true&filter[$or][1][$and][0][city]=Lyon&filter[$or][1][$and][1][name][contains]=an");
  assert.deepEqual(readListParams(p).filter, { status: "new", $or: [{ total: { gte: "100" } }, { vip: "true", $and: [{ city: "Lyon" }, { name: { contains: "an" } }] }] });
  assert.throws(() => readListParams(new URLSearchParams("filter[$or][x][a]=1")), UiListParamError);
  assert.throws(() => readListParams(new URLSearchParams("filter[a][like]=1")), UiListParamError);
  assert.throws(() => readListParams(new URLSearchParams("filter[$or][0][$or][0][$or][0][$or][0][a]=1")), UiListParamError);
  assert.deepEqual(readListParams(new URLSearchParams("filter[$or][0][a]=1&filter[$or][5][b]=2")).filter, { $or: [{ a: "1" }, { b: "2" }] });
});

test("memory adapter: $or / $and match", () => {
  const rows = [{ id: 1, status: "new", total: 50, vip: true }, { id: 2, status: "new", total: 150, vip: false }, { id: 3, status: "paid", total: 500, vip: true }];
  const f = { status: "new", $or: [{ total: { gte: 100 } }, { vip: true }] };
  assert.deepEqual(rows.filter((r) => matches(r, f)).map((r) => r.id), [1, 2]);
  assert.deepEqual(rows.filter((r) => matches(r, { $and: [{ vip: true }, { total: { gt: 100 } }] })).map((r) => r.id), [3]);
});
