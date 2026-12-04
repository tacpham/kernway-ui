import assert from "node:assert/strict";
import { test } from "node:test";
import { alignmentPositions, dataCodewords, encodeQr, formatBits, rawModules, rsDivisor, rsRemainder, versionBits } from "../../src/components/qrcode/qr-encode.ts";

test("qr: capacities, format and version bits match the standard", () => {
  assert.equal(rawModules(1), 208);
  assert.equal(rawModules(40), 29648);
  assert.deepEqual(["L", "M", "Q", "H"].map((l) => dataCodewords(1, l as "L")), [19, 16, 13, 9]);
  assert.equal(dataCodewords(40, "L"), 2956);
  assert.equal(dataCodewords(10, "H"), 122);
  // The standard's worked example: level M, mask 5 → 100000011001110.
  assert.equal(formatBits("M", 5).toString(2).padStart(15, "0"), "100000011001110");
  assert.equal(versionBits(7), 0x07c94);
  assert.deepEqual(alignmentPositions(7), [6, 22, 38]);
  assert.deepEqual(alignmentPositions(32), [6, 34, 60, 86, 112, 138]);
});

test("qr: Reed-Solomon, the standard's example (version 1-M, 01234567)", () => {
  const data = [0x10, 0x20, 0x0c, 0x56, 0x61, 0x80, 0xec, 0x11, 0xec, 0x11, 0xec, 0x11, 0xec, 0x11, 0xec, 0x11];
  assert.deepEqual(rsRemainder(data, rsDivisor(10)), [0xa5, 0x24, 0xd4, 0xc1, 0xed, 0x36, 0xc7, 0x87, 0x2c, 0x55]);
});

test("qr: the smallest version that holds the text, finder patterns in the corners", () => {
  const small = encodeQr("Hello", "M");
  assert.equal(small.version, 1);
  assert.equal(small.size, 21);
  const corner = small.modules.slice(0, 7).map((r) => r.slice(0, 7).map((d) => (d ? 1 : 0)).join("")).join("/");
  assert.equal(corner, "1111111/1000001/1011101/1011101/1011101/1000001/1111111");
  assert.equal(encodeQr("x".repeat(100), "M").version, 6);
  assert.equal(encodeQr("é".repeat(20), "H").version, encodeQr("e".repeat(40), "H").version);
  assert.throws(() => encodeQr("x".repeat(3000), "L"), /UI1501/);
});
