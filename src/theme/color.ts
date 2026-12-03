/**
 * Colour maths for themes and charts, DOM-free: sRGB hex <-> OKLCH, the two ways a browser may bring an
 * out-of-gamut colour back into sRGB, and WCAG contrast. Formulas: Ottosson's OKLab and CSS Color 4.
 */
export type Rgb = readonly [number, number, number]; // gamma-encoded sRGB, 0..1, may be out of range
export interface Oklch { l: number; c: number; h: number }

const toLinear = (v: number): number => (Math.abs(v) <= 0.04045 ? v / 12.92 : Math.sign(v) * ((Math.abs(v) + 0.055) / 1.055) ** 2.4);
const fromLinear = (v: number): number => (Math.abs(v) <= 0.0031308 ? v * 12.92 : Math.sign(v) * (1.055 * Math.abs(v) ** (1 / 2.4) - 0.055));

export function hexToRgb(hex: string): Rgb {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) throw new Error(`not a #rrggbb colour: ${hex}`);
  const n = parseInt(m[1]!, 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

export function rgbToHex(rgb: Rgb): string {
  return `#${rgb.map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, "0")).join("")}`;
}

export function rgbToOklch(rgb: Rgb): Oklch {
  const [r, g, b] = rgb.map(toLinear) as [number, number, number];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  const h = (Math.atan2(B, A) * 180) / Math.PI;
  return { l: L, c: Math.hypot(A, B), h: h < 0 ? h + 360 : h };
}

/** OKLCH -> sRGB without any gamut handling (channels may fall outside 0..1). */
export function oklchToRgb({ l: L, c, h }: Oklch): Rgb {
  const A = c * Math.cos((h * Math.PI) / 180);
  const B = c * Math.sin((h * Math.PI) / 180);
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
  const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
  const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
  return [
    fromLinear(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    fromLinear(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    fromLinear(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  ];
}

const inGamut = (rgb: Rgb, eps = 1e-6): boolean => rgb.every((v) => v >= -eps && v <= 1 + eps);
const clip = (rgb: Rgb): Rgb => rgb.map((v) => Math.min(1, Math.max(0, v))) as unknown as Rgb;

/** What a browser that clips channels shows. */
export const clipToSrgb = (c: Oklch): Rgb => clip(oklchToRgb(c));

/** What a browser following CSS Color 4 gamut mapping shows: lower chroma until the clipped colour is close. */
export function mapToSrgb(c: Oklch): Rgb {
  if (c.l >= 1) return [1, 1, 1];
  if (c.l <= 0) return [0, 0, 0];
  if (inGamut(oklchToRgb(c))) return clip(oklchToRgb(c));
  const JND = 0.02;
  const deltaEOK = (a: Oklch, b: Oklch): number => {
    const ax = a.c * Math.cos((a.h * Math.PI) / 180), ay = a.c * Math.sin((a.h * Math.PI) / 180);
    const bx = b.c * Math.cos((b.h * Math.PI) / 180), by = b.c * Math.sin((b.h * Math.PI) / 180);
    return Math.hypot(a.l - b.l, ax - bx, ay - by);
  };
  let lo = 0;
  let hi = c.c;
  let current = clip(oklchToRgb(c));
  if (deltaEOK(rgbToOklch(current), c) < JND) return current;
  while (hi - lo > 0.0001) {
    const mid = (lo + hi) / 2;
    const candidate = { ...c, c: mid };
    const raw = oklchToRgb(candidate);
    if (inGamut(raw)) {
      lo = mid;
      continue;
    }
    current = clip(raw);
    const e = deltaEOK(rgbToOklch(current), candidate);
    if (e < JND) {
      if (JND - e < 0.0001) return current;
      lo = mid;
    } else hi = mid;
  }
  return clip(oklchToRgb({ ...c, c: lo }));
}

/** WCAG 2 relative luminance. */
export function luminance(rgb: Rgb): number {
  const [r, g, b] = clip(rgb).map(toLinear) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG 2 contrast ratio, 1..21. */
export function contrast(a: Rgb, b: Rgb): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p) as [number, number];
  return (x + 0.05) / (y + 0.05);
}
