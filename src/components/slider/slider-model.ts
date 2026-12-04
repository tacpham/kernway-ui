/** Slider arithmetic for ui-slider (components.md 9.4), DOM-free. */

/** `v` on the step grid from `min`, inside [min, max] (binary fractions rounded away: 0.1 + 0.2 → 0.3). */
export function snap(v: number, min: number, max: number, step: number): number {
  // The last step at or below max (as a native range input does when max is off the grid).
  const last = Math.floor((max - min) / step + 1e-9);
  const n = Math.min(last, Math.round((Math.min(max, Math.max(min, v)) - min) / step));
  const out = min + n * step;
  const digits = Math.max(0, ...[step, min].map((x) => (String(x).split(".")[1] ?? "").length));
  return Number(out.toFixed(digits));
}

/** Where `v` stands from min to max, 0…100. */
export const percentOf = (v: number, min: number, max: number): number => (max === min ? 0 : ((v - min) / (max - min)) * 100);

/** The tick marks: every step when there are at most `most` of them, else none; or the values given. */
export function ticksOf(min: number, max: number, step: number, given: boolean | number[] | undefined, most = 20): number[] {
  if (Array.isArray(given)) return given.filter((v) => v >= min && v <= max);
  if (!given) return [];
  const count = Math.floor((max - min) / step);
  if (count > most) return [];
  return Array.from({ length: count + 1 }, (_, i) => snap(min + i * step, min, max, step));
}
