/**
 * Colours for ui-color (components.md 9.6), DOM-free: a code typed as `#rgb`, `#rrggbb`, `rgb(…)` or
 * `hsl(…)` → `#rrggbb` (lower case), the form a colour is stored in; and its contrast with white
 * and black, to pick the text on a swatch.
 */
const hex2 = (n: number): string => Math.round(Math.min(255, Math.max(0, n))).toString(16).padStart(2, "0");

export function rgbToHex(r: number, g: number, b: number): string {
  return `#${hex2(r)}${hex2(g)}${hex2(b)}`;
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const k = (n: number): number => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number): number => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [f(0) * 255, f(8) * 255, f(4) * 255];
}

/** `#rrggbb` from a typed code, or null when it is not one. */
export function normalizeColor(text: string): string | null {
  const t = text.trim().toLowerCase();
  let m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/.exec(t);
  if (m) {
    const h = m[1]!;
    return `#${h.length === 3 ? [...h].map((c) => c + c).join("") : h}`;
  }
  const num = String.raw`\s*(-?\d+(?:\.\d+)?)(%?)\s*`;
  m = new RegExp(`^rgba?\\(${num}[,\\s]${num}[,\\s]${num}(?:[,/]\\s*[\\d.]+%?\\s*)?\\)$`).exec(t);
  if (m) {
    const ch = (v: string, pct: string): number => (pct ? (Number(v) * 255) / 100 : Number(v));
    return rgbToHex(ch(m[1]!, m[2]!), ch(m[3]!, m[4]!), ch(m[5]!, m[6]!));
  }
  m = /^hsla?\(\s*(-?\d+(?:\.\d+)?)(?:deg)?\s*[,\s]\s*(\d+(?:\.\d+)?)%\s*[,\s]\s*(\d+(?:\.\d+)?)%\s*(?:[,/]\s*[\d.]+%?\s*)?\)$/.exec(t);
  if (m) {
    const [r, g, b] = hslToRgb(((Number(m[1]) % 360) + 360) % 360, Number(m[2]) / 100, Number(m[3]) / 100);
    return rgbToHex(r, g, b);
  }
  return null;
}

/** Relative luminance (WCAG 2) of `#rrggbb`. */
export function luminance(hex: string): number {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
}

/** The contrast ratio of two colours (1…21). */
export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p) as [number, number];
  return (x + 0.05) / (y + 0.05);
}

/** Black or white, whichever reads better on `hex`. */
export const inkOn = (hex: string): "#000000" | "#ffffff" => (contrast(hex, "#000000") >= contrast(hex, "#ffffff") ? "#000000" : "#ffffff");

/** `#rrggbb` → hue (0–360), saturation and value (0–1), for the drawn picker's area and hue bar. */
export function hexToHsv(hex: string): { h: number; s: number; v: number } {
  const n = normalizeColor(hex) ?? "#000000";
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(n.slice(i, i + 2), 16) / 255) as [number, number, number];
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  let h = 0;
  if (d) h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: (h * 60) % 360, s: max ? d / max : 0, v: max };
}

/** Hue (0–360), saturation and value (0–1) → `#rrggbb`. */
export function hsvToHex(h: number, s: number, v: number): string {
  const f = (n: number): number => {
    const k = (n + h / 60) % 6;
    return Math.round((v - v * s * Math.max(0, Math.min(k, 4 - k, 1))) * 255);
  };
  return rgbToHex(f(5), f(3), f(1));
}
