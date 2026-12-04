import { test } from "node:test";
import assert from "node:assert/strict";
import { lineColumn, placeOf, placesOf, syntaxPlace } from "../../src/components/playground/json-places.ts";

const TEXT = `{
  "type": "object",
  "properties": {
    "a/b": { "type": "strin" },
    "tags": { "type": "array", "items": [1, {"x": "y\\"z"}] }
  }
}`;

test("json places: every pointer to its key or item", () => {
  const places = placesOf(TEXT);
  const at = (p: string): string => TEXT.slice(places.get(p)!, places.get(p)! + 8);
  assert.equal(places.get(""), 0);
  assert.equal(at("/type"), '"type": ');
  assert.equal(at("/properties/a~1b/type"), '"type": ');
  assert.equal(lineColumn(TEXT, places.get("/properties/a~1b/type")!).line, 4);
  assert.equal(at("/properties/tags/items/1"), '{"x": "y');
  assert.equal(at("/properties/tags/items/1/x"), '"x": "y\\');
});

test("json places: a missing pointer falls back to its nearest parent", () => {
  const places = placesOf(TEXT);
  assert.equal(placeOf(places, "/properties/a~1b/x-ui-nothing"), places.get("/properties/a~1b"));
  assert.equal(placeOf(places, "/nowhere"), 0);
});

test("json places: lines and columns; the place of a syntax error", () => {
  assert.deepEqual(lineColumn("ab\ncd", 4), { line: 2, column: 2 });
  const bad = '{\n  "a": 1,\n}';
  let err: unknown;
  try {
    JSON.parse(bad);
  } catch (e) {
    err = e;
  }
  const at = syntaxPlace(bad, err);
  assert.ok(at !== null && at >= 10 && at <= bad.length, `place ${at}`);
  assert.equal(syntaxPlace("x", new Error("Unexpected token at position 7")), 7);
  assert.equal(syntaxPlace("ab\ncd", new Error("Bad thing (line 2 column 2)")), 4);
});
