import { test } from "node:test";
import assert from "node:assert/strict";
import { tokenize } from "../../src/components/code/highlight.ts";

const kinds = (code: string, lang: string): string => tokenize(code, lang).filter((t) => t.kind !== "text" || t.text.trim()).map((t) => `${t.kind}:${t.text.trim()}`).join(" ");

test("highlight: tokens give the text back, for every language", () => {
  for (const [code, lang] of [["const a = `x${1}`; // hi", "js"], ['{"a": [1, true]}', "json"], ["a{color:red}", "css"], ['<p class="x">t</p>', "html"], ["SELECT 'a''b' FROM t", "sql"], ["def f(): return 'x' # c", "python"], ["plain", "none"]] as const) {
    assert.equal(tokenize(code, lang).map((t) => t.text).join(""), code);
  }
});

test("highlight: kinds", () => {
  assert.equal(kinds("const n = 42; // note", "js"), "keyword:const text:n punct:= number:42 punct:; comment:// note");
  assert.equal(kinds('{"name": "Ann", "age": 3, "ok": null}', "json"), 'punct:{ property:"name" punct:: string:"Ann" punct:, property:"age" punct:: number:3 punct:, property:"ok" punct:: keyword:null punct:}');
  assert.equal(kinds("select id from users where name = 'x'", "sql"), "keyword:select text:id keyword:from text:users keyword:where text:name punct:= string:'x'");
  assert.equal(kinds('<a href="/x">go</a>', "html"), 'tag:<a attr:href punct:= string:"/x" tag:> text:go tag:</a tag:>');
  assert.equal(kinds("/* open", "css"), "comment:/* open");
});
