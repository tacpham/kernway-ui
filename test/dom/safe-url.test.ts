import { test } from "node:test";
import assert from "node:assert/strict";
import { safeUrl } from "../../src/dom/safe-url.ts";

test("safeUrl keeps web, mail, phone and relative links", () => {
  for (const u of ["https://example.com/a?b=1", "http://x.test", "mailto:a@example.com", "tel:+15551234", "/orders/42", "#orders", "orders/42", "?page=2", "blob:http://127.0.0.1:4200/0b1c"]) assert.equal(safeUrl(u), u);
});

test("safeUrl drops script-running and other schemes, also hidden by case, space or control characters", () => {
  for (const u of ["javascript:alert(1)", " JavaScript:alert(1)", "java\tscript:alert(1)", "java\u0000script:x", "vbscript:x", "data:text/html,<script>x</script>", "file:///etc/passwd", "//evil.test/x", ""]) assert.equal(safeUrl(u), null, u);
});

test("safeUrl takes base64 raster pictures only as pictures", () => {
  const png = "data:image/png;base64,iVBORw0KGgo=";
  assert.equal(safeUrl(png, true), png);
  assert.equal(safeUrl(png), null);
  assert.equal(safeUrl("data:image/svg+xml,<svg onload=x>", true), null);
});
