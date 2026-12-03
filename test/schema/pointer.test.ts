import { test } from "node:test";
import assert from "node:assert/strict";
import { escapeToken, getAt, parsePointer, setAt, toPointer } from "../../src/schema/pointer.ts";
import { evaluate, isEmpty, jsonEqual } from "../../src/schema/condition.ts";
import { isValid, jsonType, validate } from "../../src/schema/validate.ts";

test("pointers parse and print (RFC 6901)", () => {
  assert.deepEqual(parsePointer(""), []);
  assert.deepEqual(parsePointer("/a~1b/m~0n/0"), ["a/b", "m~n", "0"]);
  assert.equal(toPointer(["a/b", "m~n", 0]), "/a~1b/m~0n/0");
  assert.equal(escapeToken("~/"), "~0~1");
  assert.throws(() => parsePointer("a"), /UI1101/);
});

test("getAt reads, missing steps are undefined", () => {
  const doc = { a: [{ b: 1 }], "x/y": 2, n: null };
  assert.equal(getAt(doc, "/a/0/b"), 1);
  assert.equal(getAt(doc, "/x~1y"), 2);
  assert.equal(getAt(doc, ""), doc);
  assert.equal(getAt(doc, "/a/1/b"), undefined);
  assert.equal(getAt(doc, "/a/01"), undefined, "leading zero is not an index");
  assert.equal(getAt(doc, "/n/x"), undefined);
  assert.equal(getAt(doc, "/toString"), undefined, "own keys only");
});

test("setAt copies, never mutates", () => {
  const doc = { a: [1, 2], b: { c: 1 } };
  const out = setAt(doc, "/b/c", 9);
  assert.deepEqual(out, { a: [1, 2], b: { c: 9 } });
  assert.deepEqual(doc, { a: [1, 2], b: { c: 1 } });
  assert.notEqual(out.a, undefined);
  assert.deepEqual(setAt(doc, "/a/-", 3).a, [1, 2, 3]);
  assert.deepEqual(setAt(doc, "/a/0", undefined).a, [2]);
  assert.deepEqual(setAt(doc, "/b/c", undefined).b, {});
  assert.deepEqual(setAt({}, "/x/y", 1), { x: { y: 1 } });
  assert.equal(setAt(doc, "", 5), 5);
  assert.throws(() => setAt(doc, "/a/x", 1), /UI1102/);
});

test("jsonEqual, isEmpty, jsonType", () => {
  assert.ok(jsonEqual({ a: [1, { b: 2 }] }, { a: [1, { b: 2 }] }));
  assert.ok(!jsonEqual({ a: 1 }, { a: 1, b: 2 }));
  assert.ok(!jsonEqual([1], { 0: 1 }));
  assert.ok(!jsonEqual(null, {}));
  assert.ok(isEmpty({}) && isEmpty([]) && isEmpty("") && !isEmpty(0));
  assert.equal(jsonType(Number.NaN), "invalid");
  assert.equal(jsonType(undefined), "undefined");
  assert.equal(jsonType(() => 1), "invalid");
});

test("evaluate: missing functions and comparisons throw", () => {
  assert.throws(() => evaluate({ fn: "nope" }, {}), /UI1103/);
  assert.throws(() => evaluate({ $field: "/a" }, {}), /UI1104/);
  assert.equal(evaluate({ $field: "/a", empty: false }, { a: 1 }), true, "empty:false means not empty");
  assert.equal(evaluate({ $field: "/a", gt: 1 }, { a: true }), false);
});

test("validate: root, refs, registry errors", () => {
  assert.deepEqual(validate({ type: "string" }, undefined), [{ path: "", code: "required" }]);
  assert.ok(isValid({ type: "string" }, "x"));
  assert.throws(() => validate({ $ref: "other.json" }, 1), /UI1106/);
  assert.throws(() => validate({ $ref: "#/$defs/x" }, 1), /UI1107/);
  assert.throws(() => validate({ $defs: { a: { $ref: "#/$defs/a" } }, $ref: "#/$defs/a" }, 1), /UI1108/);
  assert.throws(() => validate({ "x-ui-validate": "nope" }, 1), /UI1105/);
  assert.throws(() => validate({ format: "phone" } as never, "x"), /UI1109/);
});
