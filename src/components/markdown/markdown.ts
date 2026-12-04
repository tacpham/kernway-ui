/**
 * Markdown to HTML (components.md 14.2), DOM-free: the common parts of CommonMark and GitHub's
 * tables and strikethrough. Raw HTML in the text is shown as text, never run, and the result goes
 * through the rich-text allowlist (`sanitizeHtml`), so it holds the same tags as ui-rich-text.
 *
 * Blocks: ATX headings (#–######, shown as h2–h4), paragraphs, block quotes, bulleted (-, *, +) and
 * numbered lists (nested by indent), fenced code (``` or ~~~), indented code, thematic breaks,
 * pipe tables. Inline: code spans, **strong**, *em*, ~~strike~~, [links](url "title"),
 * ![pictures](url), <autolinks>, backslash escapes, hard breaks (two spaces or \ at line end).
 */
import { sanitizeHtml } from "../rich-text/sanitize.ts";

const esc = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const PUNCT = "\\\\`*_{}\\[\\]()#+\\-.!|~<>\"'";

/** Inline Markdown in one block's text. */
export function inline(text: string): string {
  const codes: string[] = [];
  // Code spans first: nothing inside them is Markdown.
  let s = text.replace(/(`+)([\s\S]*?[^`])\1(?!`)/g, (_, _t: string, code: string) => {
    codes.push(`<code>${esc(code.replace(/^ (.*) $/s, "$1"))}</code>`);
    return `\u0000${codes.length - 1}\u0000`;
  });
  const escapes: string[] = [];
  s = s.replace(new RegExp(`\\\\([${PUNCT}])`, "g"), (_, c: string) => {
    escapes.push(esc(c));
    return `\u0001${escapes.length - 1}\u0001`;
  });
  const autos: string[] = [];
  s = s.replace(/<((?:https?:\/\/|mailto:)[^\s<>]+)>/g, (_, url: string) => {
    autos.push(`<a href="${esc(url)}">${esc(url)}</a>`);
    return `\u0002${autos.length - 1}\u0002`;
  });
  s = esc(s);
  s = s.replace(/!\[([^\]]*)\]\(\s*([^\s)]+)(?:\s+&quot;([^"]*?)&quot;)?\s*\)/g, (_, alt: string, url: string) => `<img src="${url}" alt="${alt}">`);
  s = s.replace(/\[([^\]]+)\]\(\s*([^\s)]+)(?:\s+&quot;([^"]*?)&quot;)?\s*\)/g, (_, label: string, url: string, title?: string) => `<a href="${url}"${title ? ` title="${title}"` : ""}>${label}</a>`);
  s = s.replace(/(\*\*|__)(?=\S)([\s\S]*?\S)\1/g, "<strong>$2</strong>");
  s = s.replace(/(^|[^\w*])\*(?=\S)([\s\S]*?\S)\*(?!\*)/g, "$1<em>$2</em>").replace(/(^|[^\w_])_(?=\S)([\s\S]*?\S)_(?!\w)/g, "$1<em>$2</em>");
  s = s.replace(/~~(?=\S)([\s\S]*?\S)~~/g, "<s>$1</s>");
  s = s.replace(/( {2,}|\\)\n/g, "<br>").replace(/\n/g, " ");
  return s
    .replace(/\u0002(\d+)\u0002/g, (_, i: string) => autos[Number(i)]!)
    .replace(/\u0001(\d+)\u0001/g, (_, i: string) => escapes[Number(i)]!)
    .replace(/\u0000(\d+)\u0000/g, (_, i: string) => codes[Number(i)]!);
}

interface Line {
  text: string;
}

const isBreak = (t: string): boolean => /^ {0,3}([-*_])( *\1){2,} *$/.test(t);
const heading = (t: string): RegExpExecArray | null => /^ {0,3}(#{1,6})(?:[ \t]+(.*?))?(?:[ \t]+#+)?[ \t]*$/.exec(t);
const fence = (t: string): RegExpExecArray | null => /^ {0,3}(`{3,}|~{3,})\s*([\w+-]*)/.exec(t);
const bullet = (t: string): RegExpExecArray | null => /^( {0,3})([-*+]|\d{1,9}[.)])(?:[ \t]+(.*)|$)/.exec(t);
const cells = (row: string): string[] => row.trim().replace(/^\||\|$/g, "").split(/(?<!\\)\|/).map((c) => c.trim());

function blocks(lines: Line[]): string {
  let out = "";
  let i = 0;
  const para: string[] = [];
  const flush = (): void => {
    if (para.length) out += `<p>${inline(para.join("\n").trim())}</p>`;
    para.length = 0;
  };
  while (i < lines.length) {
    const { text } = lines[i]!;
    if (!text.trim()) {
      flush();
      i++;
      continue;
    }
    const f = fence(text);
    if (f) {
      flush();
      const close = new RegExp(`^ {0,3}${f[1]![0] === "`" ? "`" : "~"}{${f[1]!.length},}\\s*$`);
      const body: string[] = [];
      for (i++; i < lines.length && !close.test(lines[i]!.text); i++) body.push(lines[i]!.text);
      i++;
      out += `<pre><code>${esc(body.join("\n"))}</code></pre>`;
      continue;
    }
    const h = heading(text);
    if (h) {
      flush();
      const level = Math.min(4, Math.max(2, h[1]!.length + 1));
      out += `<h${level}>${inline(h[2] ?? "")}</h${level}>`;
      i++;
      continue;
    }
    if (isBreak(text) && !para.length) {
      out += "<hr>";
      i++;
      continue;
    }
    // Setext headings: a paragraph underlined with === or ---.
    if (para.length && /^ {0,3}(=+|-+) *$/.test(text)) {
      const level = text.trim()[0] === "=" ? 2 : 3;
      out += `<h${level}>${inline(para.join("\n").trim())}</h${level}>`;
      para.length = 0;
      i++;
      continue;
    }
    if (/^ {0,3}>/.test(text)) {
      flush();
      const inner: Line[] = [];
      for (; i < lines.length && (/^ {0,3}>/.test(lines[i]!.text) || (lines[i]!.text.trim() && inner.length && !bullet(lines[i]!.text))); i++) inner.push({ text: lines[i]!.text.replace(/^ {0,3}> ?/, "") });
      out += `<blockquote>${blocks(inner)}</blockquote>`;
      continue;
    }
    const b = bullet(text);
    if (b && (!para.length || b[3])) {
      flush();
      const ordered = /\d/.test(b[2]!);
      const start = ordered ? parseInt(b[2]!, 10) : 1;
      const items: Line[][] = [];
      const base = b[1]!.length;
      for (; i < lines.length; i++) {
        const line = lines[i]!.text;
        const m = bullet(line);
        if (m && m[1]!.length === base && /\d/.test(m[2]!) === ordered) {
          items.push([{ text: m[3] ?? "" }]);
          continue;
        }
        const indent = /^\s*/.exec(line)![0].length;
        if (!line.trim()) {
          // A blank line ends the list unless the next line goes on in it.
          const next = lines[i + 1]?.text ?? "";
          if (/^\s*$/.test(next) || (/^\s*/.exec(next)![0].length <= base && !bullet(next))) break;
          items.at(-1)!.push({ text: "" });
          continue;
        }
        if (indent > base || (!bullet(line) && !heading(line) && !fence(line) && !/^ {0,3}>/.test(line))) {
          items.at(-1)!.push({ text: line.slice(Math.min(indent, base + 2)) });
          continue;
        }
        break;
      }
      const tag = ordered ? "ol" : "ul";
      out += `<${tag}${ordered && start !== 1 ? ` start="${start}"` : ""}>`;
      for (const item of items) {
        const html = blocks(item);
        // A tight item: its single paragraph without <p>.
        out += `<li>${item.some((l) => !l.text.trim()) ? html : html.replace(/^<p>([\s\S]*?)<\/p>/, "$1")}</li>`;
      }
      out += `</${tag}>`;
      continue;
    }
    // Pipe tables: a header row, a delimiter row, body rows.
    if (!para.length && text.includes("|") && /^ *\|? *:?-+:? *(\| *:?-+:? *)*\|? *$/.test(lines[i + 1]?.text ?? "")) {
      const head = cells(text);
      // Column alignment (:--:) is not kept: the allowlist has no style.
      out += `<table><thead><tr>${head.map((c) => `<th>${inline(c)}</th>`).join("")}</tr></thead><tbody>`;
      for (i += 2; i < lines.length && lines[i]!.text.includes("|") && lines[i]!.text.trim(); i++) {
        const row = cells(lines[i]!.text);
        out += `<tr>${head.map((_, c) => `<td>${inline(row[c] ?? "")}</td>`).join("")}</tr>`;
      }
      out += "</tbody></table>";
      continue;
    }
    if (/^ {4,}\S/.test(text) && !para.length) {
      const body: string[] = [];
      for (; i < lines.length && (/^ {4,}/.test(lines[i]!.text) || !lines[i]!.text.trim()); i++) body.push(lines[i]!.text.slice(4));
      while (body.length && !body.at(-1)!.trim()) body.pop();
      out += `<pre><code>${esc(body.join("\n"))}</code></pre>`;
      continue;
    }
    para.push(text.replace(/^ {0,3}/, ""));
    i++;
  }
  flush();
  return out;
}

/** HTML (the rich-text allowlist) for `markdown`. */
export function markdownToHtml(markdown: string): string {
  const lines = markdown.replace(/\r\n?/g, "\n").replace(/\t/g, "    ").split("\n").map((text) => ({ text }));
  return sanitizeHtml(blocks(lines));
}
