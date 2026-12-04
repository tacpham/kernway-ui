import assert from "node:assert/strict";
import { test } from "node:test";
import { readListParams, UiListParamError } from "../../src/data/list-params.ts";
import { listParams } from "../../src/data/rest-adapter.ts";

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
