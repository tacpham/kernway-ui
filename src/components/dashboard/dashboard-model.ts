/**
 * The parts of ui-dashboard that need no DOM: a layout is the tiles in order, each with its width
 * (columns of the grid) and height (rows), shown or hidden.
 */

export interface UiTileLayout {
  id: string;
  /** Columns taken, 1 to the grid's count. */
  span: number;
  /** Rows taken, 1 to MAX_ROWS. */
  rows: number;
  hidden?: boolean;
}

export const MAX_ROWS = 6;

const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, Math.round(n)));

/** A tile's size kept inside the grid. */
export function fit(t: UiTileLayout, columns: number): UiTileLayout {
  return { ...t, span: clamp(t.span, 1, columns), rows: clamp(t.rows, 1, MAX_ROWS) };
}

/**
 * A saved layout over the declared one: the saved order and sizes for the tiles that still exist,
 * then the tiles declared since, as declared; saved entries of tiles that are gone are dropped.
 */
export function merge(declared: readonly UiTileLayout[], saved: readonly Partial<UiTileLayout>[] | null | undefined, columns: number): UiTileLayout[] {
  const own = new Map(declared.map((t) => [t.id, t] as const));
  const out: UiTileLayout[] = [];
  const seen = new Set<string>();
  for (const s of Array.isArray(saved) ? saved : []) {
    const base = typeof s?.id === "string" ? own.get(s.id) : undefined;
    if (!base || seen.has(base.id)) continue;
    seen.add(base.id);
    out.push(fit({ id: base.id, span: Number(s.span) || base.span, rows: Number(s.rows) || base.rows, ...(s.hidden === true ? { hidden: true } : {}) }, columns));
  }
  for (const t of declared) if (!seen.has(t.id)) out.push(fit(t, columns));
  return out;
}

/** Tile `id` moved to place `to` among all tiles. */
export function move(layout: readonly UiTileLayout[], id: string, to: number): UiTileLayout[] {
  const from = layout.findIndex((t) => t.id === id);
  if (from < 0) return [...layout];
  const out = [...layout];
  const [tile] = out.splice(from, 1);
  out.splice(clamp(to, 0, out.length), 0, tile!);
  return out;
}

/** Tile `id` one place earlier (-1) or later (+1) among the shown tiles (hidden ones are stepped over). */
export function step(layout: readonly UiTileLayout[], id: string, by: -1 | 1): UiTileLayout[] {
  const shown = layout.filter((t) => !t.hidden);
  const at = shown.findIndex((t) => t.id === id);
  const other = shown[at + by];
  if (at < 0 || !other) return [...layout];
  return move(layout, id, layout.findIndex((t) => t.id === other.id));
}

/** Tile `id` with `change` applied (size kept inside the grid). */
export function update(layout: readonly UiTileLayout[], id: string, change: Partial<Omit<UiTileLayout, "id">>, columns: number): UiTileLayout[] {
  return layout.map((t) => (t.id === id ? fit({ ...t, ...change }, columns) : t));
}

/** The layout as saved: the changes from the declared one are all a saved layout needs, but the whole is simpler to read. */
export function saved(layout: readonly UiTileLayout[]): UiTileLayout[] {
  return layout.map((t) => ({ id: t.id, span: t.span, rows: t.rows, ...(t.hidden ? { hidden: true } : {}) }));
}
