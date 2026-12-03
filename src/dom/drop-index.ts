/**
 * Where a dragged item lands, with no DOM: `others` are the centres of the other items (in order,
 * along the drag axis), `at` is the dragged item's centre now. The result is the dragged item's new
 * index among all items.
 */
export function dropIndex(others: readonly number[], at: number): number {
  let i = 0;
  while (i < others.length && (others[i] as number) < at) i++;
  return i;
}

/** How far (px per frame) to scroll when the pointer is `edge` px or less from a scroll box's edge. */
export function edgeScroll(pos: number, start: number, end: number, edge = 48, max = 16): number {
  if (pos < start + edge) return -Math.ceil(max * Math.min(1, (start + edge - pos) / edge));
  if (pos > end - edge) return Math.ceil(max * Math.min(1, (pos - (end - edge)) / edge));
  return 0;
}
