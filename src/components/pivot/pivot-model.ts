/**
 * ui-pivot's numbers (components.md 2.10), DOM-free: one value (a field's sum, average, min, max,
 * or the row count) by two group fields, the rows and the columns. Three grouped requests
 * (`limit=0`, backend-contract.md 2) give the cells, the row totals and the column totals (with the
 * grand total), so every total is the server's own (an average of averages would be wrong).
 */
import type { UiAggregateOp, UiGroup, UiListQuery, UiPage } from "../../data/types.ts";

export type UiPivotKey = string | number | boolean | null;

export interface UiPivotValue {
  field: string;
  op: UiAggregateOp;
}

export interface UiPivotData {
  rows: UiPivotKey[];
  columns: UiPivotKey[];
  /** By `cellKey(row, column)`. */
  cells: Map<string, number>;
  rowTotals: Map<string, number>;
  columnTotals: Map<string, number>;
  total: number | null;
}

export const keyOf = (k: UiPivotKey): string => JSON.stringify(k);
export const cellKey = (row: UiPivotKey, column: UiPivotKey): string => JSON.stringify([row, column]);

/** "total:sum" → the value; "count" → the row count (on the row key). */
export function parseValue(text: string, rowKey = "id"): UiPivotValue {
  const [field = "", op = "sum"] = text.trim().split(":");
  return field === "count" ? { field: rowKey, op: "count" } : { field, op: op as UiAggregateOp };
}

/** The three list queries: cells, row totals, column totals (each `limit=0`). */
export function pivotQueries(rows: UiGroup, columns: UiGroup, value: UiPivotValue): [UiListQuery, UiListQuery, UiListQuery] {
  const aggregate = [value];
  const q = (group: UiGroup[]): UiListQuery => ({ group, aggregate, offset: 0, limit: 0 });
  return [q([rows, columns]), q([rows]), q([columns])];
}

/** The pivot from the three answers, rows and columns in the server's key order. */
export function pivotFrom(cells: UiPage, byRow: UiPage, byColumn: UiPage, value: UiPivotValue): UiPivotData {
  const of = (a: Record<string, Partial<Record<UiAggregateOp, number>>>): number | undefined => a[value.field]?.[value.op];
  const out: UiPivotData = { rows: [], columns: [], cells: new Map(), rowTotals: new Map(), columnTotals: new Map(), total: byColumn.aggregates ? (of(byColumn.aggregates) ?? null) : null };
  for (const g of byRow.groups ?? []) {
    const k = g.key[0] ?? null;
    out.rows.push(k);
    const v = of(g.aggregates);
    if (v !== undefined) out.rowTotals.set(keyOf(k), v);
  }
  for (const g of byColumn.groups ?? []) {
    const k = g.key[0] ?? null;
    out.columns.push(k);
    const v = of(g.aggregates);
    if (v !== undefined) out.columnTotals.set(keyOf(k), v);
  }
  for (const g of cells.groups ?? []) {
    const v = of(g.aggregates);
    if (v !== undefined) out.cells.set(cellKey(g.key[0] ?? null, g.key[1] ?? null), v);
  }
  return out;
}

/** The largest cell (for shading), 0 when there is none. */
export function largest(p: UiPivotData): number {
  let most = 0;
  for (const v of p.cells.values()) if (Math.abs(v) > most) most = Math.abs(v);
  return most;
}
