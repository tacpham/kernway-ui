/**
 * Zoom and pan of a picture in a box (components.md 8.3), DOM-free. The picture is fitted in the box
 * (contain) and centred at scale 1; `x`, `y` move it from the centre in box pixels; it never shows
 * past its edges while it is larger than the box.
 */
export interface UiZoom {
  scale: number;
  x: number;
  y: number;
}

export const MAX_SCALE = 8;
export const NO_ZOOM: UiZoom = { scale: 1, x: 0, y: 0 };

/** The picture's size at scale 1 in a box (contained, never enlarged past `upscale`). */
export function fitted(boxW: number, boxH: number, imgW: number, imgH: number, upscale = true): { w: number; h: number } {
  const k = Math.min(boxW / imgW, boxH / imgH, upscale ? Infinity : 1);
  return { w: imgW * k, h: imgH * k };
}

/** `z` kept within reach: the scale in [1, max], the picture covering the box where it can. */
export function clampZoom(z: UiZoom, boxW: number, boxH: number, fitW: number, fitH: number, max = MAX_SCALE): UiZoom {
  const scale = Math.min(max, Math.max(1, z.scale));
  const mx = Math.max(0, (fitW * scale - boxW) / 2);
  const my = Math.max(0, (fitH * scale - boxH) / 2);
  return { scale, x: Math.min(mx, Math.max(-mx, z.x)), y: Math.min(my, Math.max(-my, z.y)) };
}

/** Zoom by `factor` keeping the point (px, py), in box pixels from the box's centre, where it is. */
export function zoomAt(z: UiZoom, factor: number, px: number, py: number, boxW: number, boxH: number, fitW: number, fitH: number, max = MAX_SCALE): UiZoom {
  const scale = Math.min(max, Math.max(1, z.scale * factor));
  const k = scale / z.scale;
  return clampZoom({ scale, x: px - (px - z.x) * k, y: py - (py - z.y) * k }, boxW, boxH, fitW, fitH, max);
}

/** Moved by dx, dy box pixels. */
export function panBy(z: UiZoom, dx: number, dy: number, boxW: number, boxH: number, fitW: number, fitH: number): UiZoom {
  return clampZoom({ ...z, x: z.x + dx, y: z.y + dy }, boxW, boxH, fitW, fitH, Infinity);
}

/** The scale step of the buttons and keys: × √2, so two presses double. */
export const STEP = Math.SQRT2;
