/**
 * Text edits behind ui-markdown's toolbar, DOM-free: each takes the text and the selection and
 * returns the new text and selection.
 */
export interface UiTextEdit {
  text: string;
  start: number;
  end: number;
}

/** Wraps the selection in `mark` (or takes it off when it is already there); an empty selection gets `placeholder`. */
export function wrap(e: UiTextEdit, mark: string, placeholder: string): UiTextEdit {
  const { text, start, end } = e;
  const inside = text.slice(start, end);
  if (text.slice(start - mark.length, start) === mark && text.slice(end, end + mark.length) === mark) {
    return { text: text.slice(0, start - mark.length) + inside + text.slice(end + mark.length), start: start - mark.length, end: end - mark.length };
  }
  const body = inside || placeholder;
  return { text: text.slice(0, start) + mark + body + mark + text.slice(end), start: start + mark.length, end: start + mark.length + body.length };
}

/** Puts `prefix` before every line the selection touches (numbered: 1., 2., …), or takes it off. */
export function prefixLines(e: UiTextEdit, prefix: "- " | "1. " | "## " | "> "): UiTextEdit {
  const { text, start, end } = e;
  const from = text.lastIndexOf("\n", start - 1) + 1;
  const stop = text.indexOf("\n", end);
  const to = stop < 0 ? text.length : stop;
  const lines = text.slice(from, to).split("\n");
  const pattern = prefix === "1. " ? /^\d+\. / : new RegExp(`^${prefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`);
  const off = lines.every((l) => pattern.test(l));
  const changed = lines.map((l, i) => (off ? l.replace(pattern, "") : `${prefix === "1. " ? `${i + 1}. ` : prefix}${l}`)).join("\n");
  return { text: text.slice(0, from) + changed + text.slice(to), start: from, end: from + changed.length };
}

/** A link around the selection: [text](url), the url selected to be typed over. */
export function link(e: UiTextEdit, placeholder: string): UiTextEdit {
  const { text, start, end } = e;
  const label = text.slice(start, end) || placeholder;
  const before = `${text.slice(0, start)}[${label}](`;
  const url = "https://";
  return { text: `${before}${url})${text.slice(end)}`, start: before.length, end: before.length + url.length };
}
