/**
 * Rich text is stored as HTML, and only this HTML (components.md 14.1): an allowlist of tags and
 * attributes, read with a small tokenizer, no DOM, so a server running JavaScript can apply the very
 * same rule to what it receives. Anything else is dropped: unknown tags keep their text, `script`,
 * `style` and the like lose their content too, attributes outside the list go (so do `style`,
 * `class` and every `on*`), links keep only safe schemes. The output is well formed: unclosed tags
 * are closed, stray closing tags are dropped, text is escaped.
 */

/** Tags kept, with the attributes each may have. */
export const UI_RICH_TAGS: Readonly<Record<string, readonly string[]>> = {
  p: [], br: [], h2: [], h3: [], h4: [], strong: [], em: [], u: [], s: [], sub: [], sup: [], code: [], pre: [], blockquote: [], hr: [],
  ul: [], ol: ["start"], li: [], a: ["href", "title"], img: ["src", "alt", "width", "height"],
  table: [], thead: [], tbody: [], tr: [], th: ["colspan", "rowspan", "scope"], td: ["colspan", "rowspan"],
};

/** Names for the same thing, kept under one name. */
const ALIAS: Record<string, string> = { b: "strong", i: "em", strike: "s", del: "s", h1: "h2", h5: "h4", h6: "h4", div: "p" };
/** Dropped with everything inside. */
const DROP = new Set(["script", "style", "template", "iframe", "object", "embed", "noscript", "head", "title", "svg", "math", "xml", "o:p", "select", "textarea", "button"]);
const VOID = new Set(["br", "img", "hr"]);
/** An opening tag that closes an open one, as HTML parsing does: which, and up to which boundary. */
const IMPLIED: Record<string, [readonly string[], readonly string[]]> = {
  li: [["li"], ["ul", "ol"]],
  tr: [["tr"], ["table", "thead", "tbody"]],
  td: [["td", "th"], ["tr", "table"]],
  th: [["td", "th"], ["tr", "table"]],
  thead: [["thead", "tbody"], ["table"]],
  tbody: [["thead", "tbody"], ["table"]],
};
const CLOSES_P = new Set(["p", "ul", "ol", "h2", "h3", "h4", "blockquote", "pre", "table", "hr"]);

/** A URL kept in `href` or `src`: web, mail and phone links, relative ones, and pictures as data. */
export function safeUrl(url: string, picture = false): string | null {
  const u = url.trim().replace(/[\u0000-\u001f\u007f]/g, "");
  if (!u) return null;
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(u)?.[1]?.toLowerCase();
  if (!scheme) return u.startsWith("//") ? null : u;
  if (scheme === "http" || scheme === "https") return u;
  if (!picture && (scheme === "mailto" || scheme === "tel")) return u;
  if (picture && /^data:image\/(png|jpeg|gif|webp);base64,[a-z0-9+/=\s]+$/i.test(u)) return u;
  return null;
}

const escapeText = (s: string): string => s.replace(/&(?!(#\d{1,7}|#x[0-9a-f]{1,6}|[a-z][a-z0-9]{1,31});)/gi, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const escapeAttr = (s: string): string => escapeText(s).replace(/"/g, "&quot;");
const decode = (s: string): string =>
  s.replace(/&(#\d+|#x[0-9a-f]+|amp|lt|gt|quot|apos|nbsp);/gi, (_, e: string) => {
    const k = e.toLowerCase();
    if (k[0] === "#") {
      const n = k[1] === "x" ? parseInt(k.slice(2), 16) : parseInt(k.slice(1), 10);
      return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : "";
    }
    return ({ amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " } as Record<string, string>)[k]!;
  });

function attributes(text: string): [string, string][] {
  const out: [string, string][] = [];
  const re = /([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  for (let m = re.exec(text); m; m = re.exec(text)) out.push([m[1]!.toLowerCase(), decode(m[2] ?? m[3] ?? m[4] ?? "")]);
  return out;
}

/** `html` with only the allowed tags and attributes, well formed. */
export function sanitizeHtml(html: string): string {
  let out = "";
  const open: string[] = [];
  let dropping: string | null = null;
  const re = /<!--[\s\S]*?(?:-->|$)|<!\[CDATA\[[\s\S]*?(?:\]\]>|$)|<[!?][^>]*>|<\/?([a-zA-Z][a-zA-Z0-9:-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>|([^<]+|<)/g;
  for (let m = re.exec(html); m; m = re.exec(html)) {
    const [whole, rawName, rest = "", text] = m;
    if (text !== undefined) {
      if (!dropping) out += escapeText(text);
      continue;
    }
    if (!rawName) continue; // comments, doctype, processing instructions
    const closing = whole[1] === "/";
    let name = rawName.toLowerCase();
    if (dropping) {
      if (closing && name === dropping) dropping = null;
      continue;
    }
    if (DROP.has(name)) {
      if (!closing && !/\/\s*$/.test(rest)) dropping = name;
      continue;
    }
    name = ALIAS[name] ?? name;
    const allowed = UI_RICH_TAGS[name];
    if (!allowed) continue;
    if (closing) {
      const at = open.lastIndexOf(name);
      if (at < 0) continue;
      while (open.length > at) out += `</${open.pop()}>`;
      continue;
    }
    const implied = IMPLIED[name];
    if (implied) {
      const [closes, boundary] = implied;
      for (let i = open.length - 1; i >= 0; i--) {
        if (boundary.includes(open[i]!)) break;
        if (closes.includes(open[i]!)) {
          while (open.length > i) out += `</${open.pop()}>`;
          break;
        }
      }
    }
    if (CLOSES_P.has(name) && open.at(-1) === "p") out += `</${open.pop()}>`;
    let attrs = "";
    for (const [k, v] of attributes(rest)) {
      if (!allowed.includes(k)) continue;
      let value: string | null = v;
      if (k === "href") value = safeUrl(v);
      else if (k === "src") value = safeUrl(v, true);
      else if (k === "width" || k === "height" || k === "colspan" || k === "rowspan" || k === "start") value = /^\d{1,4}$/.test(v.trim()) ? v.trim() : null;
      else if (k === "scope") value = /^(row|col|rowgroup|colgroup)$/.test(v) ? v : null;
      if (value !== null) attrs += ` ${k}="${escapeAttr(value)}"`;
    }
    if (name === "img" && !attrs.includes(" src=")) continue;
    if (name === "a" && attrs.includes(" href=")) attrs += ' rel="noopener noreferrer"';
    out += `<${name}${attrs}>`;
    if (!VOID.has(name)) open.push(name);
  }
  while (open.length) out += `</${open.pop()}>`;
  return out;
}

/** The text of rich text (for counting, search, a plain preview). */
export function richTextToPlain(html: string): string {
  return decode(
    sanitizeHtml(html)
      .replace(/<br>|<\/(p|h[2-4]|li|blockquote|pre|tr)>/g, "\n")
      .replace(/<\/t[hd]>/g, "\t")
      .replace(/<[^>]+>/g, ""),
  )
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
