import assert from "node:assert/strict";
import { test } from "node:test";
import { conditionKind, conditionOps, conditionsFit, conditionsToFilter, parseList, readConditions, type UiConditionGroup } from "../../src/data/conditions.ts";
import { matches } from "../../src/data/memory-adapter.ts";

test("conditions: to the contract's filter; incomplete ones and empty groups dropped", () => {
  const g: UiConditionGroup = {
    match: "all",
    items: [
      { field: "status", op: "eq", value: "new" },
      { match: "any", items: [{ field: "total", op: "gte", value: 100 }, { field: "vip", op: "eq", value: true }, { field: "city", op: "contains", value: "" }] },
      { field: "note", op: "empty" },
      { match: "any", items: [] },
    ],
  };
  assert.deepEqual(conditionsToFilter(g), { $and: [{ status: "new" }, { $or: [{ total: { gte: 100 } }, { vip: true }] }, { note: { null: true } }] });
  assert.deepEqual(conditionsToFilter({ match: "any", items: [{ field: "a", op: "filled" }] }), { a: { null: false } });
  assert.equal(conditionsToFilter({ match: "all", items: [{ field: "a", op: "eq" }] }), null);
  const rows = [{ id: 1, status: "new", total: 50, vip: true }, { id: 2, status: "new", total: 150, vip: false, note: "x" }, { id: 3, status: "new", total: 20, vip: false }];
  assert.deepEqual(rows.filter((r) => matches(r, conditionsToFilter(g)!)).map((r) => r.id), [1]);
});

test("conditions: kinds and operators from the schema; lists", () => {
  assert.equal(conditionKind({ type: "integer" }), "number");
  assert.equal(conditionKind({ enum: ["a"] }), "choice");
  assert.equal(conditionKind({ type: "string", format: "date-time" }), "datetime");
  assert.equal(conditionOps("text")[0], "contains");
  assert.ok(!conditionOps("boolean").includes("gt"));
  assert.deepEqual(parseList("1, 2,x,", "number"), [1, 2, "x"]);
});

test("conditions: read from outside only when well formed, allowed and within limits", () => {
  const allowed = new Set(["a", "b"]);
  const ok = { match: "any", items: [{ field: "a", op: "eq", value: 1 }, { match: "all", items: [{ field: "b", op: "empty" }] }] };
  assert.deepEqual(readConditions(ok, allowed), ok);
  assert.equal(readConditions({ match: "any", items: [{ field: "secret", op: "eq", value: 1 }] }, allowed), null);
  assert.equal(readConditions({ match: "some", items: [] }, allowed), null);
  assert.equal(readConditions({ match: "all", items: [{ field: "a", op: "like", value: 1 }] }, allowed), null);
  assert.equal(readConditions({ match: "all", items: [{ field: "a", op: "eq", value: { x: 1 } }] }, allowed), null);
  const deep = { match: "all", items: [{ match: "all", items: [{ match: "all", items: [{ match: "all", items: [{ field: "a", op: "filled" }] }] }] }] };
  assert.equal(readConditions(deep, allowed), null);
  assert.ok(!conditionsFit({ match: "all", items: Array.from({ length: 51 }, () => ({ field: "a", op: "filled" as const })) }));
});
