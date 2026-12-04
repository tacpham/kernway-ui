import { test } from "node:test";
import assert from "node:assert/strict";
import { caretAfter, formatMask, maskPlaceholder, parseMask, rawBefore, rawOf, slotCount } from "../../src/components/mask/mask-model.ts";

test("mask: slots, literals, escapes", () => {
  const t = parseMask("99/99/9999");
  assert.equal(slotCount(t), 8);
  assert.equal(maskPlaceholder(t), "__/__/____");
  assert.equal(slotCount(parseMask("\\9-999")), 3);
  assert.equal(maskPlaceholder(parseMask("\\9-999")), "9-___");
});

test("mask: the raw value of typed or pasted text; letters made upper case; full-width digits", () => {
  const date = parseMask("99/99/9999");
  assert.equal(rawOf(date, "12/03/2026"), "12032026");
  assert.equal(rawOf(date, "12.03.2026"), "12032026");
  assert.equal(rawOf(date, "1203x2026999"), "12032026");
  assert.equal(rawOf(date, "１２"), "12");
  const plate = parseMask("AA-9999-*");
  assert.equal(rawOf(plate, "ab1234z"), "AB1234z");
  assert.equal(rawOf(plate, "1ab"), "AB");
  const phone = parseMask("(999) 999-9999");
  assert.equal(rawOf(phone, "5551234567"), "5551234567");
  assert.equal(rawOf(phone, "(555) 123-4567"), "5551234567");
});

test("mask: formatted up to the next empty slot, the caret after a raw character", () => {
  const date = parseMask("99/99/9999");
  assert.equal(formatMask(date, ""), "");
  assert.equal(formatMask(date, "1"), "1");
  assert.equal(formatMask(date, "12"), "12/");
  assert.equal(formatMask(date, "12032026"), "12/03/2026");
  const phone = parseMask("(999) 999-9999");
  assert.equal(formatMask(phone, "5"), "(5");
  assert.equal(formatMask(phone, "555"), "(555) ");
  assert.equal(caretAfter(phone, "5551", 4), 7);
  assert.equal(caretAfter(phone, "555", 3), 6);
  assert.equal(caretAfter(phone, "5", 0), 1);
  assert.equal(rawBefore(phone, 7), 4);
  assert.equal(rawBefore(date, 3), 2);
});
