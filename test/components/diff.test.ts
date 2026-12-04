import { test } from "node:test";
import assert from "node:assert/strict";
import { diffRecords, diffText, flatten } from "../../src/components/diff/diff.ts";

test("diff: records field by field, nested and listed", () => {
  assert.deepEqual([...flatten({ a: 1, b: { c: [1, 2] }, d: [{ e: 1 }], f: {} }).keys()], ["/a", "/b/c", "/d/0/e", "/f"]);
  const changes = diffRecords({ name: "Ann", total: 10, address: { city: "Lyon" }, note: "x" }, { name: "Ann", total: 12, address: { city: "Nice" }, tags: ["vip"] });
  assert.deepEqual(changes.map((c) => `${c.path}:${c.kind}`), ["/name:same", "/total:changed", "/address/city:changed", "/note:removed", "/tags:added"]);
});

test("diff: text word by word", () => {
  const parts = diffText("Deliver to the back door before noon.", "Deliver to the front door before 10 am.");
  assert.deepEqual(parts, [
    { op: "=", text: "Deliver to the " },
    { op: "-", text: "back" },
    { op: "+", text: "front" },
    { op: "=", text: " door before " },
    { op: "-", text: "noon" },
    { op: "+", text: "10 am" },
    { op: "=", text: "." },
  ]);
  assert.deepEqual(diffText("same", "same"), [{ op: "=", text: "same" }]);
  assert.deepEqual(diffText("", "new"), [{ op: "+", text: "new" }]);
  assert.deepEqual(diffText("a b c", "x y z", 1), [{ op: "-", text: "a b c" }, { op: "+", text: "x y z" }]);
});
