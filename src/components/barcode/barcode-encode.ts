/**
 * Barcode encoders, DOM-free: text → bar widths (dark first, then alternating), in modules.
 * - Code 128: any printable ASCII; runs of digits are packed two per symbol (code set C), the rest
 *   use code set B; a check symbol (mod 103) and the stop pattern close it.
 * - EAN-13: 12 digits (the check digit is added) or 13 (the check digit is checked); the first digit
 *   sets the parity of the left half.
 */

// The 107 Code 128 symbols as bar / space widths (values 0–106; 103–105 start A/B/C, 106 stop).
const C128 =
  "212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 123122 123221 223211 221132 221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 232121 111323 131123 131321 112313 132113 132311 211313 231113 231311 112133 112331 132131 113123 113321 133121 313121 211331 231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 314111 221411 431111 111224 111422 121124 121421 141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 214121 412121 111143 111341 131141 114113 114311 411113 411311 113141 114131 311141 411131 211412 211214 211232 2331112".split(
    " ",
  );

const START_B = 104;
const START_C = 105;
const TO_B = 100;
const TO_C = 99;

/** The symbol values of `text` in Code 128 (start, data, check), without the stop. */
export function code128Values(text: string): number[] {
  for (const ch of text) if (ch.charCodeAt(0) < 32 || ch.charCodeAt(0) > 126) throw new RangeError(`UI1502: Code 128 takes printable ASCII only, not "${ch}"`);
  if (!text) throw new RangeError("UI1502: nothing to encode");
  const digitsAt = (i: number): number => {
    let n = 0;
    while (i + n < text.length && /\d/.test(text[i + n]!)) n++;
    return n;
  };
  const out: number[] = [];
  let i = 0;
  // Set C pays off for 4 or more digits at the start or end, 6 or more in the middle.
  let inC = digitsAt(0) >= 4 || (digitsAt(0) === text.length && text.length % 2 === 0);
  out.push(inC ? START_C : START_B);
  while (i < text.length) {
    const run = digitsAt(i);
    if (inC) {
      if (run >= 2) {
        out.push(Number(text.slice(i, i + 2)));
        i += 2;
        continue;
      }
      out.push(TO_B);
      inC = false;
      continue;
    }
    if (run >= 6 || (run >= 4 && i + run === text.length)) {
      // An odd run keeps its first digit in set B.
      if (run % 2) {
        out.push(text.charCodeAt(i) - 32);
        i++;
      }
      out.push(TO_C);
      inC = true;
      continue;
    }
    out.push(text.charCodeAt(i) - 32);
    i++;
  }
  out.push(out.reduce((sum, v, k) => sum + v * Math.max(1, k), 0) % 103);
  return out;
}

/** Bar and space widths of `text` in Code 128 (dark first). */
export function code128(text: string): number[] {
  return [...code128Values(text), 106].flatMap((v) => [...C128[v]!].map(Number));
}

/** The EAN-13 check digit of 12 digits. */
export function ean13Check(digits: string): number {
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(digits[i]) * (i % 2 ? 3 : 1);
  return (10 - (sum % 10)) % 10;
}

const L = ["0001101", "0011001", "0010011", "0111101", "0100011", "0110001", "0101111", "0111011", "0110111", "0001011"];
const G = ["0100111", "0110011", "0011011", "0100001", "0011101", "0111001", "0000101", "0010001", "0001001", "0010111"];
const R = L.map((p) => [...p].map((b) => (b === "1" ? "0" : "1")).join(""));
const PARITY = ["LLLLLL", "LLGLGG", "LLGGLG", "LLGGGL", "LGLLGG", "LGGLLG", "LGGGLL", "LGLGLG", "LGLGGL", "LGGLGL"];

/** The 13 digits of an EAN-13 (the check digit added to 12, or checked on 13); throws when wrong. */
export function ean13Digits(text: string): string {
  const t = text.replace(/[\s-]/g, "");
  if (!/^\d{12,13}$/.test(t)) throw new RangeError(`UI1503: an EAN-13 has 12 or 13 digits, not "${text}"`);
  const check = ean13Check(t);
  if (t.length === 13 && Number(t[12]) !== check) throw new RangeError(`UI1503: the check digit of "${text}" should be ${check}`);
  return t.slice(0, 12) + check;
}

/** The 95 modules of an EAN-13 ("1" dark), guards included. */
export function ean13Modules(text: string): string {
  const d = ean13Digits(text);
  const parity = PARITY[Number(d[0])]!;
  let out = "101";
  for (let i = 1; i <= 6; i++) out += (parity[i - 1] === "L" ? L : G)[Number(d[i])]!;
  out += "01010";
  for (let i = 7; i <= 12; i++) out += R[Number(d[i])]!;
  return out + "101";
}

/** Module runs ("1110011" → [3, 2, 2]), dark first. */
export function runs(modules: string): number[] {
  const out: number[] = [];
  for (const m of modules.match(/1+|0+/g) ?? []) out.push(m.length);
  return out;
}
