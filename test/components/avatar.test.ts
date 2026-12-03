import { test } from "node:test";
import assert from "node:assert/strict";
import { colourIndex, initials } from "../../src/components/avatar/initials.ts";

test("avatar: initials from the first and last word, whole graphemes", () => {
  assert.equal(initials("Ann Lee"), "AL");
  assert.equal(initials("  ann  "), "A");
  assert.equal(initials("Zoë van der Berg"), "ZB");
  assert.equal(initials("élise moreau", "fr"), "ÉM");
  assert.equal(initials("istanbul ofisi", "tr"), "İO", "the locale's own upper case");
  assert.equal(initials("👩🏽‍💻 Dev"), "👩🏽‍💻D");
  assert.equal(initials(""), "");
});

test("avatar: the same name always gets the same colour", () => {
  assert.equal(colourIndex("Ann Lee", 4), colourIndex(" ann lee ", 4));
  const spread = new Set(["Ann", "Ben", "Cara", "Dan", "Eva", "Finn", "Gail", "Hugo"].map((n) => colourIndex(n, 4)));
  assert.ok(spread.size >= 3, "names spread over the colours");
});
