import { test } from "node:test";
import assert from "node:assert/strict";
import { bucketOf } from "../../src/data/group.ts";
import { UiMemoryAdapter } from "../../src/data/memory-adapter.ts";
import { readListParams, UiListParamError } from "../../src/data/list-params.ts";
import { listParams } from "../../src/data/rest-adapter.ts";

test("group: date buckets, ISO weeks, time zones", () => {
  assert.equal(bucketOf("2026-03-10", "day"), "2026-03-10");
  assert.equal(bucketOf("2026-03-10", "month"), "2026-03");
  assert.equal(bucketOf("2026-08-01", "quarter"), "2026-Q3");
  assert.equal(bucketOf("2026-03-10T12:00:00Z", "year"), "2026");
  assert.equal(bucketOf("2027-01-01", "week"), "2026-W53", "a Friday: the week of the previous Thursday");
  assert.equal(bucketOf("2026-12-28", "week"), "2026-W53");
  assert.equal(bucketOf("2025-12-29", "week"), "2026-W01");
  assert.equal(bucketOf("2026-03-31T23:30:00Z", "month", "Asia/Ho_Chi_Minh"), "2026-04");
  assert.equal(bucketOf("2026-03-31T23:30:00Z", "month"), "2026-03");
  assert.equal(bucketOf(42, "month"), null);
});

test("group: the memory adapter totals each group, ordered by key", async () => {
  const db = new UiMemoryAdapter({
    orders: [
      { id: 1, region: "North", createdAt: "2026-01-05T10:00:00Z", total: 10 },
      { id: 2, region: "South", createdAt: "2026-01-20T10:00:00Z", total: 5 },
      { id: 3, region: "North", createdAt: "2026-02-02T10:00:00Z", total: 7 },
      { id: 4, region: null, createdAt: "2026-02-03T10:00:00Z", total: 1 },
    ],
  });
  const one = await db.list("orders", { group: [{ field: "createdAt", bucket: "month" }], aggregate: [{ field: "total", op: "sum" }, { field: "id", op: "count" }], limit: 0 });
  assert.deepEqual(one.groups, [
    { key: ["2026-01"], aggregates: { total: { sum: 15 }, id: { count: 2 } } },
    { key: ["2026-02"], aggregates: { total: { sum: 8 }, id: { count: 2 } } },
  ]);
  assert.equal(one.items.length, 0);
  const two = await db.list("orders", { group: [{ field: "region" }, { field: "createdAt", bucket: "month" }], aggregate: [{ field: "total", op: "sum" }], filter: { total: { gte: 2 } } });
  assert.deepEqual(two.groups!.map((g) => [g.key, g.aggregates["total"]!.sum]), [
    [["North", "2026-01"], 10],
    [["North", "2026-02"], 7],
    [["South", "2026-01"], 5],
  ]);
});

test("group: the parameters, both ways", () => {
  const p = listParams({ group: [{ field: "region" }, { field: "createdAt", bucket: "week" }], aggregate: [{ field: "total", op: "sum" }], tz: "Europe/Berlin", limit: 0 });
  assert.equal(p.get("group"), "region,createdAt:week");
  assert.equal(p.get("tz"), "Europe/Berlin");
  const q = readListParams(p);
  assert.deepEqual(q.group, [{ field: "region" }, { field: "createdAt", bucket: "week" }]);
  assert.equal(q.tz, "Europe/Berlin");
  assert.throws(() => readListParams(new URLSearchParams("group=a,b,c")), UiListParamError);
  assert.throws(() => readListParams(new URLSearchParams("group=createdAt:fortnight")), UiListParamError);
  assert.throws(() => readListParams(new URLSearchParams("tz=Mars/Base")), UiListParamError);
});
