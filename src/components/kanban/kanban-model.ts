/**
 * The arithmetic of ui-kanban (components.md 13), DOM-free: the rank a card takes between two
 * others, where a card lands after a move, and a column's state against its limit.
 */

/**
 * A rank between `before` and `after` (either may be missing: the top or the end of a column). Ranks
 * are numbers; halving leaves room for about 50 moves between the same two cards, after which the
 * server renumbers the column (backend-contract: a rank is only an order).
 */
export function rankBetween(before?: number, after?: number): number {
  const b = typeof before === "number" && Number.isFinite(before) ? before : undefined;
  const a = typeof after === "number" && Number.isFinite(after) ? after : undefined;
  if (b !== undefined && a !== undefined) return b + (a - b) / 2;
  if (b !== undefined) return b + 1;
  if (a !== undefined) return a - 1;
  return 0;
}

/** A column against its limit: under, at (full) or over; none without a limit. */
export function limitState(count: number, limit?: number): "under" | "at" | "over" | undefined {
  if (!limit || limit < 0) return undefined;
  return count > limit ? "over" : count === limit ? "at" : "under";
}

/**
 * Moves `item` from its list to list `to` at `index` (among that list's other items), in a copy of
 * `lists` (keyed by column). Returns the new lists, or null when `item` is in none.
 */
export function moveItem<T>(lists: ReadonlyMap<string, readonly T[]>, item: T, to: string, index: number): Map<string, T[]> | null {
  let found = false;
  const out = new Map<string, T[]>();
  for (const [key, list] of lists) {
    out.set(key, list.filter((x) => (x === item ? ((found = true), false) : true)));
  }
  if (!found) return null;
  const target = out.get(to) ?? [];
  target.splice(Math.max(0, Math.min(index, target.length)), 0, item);
  out.set(to, target);
  return out;
}
