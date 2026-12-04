/**
 * The person's column layout of a ui-table (components.md 2.4), with no DOM: which columns are
 * hidden, their order, their widths and which are pinned to the start or the end. It is kept per
 * resource in a `UiStateStore` as plain JSON; a saved layout naming columns the schema no longer has
 * is cleaned up when read, and new schema columns take their schema place.
 */
import type { UiTableColumn } from "./table-model.ts";

export type UiPinSide = "start" | "end";

export interface UiColumnLayout {
  hidden: string[];
  /** Every column's field, in the person's order. */
  order: string[];
  /** px, for the columns the person sized. */
  widths: Record<string, number>;
  pinned: Record<string, UiPinSide>;
}

/** The narrowest a column can be made, in px. */
export const UI_MIN_COLUMN = 48;

const record = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

/**
 * The layout from what was saved (`saved`: a layout, an older list of hidden fields, or nothing),
 * fitted to the schema's columns. At least one column stays shown.
 */
export function readLayout(columns: readonly UiTableColumn[], saved: unknown): UiColumnLayout {
  const fields = columns.map((c) => c.field);
  const known = new Set(fields);
  const s = Array.isArray(saved) ? { hidden: saved } : record(saved);
  const list = (v: unknown): string[] => (Array.isArray(v) ? v.filter((f): f is string => typeof f === "string" && known.has(f)) : []);
  const hidden = s["hidden"] !== undefined ? list(s["hidden"]) : columns.filter((c) => c.hidden).map((c) => c.field);
  if (hidden.length >= fields.length && fields[0]) hidden.splice(hidden.indexOf(fields[0]), 1);
  // Saved order first; a column added to the schema since goes after its schema neighbour.
  const order = [...new Set(list(s["order"]))];
  fields.forEach((f, i) => {
    if (order.includes(f)) return;
    const after = i > 0 ? order.indexOf(fields[i - 1]!) : -1;
    order.splice(after + 1, 0, f);
  });
  const widths: Record<string, number> = {};
  for (const [f, w] of Object.entries(record(s["widths"]))) if (known.has(f) && typeof w === "number" && w > 0) widths[f] = Math.max(UI_MIN_COLUMN, Math.round(w));
  const pinned: Record<string, UiPinSide> = {};
  for (const [f, p] of Object.entries(record(s["pinned"]))) if (known.has(f) && (p === "start" || p === "end")) pinned[f] = p;
  return { hidden, order, widths, pinned };
}

/** What to keep: undefined when the layout is the schema's own (nothing to save). */
export function layoutToSave(columns: readonly UiTableColumn[], layout: UiColumnLayout): UiColumnLayout | undefined {
  const plain = readLayout(columns, undefined);
  const same =
    JSON.stringify([...layout.hidden].sort()) === JSON.stringify([...plain.hidden].sort()) &&
    layout.order.join() === plain.order.join() &&
    Object.keys(layout.widths).length === 0 &&
    Object.keys(layout.pinned).length === 0;
  return same ? undefined : layout;
}

/** The shown columns in display order: pinned to the start first, then the rest, then pinned to the end. */
export function shownColumns<C extends UiTableColumn>(columns: readonly C[], layout: UiColumnLayout): C[] {
  const by = new Map(columns.map((c) => [c.field, c]));
  const shown = layout.order.filter((f) => !layout.hidden.includes(f)).map((f) => by.get(f)).filter((c): c is C => c !== undefined);
  const side = (c: C): number => (layout.pinned[c.field] === "start" ? 0 : layout.pinned[c.field] === "end" ? 2 : 1);
  return shown.map((c, i) => [c, i] as const).sort((a, b) => side(a[0]) - side(b[0]) || a[1] - b[1]).map(([c]) => c);
}

/** `field` moved one place among the shown columns (`by` -1 or 1), staying on its pinned side. */
export function moveColumn(columns: readonly UiTableColumn[], layout: UiColumnLayout, field: string, by: -1 | 1): UiColumnLayout {
  const shown = shownColumns(columns, layout).map((c) => c.field);
  const i = shown.indexOf(field);
  const other = shown[i + by];
  if (i < 0 || other === undefined || layout.pinned[other] !== layout.pinned[field]) return layout;
  const order = [...layout.order];
  const a = order.indexOf(field);
  const b = order.indexOf(other);
  [order[a], order[b]] = [order[b]!, order[a]!];
  return { ...layout, order };
}

/** `field` moved to place `to` among the shown columns, as far as its pinned side allows. */
export function moveColumnTo(columns: readonly UiTableColumn[], layout: UiColumnLayout, field: string, to: number): UiColumnLayout {
  let next = layout;
  for (;;) {
    const at = shownColumns(columns, next).findIndex((c) => c.field === field);
    if (at === to || at < 0) return next;
    const moved = moveColumn(columns, next, field, at < to ? 1 : -1);
    if (moved === next) return next;
    next = moved;
  }
}

/** `field` `px` wide (at least UI_MIN_COLUMN); `px` null goes back to the natural width. */
export function resizeColumn(layout: UiColumnLayout, field: string, px: number | null): UiColumnLayout {
  const widths = { ...layout.widths };
  if (px === null) delete widths[field];
  else widths[field] = Math.max(UI_MIN_COLUMN, Math.round(px));
  return { ...layout, widths };
}

/** `field` pinned to a side, or unpinned (null). */
export function pinColumn(layout: UiColumnLayout, field: string, side: UiPinSide | null): UiColumnLayout {
  const pinned = { ...layout.pinned };
  if (side === null) delete pinned[field];
  else pinned[field] = side;
  return { ...layout, pinned };
}

/** `field` hidden or shown; the last shown column cannot be hidden. */
export function toggleColumn(layout: UiColumnLayout, field: string): UiColumnLayout {
  if (layout.hidden.includes(field)) return { ...layout, hidden: layout.hidden.filter((f) => f !== field) };
  if (layout.hidden.length >= layout.order.length - 1) return layout;
  return { ...layout, hidden: [...layout.hidden, field] };
}

/**
 * Where pinned columns stick, in px from their side: each one after the widths of those pinned
 * before it (`widths`: the drawn widths of the shown columns, in display order). Unpinned: null.
 */
export function pinOffsets(shown: readonly UiTableColumn[], layout: UiColumnLayout, widths: readonly number[]): (number | null)[] {
  const out: (number | null)[] = shown.map(() => null);
  let start = 0;
  shown.forEach((c, i) => {
    if (layout.pinned[c.field] !== "start") return;
    out[i] = start;
    start += widths[i] ?? 0;
  });
  let end = 0;
  for (let i = shown.length - 1; i >= 0; i--) {
    if (layout.pinned[shown[i]!.field] !== "end") continue;
    out[i] = end;
    end += widths[i] ?? 0;
  }
  return out;
}
