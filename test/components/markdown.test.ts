import { test } from "node:test";
import assert from "node:assert/strict";
import { markdownToHtml } from "../../src/components/markdown/markdown.ts";

test("markdown: headings, paragraphs, marks, links, code", () => {
  assert.equal(markdownToHtml("# Title\n\nSome **bold** and *em* and ~~gone~~ and `a<b`."), "<h2>Title</h2><p>Some <strong>bold</strong> and <em>em</em> and <s>gone</s> and <code>a&lt;b</code>.</p>");
  assert.equal(markdownToHtml("[site](https://example.com \"Home\") ![logo](/l.png)"), '<p><a href="https://example.com" title="Home" rel="noopener noreferrer">site</a> <img src="/l.png" alt="logo"></p>');
  assert.equal(markdownToHtml("<https://a.example/x>"), '<p><a href="https://a.example/x" rel="noopener noreferrer">https://a.example/x</a></p>');
  assert.equal(markdownToHtml("```js\nif (a < b) {}\n```"), "<pre><code>if (a &lt; b) {}</code></pre>");
  assert.equal(markdownToHtml("Line one  \nline two\nsame line"), "<p>Line one<br>line two same line</p>");
  assert.equal(markdownToHtml("Title\n===\nSub\n---"), "<h2>Title</h2><h3>Sub</h3>");
  assert.equal(markdownToHtml("\\*not em\\*"), "<p>*not em*</p>");
});

test("markdown: raw HTML is text; bad links dropped", () => {
  assert.equal(markdownToHtml("<script>alert(1)</script>"), "<p>&lt;script&gt;alert(1)&lt;/script&gt;</p>");
  assert.equal(markdownToHtml("[x](javascript:alert(1))"), "<p><a>x</a>)</p>");
});

test("markdown: lists, nested lists, quotes, tables, breaks", () => {
  assert.equal(markdownToHtml("- one\n- two\n  - two a\n- three"), "<ul><li>one</li><li>two<ul><li>two a</li></ul></li><li>three</li></ul>");
  assert.equal(markdownToHtml("3. c\n4. d"), '<ol start="3"><li>c</li><li>d</li></ol>');
  assert.equal(markdownToHtml("> quoted\n> more\n\nafter"), "<blockquote><p>quoted more</p></blockquote><p>after</p>");
  assert.equal(markdownToHtml("| a | b |\n|---|--:|\n| 1 | 2 |\n| 3 |"), "<table><thead><tr><th>a</th><th>b</th></tr></thead><tbody><tr><td>1</td><td>2</td></tr><tr><td>3</td><td></td></tr></tbody></table>");
  assert.equal(markdownToHtml("a\n\n---\n\nb"), "<p>a</p><hr><p>b</p>");
});
