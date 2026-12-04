import { test } from "node:test";
import assert from "node:assert/strict";
import { add, convert, jsonErrorAt, kindOf, remove, rename, shift } from "../../src/components/json/json-model.ts";

test("json model: kinds and conversions keep what they can", () => {
  assert.deepEqual([kindOf(null), kindOf([]), kindOf({}), kindOf(1), kindOf(true), kindOf("x")], ["null", "array", "object", "number", "boolean", "string"]);
  assert.equal(convert("12", "number"), 12);
  assert.equal(convert("x", "number"), 0);
  assert.equal(convert(12, "string"), "12");
  assert.equal(convert("true", "boolean"), true);
  assert.deepEqual(convert({ a: 1, b: 2 }, "array"), [1, 2]);
  assert.deepEqual(convert(["x"], "object"), { 0: "x" });
});

test("json model: add, remove, rename in place, shift; the input never changes", () => {
  const doc = { a: 1, key: 2, list: ["x", "y"] };
  const added = add(doc, "");
  assert.equal(added.added, "/key 2");
  assert.deepEqual(add(doc, "/list"), { doc: { a: 1, key: 2, list: ["x", "y", ""] }, added: "/list/2" });
  assert.deepEqual(remove(doc, "/list/0"), { a: 1, key: 2, list: ["y"] });
  assert.deepEqual(Object.keys(rename(doc, "/a", "z") as object), ["z", "key", "list"]);
  assert.equal(rename(doc, "/a", "key"), null);
  assert.deepEqual(shift(doc, "/list/0", 1), { a: 1, key: 2, list: ["y", "x"] });
  assert.equal(shift(doc, "/list/1", 1), null);
  assert.deepEqual(doc, { a: 1, key: 2, list: ["x", "y"] });
});

test("json model: where text stops being JSON", () => {
  assert.deepEqual(jsonErrorAt('{\n  "a": 1,\n  "b": }'), { line: 3, column: 8 });
  assert.deepEqual(jsonErrorAt("[1, 2,]"), { line: 1, column: 7 });
  assert.deepEqual(jsonErrorAt('"\\x"'), { line: 1, column: 2 });
  assert.deepEqual(jsonErrorAt("{} x"), { line: 1, column: 4 });
  assert.deepEqual(jsonErrorAt("[1, 2"), { line: 1, column: 6 });
  assert.equal(jsonErrorAt('{"a": [1, true, null, -2.5e3, "\\u00e9"]}'), null);
});
