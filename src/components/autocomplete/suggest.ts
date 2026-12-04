/**
 * Matching typed text against suggestions, for ui-autocomplete (DOM-free). Case and accents are
 * ignored ("sao paulo" finds "São Paulo", "krakow" finds "Kraków", "lodz" finds "Łódź"); a suggestion that starts with the text,
 * or has a word that does, comes before one that only contains it.
 */

/** Letters whose stroke is not a separate accent mark, so NFD keeps them. */
const BASE: Record<string, string> = { "\u0111": "d", "\u0142": "l", "\u00f8": "o", "\u0127": "h", "\u00df": "ss" };

/** One character folded for comparing: lower case, accents removed. */
function foldChar(c: string): string {
  const f = c.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  return BASE[f] ?? f;
}

/** The folded text and, for each folded character, the index of its source character. */
function fold(s: string): { text: string; at: number[] } {
  let text = "";
  const at: number[] = [];
  let i = 0;
  for (const c of s) {
    const f = foldChar(c);
    text += f;
    for (let k = 0; k < f.length; k++) at.push(i);
    i += c.length;
  }
  return { text, at };
}

/** `s` folded for comparing: lower case, accents removed ("Łódź" → "lodz"). */
export function foldText(s: string): string {
  return fold(s).text;
}

/** Where `q` is found in `label`, in the label's own indexes: [start, end), or null. */
export function findMatch(label: string, q: string): [number, number] | null {
  const needle = fold(q.trim()).text;
  if (needle === "") return null;
  const { text, at } = fold(label);
  const i = text.indexOf(needle);
  if (i < 0) return null;
  const startAt = at[i] as number;
  const last = at[i + needle.length - 1] as number;
  // The end is after the whole source character of the last folded one.
  let end = last + (label.codePointAt(last)! > 0xffff ? 2 : 1);
  // Combining marks after it belong to the same letter.
  while (end < label.length && /\p{M}/u.test(label[end] as string)) end++;
  return [startAt, end];
}

/**
 * `label` cut into parts for drawing: the matched part marked. Without a match, one plain part.
 */
export function splitMatch(label: string, q: string): { text: string; match: boolean }[] {
  const m = findMatch(label, q);
  if (!m) return [{ text: label, match: false }];
  return [
    { text: label.slice(0, m[0]), match: false },
    { text: label.slice(m[0], m[1]), match: true },
    { text: label.slice(m[1]), match: false },
  ].filter((p) => p.text !== "");
}

/**
 * The suggestions that contain `q`, best first: starts with it, then a word starts with it, then
 * the rest, each in the list's order. Empty `q` gives the first `limit`. Exact duplicates are dropped.
 */
export function matchSuggestions(list: readonly string[], q: string, limit = 8): string[] {
  const seen = new Set<string>();
  const unique = list.filter((s) => !seen.has(s) && seen.add(s));
  const needle = fold(q.trim()).text;
  if (needle === "") return unique.slice(0, limit);
  const ranked: [number, number, string][] = [];
  unique.forEach((s, order) => {
    const text = fold(s).text;
    const i = text.indexOf(needle);
    if (i < 0) return;
    const rank = i === 0 ? 0 : /[^\p{L}\p{N}]/u.test(text[i - 1] as string) ? 1 : 2;
    ranked.push([rank, order, s]);
  });
  return ranked
    .sort((a, b) => a[0] - b[0] || a[1] - b[1])
    .slice(0, limit)
    .map((r) => r[2]);
}
