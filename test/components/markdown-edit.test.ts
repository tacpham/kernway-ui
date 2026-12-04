import { test } from "node:test";
import assert from "node:assert/strict";
import { link, prefixLines, wrap } from "../../src/components/markdown/edit.ts";

test("markdown edits: wrap and unwrap, a placeholder for nothing selected", () => {
  assert.deepEqual(wrap({ text: "a word here", start: 2, end: 6 }, "**", "x"), { text: "a **word** here", start: 4, end: 8 });
  assert.deepEqual(wrap({ text: "a **word** here", start: 4, end: 8 }, "**", "x"), { text: "a word here", start: 2, end: 6 });
  assert.deepEqual(wrap({ text: "ab", start: 1, end: 1 }, "*", "it"), { text: "a*it*b", start: 2, end: 4 });
});

test("markdown edits: line prefixes on and off, numbered in order; links", () => {
  assert.deepEqual(prefixLines({ text: "one\ntwo\nthree", start: 1, end: 5 }, "- "), { text: "- one\n- two\nthree", start: 0, end: 11 });
  assert.equal(prefixLines({ text: "- one\n- two", start: 0, end: 11 }, "- ").text, "one\ntwo");
  assert.equal(prefixLines({ text: "a\nb", start: 0, end: 3 }, "1. ").text, "1. a\n2. b");
  assert.equal(prefixLines({ text: "1. a\n2. b", start: 0, end: 9 }, "1. ").text, "a\nb");
  assert.deepEqual(link({ text: "see docs", start: 4, end: 8 }, "text"), { text: "see [docs](https://)", start: 11, end: 19 });
});
