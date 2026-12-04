import { test } from "node:test";
import assert from "node:assert/strict";
import { richTextToPlain, safeUrl, sanitizeHtml } from "../../src/components/rich-text/sanitize.ts";

test("sanitize: allowed tags stay, aliases become one name, others keep their text", () => {
  assert.equal(sanitizeHtml("<p>Hi <b>there</b> <i>you</i></p>"), "<p>Hi <strong>there</strong> <em>you</em></p>");
  assert.equal(sanitizeHtml("<font color=red>red</font><span class=x>!</span>"), "red!");
  assert.equal(sanitizeHtml("<h1>Title</h1>"), "<h2>Title</h2>");
});

test("sanitize: scripts, styles, handlers and bad links go", () => {
  assert.equal(sanitizeHtml('<p onclick="x()" style="color:red">a<script>alert(1)</script>b</p>'), "<p>ab</p>");
  assert.equal(sanitizeHtml('<a href="javascript:alert(1)">x</a>'), "<a>x</a>");
  assert.equal(sanitizeHtml('<a href="JaVa&#115;cript:alert(1)">x</a>'), "<a>x</a>");
  assert.equal(sanitizeHtml('<a href="https://example.com/?a=1&b=2" target=_blank>x</a>'), '<a href="https://example.com/?a=1&amp;b=2" rel="noopener noreferrer">x</a>');
  assert.equal(sanitizeHtml('<img src="data:image/svg+xml;base64,AAA" alt=x><img src="/p.png" alt="a &quot;b&quot;" onerror=x>'), '<img src="/p.png" alt="a &quot;b&quot;">');
  assert.equal(sanitizeHtml("<style>p{}</style><iframe src=x>in</iframe>ok"), "ok");
  assert.equal(sanitizeHtml("<!-- c --><p>a</p><!--[if mso]>x<![endif]-->"), "<p>a</p>");
  assert.equal(safeUrl("//evil.example/x"), null);
  assert.equal(safeUrl("mailto:a@b.c"), "mailto:a@b.c");
});

test("sanitize: well formed out of broken input; text escaped", () => {
  assert.equal(sanitizeHtml("<ul><li>a<li>b</ul></p>"), "<ul><li>a</li><li>b</li></ul>");
  assert.equal(sanitizeHtml("<p>a<ul><li>x</ul>"), "<p>a</p><ul><li>x</li></ul>");
  assert.equal(sanitizeHtml("<table><tr><td>1<td>2<tr><td>3</table>"), "<table><tr><td>1</td><td>2</td></tr><tr><td>3</td></tr></table>");
  assert.equal(sanitizeHtml("<p><strong>a</p>b"), "<p><strong>a</strong></p>b");
  assert.equal(sanitizeHtml("1 < 2 & 3 > 2 &amp; ok"), "1 &lt; 2 &amp; 3 &gt; 2 &amp; ok");
  assert.equal(sanitizeHtml('<td colspan="2" rowspan=x>c</td>'), '<td colspan="2">c</td>');
});

test("sanitize: Word paste keeps the text and the plain structure", () => {
  const word = `<html xmlns:o="urn:schemas-microsoft-com:office:office"><head><style>.MsoNormal{}</style></head><body>
<p class=MsoNormal style='mso-margin-top-alt:auto'><b><span style='font-size:12pt'>Delivery</span></b><o:p></o:p></p>
<p class=MsoListParagraph><span>Back door<o:p></o:p></span></p></body></html>`;
  assert.equal(sanitizeHtml(word).replace(/\s+/g, " ").trim(), "<p><strong>Delivery</strong></p> <p>Back door</p>");
  assert.equal(richTextToPlain("<h2>Notes</h2><p>a&nbsp;b</p><ul><li>one</li><li>two</li></ul>"), "Notes\na b\none\ntwo");
});
