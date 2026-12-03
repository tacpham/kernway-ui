import { test } from "node:test";
import assert from "node:assert/strict";
import { passwordStrength } from "../../src/components/password/password-strength.ts";

test("password strength: common, repeated and sequential passwords score 0", () => {
  for (const p of ["", "password", "Password", "123456789", "qwertyuiop", "aaaaaaaaaaaa", "abcdefghijkl", "987654321", "asdfghjkl"]) {
    assert.equal(passwordStrength(p), 0, JSON.stringify(p));
  }
});

test("password strength: a common word with a digit is still weak", () => {
  assert.ok(passwordStrength("password1") <= 1);
  assert.ok(passwordStrength("letmein2026") <= 2);
});

test("password strength: the person's own name or email counts against it", () => {
  const alone = passwordStrength("annalee1990");
  const known = passwordStrength("annalee1990", ["Anna Lee", "annalee@example.com"]);
  assert.ok(known < alone, `${known} < ${alone}`);
});

test("password strength: long and mixed passwords score high, and more length never lowers it", () => {
  assert.equal(passwordStrength("correct horse battery staple"), 4);
  assert.ok(passwordStrength("Tr0ub4dor&3x") >= 3);
  let last = 0;
  for (let n = 1; n <= 24; n++) {
    const score = passwordStrength("k9#Fv2!qZm7@Lp4$Wx8&Rt5^".slice(0, n));
    assert.ok(score >= last, `length ${n}`);
    last = score;
  }
  assert.equal(last, 4);
});
