import { test } from "node:test";
import assert from "node:assert/strict";
import { COUNTRIES, codeOf, flagOf, groupNational, nationalDigits, parsePhone, toE164 } from "../../src/components/phone/phone-model.ts";

test("phone: the table, codes, flags", () => {
  assert.ok(COUNTRIES.length > 230);
  assert.equal(new Set(COUNTRIES.map((c) => c.iso)).size, COUNTRIES.length, "each country once");
  assert.equal(codeOf("VN"), "84");
  assert.equal(codeOf("GB"), "44");
  assert.equal(flagOf("vn"), "🇻🇳");
});

test("phone: typed the national way → E.164, the trunk 0 dropped except where it stays", () => {
  assert.equal(nationalDigits("VN", "090 123 4567"), "901234567");
  assert.equal(toE164("VN", "0901234567"), "+84901234567");
  assert.equal(toE164("US", "(555) 123-4567"), "+15551234567");
  assert.equal(toE164("IT", "06 1234 5678"), "+390612345678");
  assert.equal(toE164("DE", ""), "");
});

test("phone: international text → country and national digits; a shared code prefers the field's country", () => {
  assert.deepEqual(parsePhone("+84 90 123 4567"), { iso: "VN", national: "901234567" });
  assert.deepEqual(parsePhone("0044 20 7946 0958"), { iso: "GB", national: "2079460958" });
  assert.deepEqual(parsePhone("+15551234567"), { iso: "US", national: "5551234567" });
  assert.deepEqual(parsePhone("+15551234567", "CA"), { iso: "CA", national: "5551234567" });
  assert.deepEqual(parsePhone("+77011234567"), { iso: "RU", national: "7011234567" });
  assert.deepEqual(parsePhone("+358401234567"), { iso: "FI", national: "401234567" });
  assert.equal(parsePhone("0901234567"), null);
});

test("phone: grouped to read", () => {
  assert.equal(groupNational("US", "5551234567"), "(555) 123-4567");
  assert.equal(groupNational("VN", "901234567"), "901 234 567");
  assert.equal(groupNational("GB", "2079460958"), "207 946 0958");
  assert.equal(groupNational("DE", "30123456"), "301 23 456");
  assert.equal(groupNational("DE", "1234"), "1234");
});
