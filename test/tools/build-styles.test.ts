import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { inlineImports, minifyCss } from "../../tools/build-styles.ts";

test("minify css: comments out, spaces shortened, values kept", () => {
  const css = `/* a note */
@layer ui.components {
  .ui-x > .ui-y ,  .ui-z {
    margin: calc(1rem - var(--ui-space-1)) 0;
    color: var(--ui-text);
  }
}`;
  assert.equal(minifyCss(css), "@layer ui.components{.ui-x>.ui-y,.ui-z{margin: calc(1rem - var(--ui-space-1)) 0;color: var(--ui-text)}}");
});

test("inline imports: nested files in place, each once", () => {
  const file = join(import.meta.dirname, "fixtures/styles/ui.css");
  assert.equal(inlineImports(file).replace(/\s+/g, " ").trim(), "@layer a, b; .two{} .one{} .end{}");
});
