import assert from "node:assert/strict";
import { test } from "node:test";
import { code128, code128Values, ean13Check, ean13Digits, ean13Modules, runs } from "../../src/components/barcode/barcode-encode.ts";

test("code 128: set B for text, set C for runs of digits, check symbol mod 103", () => {
  // "PJJ123C": start B, P J J 1 2 3 C, then (104 + 48·1 + 42·2 + 42·3 + 17·4 + 18·5 + 19·6 + 35·7) mod 103 = 55.
  assert.deepEqual(code128Values("PJJ123C"), [104, 48, 42, 42, 17, 18, 19, 35, 55]);
  // All digits, even: start C, pairs.
  assert.deepEqual(code128Values("123456").slice(0, 4), [105, 12, 34, 56]);
  // A long run in the middle switches to C and back.
  const v = code128Values("AB1234567CD");
  assert.equal(v[0], 104);
  assert.ok(v.includes(99) && v.includes(100));
  // Every symbol is 11 modules wide, the stop 13.
  const w = code128("Hello");
  assert.equal(w.reduce((a, b) => a + b, 0), 11 * (code128Values("Hello").length) + 13);
  assert.throws(() => code128("tab\there"), /UI1502/);
});

test("ean-13: check digit, parity by the first digit, 95 modules", () => {
  assert.equal(ean13Check("400638133393"), 1);
  assert.equal(ean13Digits("4006381333931"), "4006381333931");
  assert.equal(ean13Digits("400638133393"), "4006381333931");
  assert.throws(() => ean13Digits("4006381333932"), /check digit/);
  assert.throws(() => ean13Digits("12345"), /UI1503/);
  const m = ean13Modules("4006381333931");
  assert.equal(m.length, 95);
  assert.ok(m.startsWith("101") && m.endsWith("101") && m.slice(45, 50) === "01010");
  // First digit 4: left parity L G L L G G; digit 0 in L is 0001101.
  assert.equal(m.slice(3, 10), "0001101");
  assert.deepEqual(runs("1110011"), [3, 2, 2]);
});
