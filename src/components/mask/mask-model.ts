/**
 * Input masks (components.md 9.1), DOM-free. A mask is a pattern of slots and literals:
 * `9` a digit, `a` a letter, `A` a letter made upper case, `*` a letter or digit; `\` makes the next
 * character a literal; anything else is a literal ("99/99/9999", "AA-9999-*", "(999) 999-9999").
 * The raw value is what went into the slots; the text is the raw value with the literals around it.
 */
export type UiMaskToken = { slot: "9" | "a" | "A" | "*" } | { literal: string };

export function parseMask(mask: string): UiMaskToken[] {
  const out: UiMaskToken[] = [];
  for (let i = 0; i < mask.length; i++) {
    const c = mask[i]!;
    if (c === "\\" && i + 1 < mask.length) out.push({ literal: mask[++i]! });
    else if (c === "9" || c === "a" || c === "A" || c === "*") out.push({ slot: c });
    else out.push({ literal: c });
  }
  return out;
}

/** How many characters the raw value holds when full. */
export const slotCount = (tokens: readonly UiMaskToken[]): number => tokens.filter((t) => "slot" in t).length;

/** The character as the slot keeps it, or null when it does not fit. */
export function fit(slot: "9" | "a" | "A" | "*", ch: string): string | null {
  if (slot === "9") return /\p{Nd}/u.test(ch) ? String(Number(ch.normalize("NFKC"))) : null;
  if (slot === "*") return /[\p{L}\p{Nd}]/u.test(ch) ? ch : null;
  if (!/\p{L}/u.test(ch)) return null;
  return slot === "A" ? ch.toLocaleUpperCase() : ch;
}

/**
 * The raw value in `text`: each character fills the next slot it fits; a literal of the mask where
 * it stands is passed over (typed or not); other characters are dropped. Pasting "12.03.2026" into
 * "99/99/9999" gives "12032026".
 */
export function rawOf(tokens: readonly UiMaskToken[], text: string): string {
  let raw = "";
  let at = 0;
  for (const ch of text) {
    if (at >= tokens.length) break;
    const here = tokens[at]!;
    if ("literal" in here && here.literal === ch) {
      at++;
      continue;
    }
    while (at < tokens.length && "literal" in tokens[at]!) at++;
    const t = tokens[at];
    if (!t || !("slot" in t)) break;
    const kept = fit(t.slot, ch);
    if (kept === null) continue;
    raw += kept;
    at++;
  }
  return raw;
}

/** The raw value with the mask's literals, up to the next empty slot ("12" in "99/99" is "12/"). */
export function formatMask(tokens: readonly UiMaskToken[], raw: string): string {
  if (!raw) return "";
  let text = "";
  let i = 0;
  for (const t of tokens) {
    if ("literal" in t) text += t.literal;
    else if (i < raw.length) text += raw[i++];
    else break;
  }
  return text;
}

/** The placeholder: each slot as `_` (or `blank`), the literals as they are. */
export const maskPlaceholder = (tokens: readonly UiMaskToken[], blank = "_"): string => tokens.map((t) => ("literal" in t ? t.literal : blank)).join("");

/** The position in the formatted text just after the `n`-th raw character (and the literals after it). */
export function caretAfter(tokens: readonly UiMaskToken[], raw: string, n: number): number {
  const length = formatMask(tokens, raw).length;
  let seen = 0;
  let pos = 0;
  for (const t of tokens) {
    if ("slot" in t) {
      if (seen === n) break;
      seen++;
    }
    pos++;
  }
  return Math.min(pos, length);
}

/** How many raw characters stand before position `pos` of the text. */
export function rawBefore(tokens: readonly UiMaskToken[], pos: number): number {
  return tokens.slice(0, pos).filter((t) => "slot" in t).length;
}
