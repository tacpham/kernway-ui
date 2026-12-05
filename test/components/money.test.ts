import { test } from "node:test";
import assert from "node:assert/strict";
import { formatMoney, moneyCurrency, moneyDigits, parseMoney } from "../../src/components/money/money-format.ts";
import { parseNumber } from "../../src/components/number/parse-number.ts";

test("money: read as typed in the locale", () => {
  assert.equal(parseMoney("1.234.567", "de"), 1234567);
  assert.equal(parseMoney("1.234.567,5", "de"), 1234567.5);
  assert.equal(parseMoney("12,5", "de"), 12.5);
  assert.equal(parseMoney("12.5", "de"), 12.5, "a lone dot is a decimal point");
  assert.equal(parseMoney("1,234,567.25", "en"), 1234567.25);
  assert.equal(parseMoney("20 000 000", "en"), 20000000);
  assert.equal(parseMoney("  ", "en"), undefined);
  assert.equal(parseMoney("12abc", "de"), "12abc", "not an amount: kept for the validator");
  assert.equal(parseNumber("1,5"), 1.5);
});

test("money: written in the locale with the currency's decimals", () => {
  assert.equal(formatMoney(20000000, "de", 2), "20.000.000,00");
  assert.equal(formatMoney(1234.5, "en", 0), "1,235");
  assert.equal(moneyDigits(undefined), 2);
  assert.equal(moneyDigits({ "x-ui-options": { currency: "JPY" } }), 0);
  assert.equal(moneyDigits({ "x-ui-options": { currency: "USD" } }), 2);
  assert.equal(moneyDigits({ "x-ui-options": { currency: "nope" } }), 2);
  assert.equal(moneyDigits({ "x-ui-options": { fractionDigits: 3, currency: "JPY" } }), 3);
});

test("formatMoney: a currency's symbol where the number locale puts it; moneyCurrency checks the code", () => {
  assert.equal(formatMoney(12.5, "en-US", 2, "USD"), "$12.50");
  assert.equal(formatMoney(12.5, "de", 2, "EUR").replace(/\s/g, " "), "12,50 €");
  assert.equal(moneyCurrency({ type: "number", "x-ui-options": { currency: "USD" } }), "USD");
  assert.equal(moneyCurrency({ type: "number", "x-ui-options": { currency: "dollars" } }), undefined);
});
