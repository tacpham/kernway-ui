import assert from "node:assert/strict";
import { test } from "node:test";
import { signatureSvg, strokePath } from "../../src/components/signature/signature-model.ts";

test("signature: strokes become a smooth path; a typed name becomes text, escaped", () => {
  assert.equal(strokePath([]), "");
  assert.equal(strokePath([[10, 20]]), "M10 20l0.1 0");
  assert.equal(strokePath([[0, 0], [10, 10], [20, 0]]), "M0 0Q10 10 15 5L20 0");
  assert.equal(strokePath([[0.123, 1.06], [2, 2]]), "M0.1 1.1L2 2");
  const drawn = signatureSvg([[[0, 0], [5, 5]], [[10, 10], [12, 12]]]);
  assert.match(drawn, /^<svg xmlns="http:\/\/www.w3.org\/2000\/svg" viewBox="0 0 400 150"/);
  assert.match(drawn, /d="M0 0L5 5M10 10L12 12"/);
  const typed = signatureSvg([], 'Ann <Lee> & "Co"');
  assert.match(typed, /<text [^>]+>Ann &#60;Lee&#62; &#38; &#34;Co&#34;<\/text>/);
});
