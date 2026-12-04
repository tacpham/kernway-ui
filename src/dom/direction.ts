/**
 * Writing direction for keys (architecture.md 8): in a right-to-left page the arrow that points to
 * the start of the line is ArrowRight, so code that means "previous / next along the line" asks
 * `inlineKey` instead of reading `e.key` for the two inline arrows.
 */
export const isRtl = (el: Element): boolean => getComputedStyle(el).direction === "rtl";

/** `key` with ArrowLeft and ArrowRight swapped when `el` is laid out right to left. */
export function inlineKey(key: string, el: Element): string {
  if (key !== "ArrowLeft" && key !== "ArrowRight") return key;
  if (!isRtl(el)) return key;
  return key === "ArrowLeft" ? "ArrowRight" : "ArrowLeft";
}
