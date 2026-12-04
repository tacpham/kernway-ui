/**
 * Image geometry for ui-image (components.md 8.2), DOM-free. A crop is a rectangle in fractions of
 * the (turned) picture, 0…1 on each axis, so it holds whatever size the picture is shown at.
 */
export interface UiCrop {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** "16:9" → 16/9; "free" or nothing → null. */
export function aspectOf(text: unknown): number | null {
  const m = typeof text === "string" ? /^(\d+(?:\.\d+)?)[:/](\d+(?:\.\d+)?)$/.exec(text.trim()) : null;
  return m && Number(m[2]) > 0 && Number(m[1]) > 0 ? Number(m[1]) / Number(m[2]) : null;
}

/** The size after a turn of `quarter` × 90° clockwise. */
export function turnedSize(w: number, h: number, quarter: number): { w: number; h: number } {
  return quarter % 2 ? { w: h, h: w } : { w, h };
}

/** The largest size within maxW × maxH keeping the shape; never larger than it is. */
export function fitSize(w: number, h: number, maxW = Infinity, maxH = Infinity): { w: number; h: number } {
  const k = Math.min(1, maxW / w, maxH / h);
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
}

/** The largest crop of `aspect` (width / height in pixels) centred in a w × h picture; all of it when free. */
export function centreCrop(w: number, h: number, aspect: number | null): UiCrop {
  if (!aspect) return { x: 0, y: 0, w: 1, h: 1 };
  const fw = Math.min(1, (h * aspect) / w);
  const fh = Math.min(1, (w / aspect) / h);
  return { x: (1 - fw) / 2, y: (1 - fh) / 2, w: fw, h: fh };
}

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

/** The crop moved by dx, dy (fractions), kept inside the picture. */
export function moveCrop(c: UiCrop, dx: number, dy: number): UiCrop {
  return { ...c, x: clamp(c.x + dx, 0, 1 - c.w), y: clamp(c.y + dy, 0, 1 - c.h) };
}

/**
 * The crop grown or shrunk by dw (a fraction of the width) from its top-left corner, keeping `aspect`
 * (in pixels of a w × h picture) when set; at least `min` of the picture, never past its edges.
 */
export function resizeCrop(c: UiCrop, dw: number, dh: number, w: number, h: number, aspect: number | null, min = 0.05): UiCrop {
  let nw = clamp(c.w + dw, min, 1 - c.x);
  let nh = clamp(c.h + dh, min, 1 - c.y);
  if (aspect) {
    // Follow the larger change; then fit both inside.
    nh = (nw * w) / aspect / h;
    if (nh > 1 - c.y) {
      nh = 1 - c.y;
      nw = (nh * h * aspect) / w;
    }
    if (nh < min) {
      nh = min;
      nw = (nh * h * aspect) / w;
    }
  }
  return { ...c, w: nw, h: nh };
}

/** The crop in pixels of a w × h picture, whole pixels inside it. */
export function cropPixels(c: UiCrop, w: number, h: number): { x: number; y: number; w: number; h: number } {
  const x = clamp(Math.round(c.x * w), 0, w - 1);
  const y = clamp(Math.round(c.y * h), 0, h - 1);
  return { x, y, w: clamp(Math.round(c.w * w), 1, w - x), h: clamp(Math.round(c.h * h), 1, h - y) };
}

/** The type to send: PNG and WebP stay (they may be transparent), others become JPEG; `want` wins. */
export function outputType(type: string, want?: string): string {
  if (want === "image/jpeg" || want === "image/png" || want === "image/webp") return want;
  return type === "image/png" || type === "image/webp" ? type : "image/jpeg";
}
