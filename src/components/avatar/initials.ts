// Initials and a steady colour for ui-avatar (DOM-free).

/** "Ann Lee" → "AL", "ann" → "A", "Zoë van der Berg" → "ZB"; whole letters, never half an emoji. */
export function initials(name: string, locale = "en"): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "";
  const first = (w: string): string => {
    const seg = new Intl.Segmenter(locale, { granularity: "grapheme" }).segment(w)[Symbol.iterator]().next().value;
    return seg ? seg.segment : "";
  };
  const picked = words.length === 1 ? [words[0] as string] : [words[0] as string, words[words.length - 1] as string];
  return picked.map(first).join("").toLocaleUpperCase(locale);
}

/** The same name always gets the same one of `count` colours. */
export function colourIndex(name: string, count: number): number {
  let h = 0;
  for (const c of name.trim().toLowerCase()) h = (h * 31 + (c.codePointAt(0) ?? 0)) >>> 0;
  return h % count;
}
