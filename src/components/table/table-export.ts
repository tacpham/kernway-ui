/**
 * Export of table rows on the client (components.md 2.7): CSV, TSV, JSON, the clipboard (XLSX: table-xlsx.ts). No DOM here:
 * the table gathers the rows (`gatherRows`) and saves the text.
 * - Columns: those shown, in their order; titles in the first line.
 * - Values: numbers stay numbers (a dot for decimals, no grouping) so a spreadsheet reads them as
 *   numbers; dates stay ISO; enum and yes/no become their labels.
 * - CSV starts with a BOM, so Excel opens non-ASCII text right.
 * - Formula injection: a text cell starting with = + - @, a tab or a CR gets a leading ' .
 * - Above `UI_EXPORT_LIMIT` rows the client stops: that size is a server job (backend-contract.md 9).
 */
import type { UiId, UiListQuery, UiPage, UiRecord } from "../../data/types.ts";
import { cellText, type UiResolvedColumn, type UiSelectionRequest } from "./table-model.ts";

/** A built-in format, or the name of a registered exporter (table-exporters.ts). */
export type UiExportFormat = "csv" | "tsv" | "xlsx" | "json" | "print" | "clipboard" | (string & {});

export const UI_EXPORT_LIMIT = 10_000;

/** A text cell that a spreadsheet would run as a formula gets a leading quote. */
export function guardFormula(text: string): string {
  return /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
}

/** The value of a cell for a file: numbers as numbers, labels for enums and booleans, else text. */
export function exportValue(value: unknown, column: UiResolvedColumn, yesNo: [string, string]): string | number | boolean | null {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value === "number") return value;
  const labels = (column.schema["x-ui-options"] as { labels?: Record<string, string> } | undefined)?.labels;
  if (typeof value === "boolean" && !labels) return value;
  if (typeof value === "string" && (column.schema.format === "date" || column.schema.format === "date-time") && !labels) return value;
  return cellText(value, column, "en", yesNo);
}

/** Rows as CSV (`,`, quoted when needed, BOM) or TSV (tabs; tabs and line breaks in a cell become spaces). */
export function toDelimited(rows: readonly UiRecord[], columns: readonly UiResolvedColumn[], sep: "," | "\t", yesNo: [string, string] = ["Yes", "No"]): string {
  const cell = (v: string | number | boolean | null): string => {
    if (v === null) return "";
    if (typeof v !== "string") return String(v);
    const text = guardFormula(v);
    if (sep === "\t") return text.replace(/[\t\r\n]+/g, " ");
    return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  const lines = [columns.map((c) => cell(c.title)).join(sep), ...rows.map((r) => columns.map((c) => cell(exportValue(r[c.field], c, yesNo))).join(sep))];
  return `${sep === "," ? "\uFEFF" : ""}${lines.join("\r\n")}\r\n`;
}

/** Rows as JSON: the raw values of the columns shown, keyed by field. */
export function toJson(rows: readonly UiRecord[], columns: readonly UiResolvedColumn[]): string {
  return `${JSON.stringify(rows.map((r) => Object.fromEntries(columns.map((c) => [c.field, r[c.field] ?? null]))), null, 2)}\n`;
}

/**
 * Every row a selection (or the whole query, `selection` null) covers, read page by page through
 * `list`. Throws `UiExportTooLarge` past `limit` rows, before reading them; `total` is the query's
 * row count, when known (a selection by ids does not use it).
 */
export async function gatherRows(
  list: (q: UiListQuery) => Promise<UiPage>,
  base: Pick<UiListQuery, "sort" | "q" | "filter">,
  selection: UiSelectionRequest | null,
  key: (row: UiRecord) => UiId,
  opts: { limit?: number; chunk?: number; total?: number } = {},
): Promise<UiRecord[]> {
  const limit = opts.limit ?? UI_EXPORT_LIMIT;
  const chunk = opts.chunk ?? 500;
  const wanted = selection && "ids" in selection ? new Set(selection.ids.map(String)) : null;
  const except = selection && "except" in selection ? new Set(selection.except.map(String)) : null;
  if (wanted && wanted.size > limit) throw new UiExportTooLarge(wanted.size, limit);
  // All matching rows (but some): their count is known before reading any.
  const known = opts.total === undefined ? undefined : opts.total - (except?.size ?? 0);
  if (!wanted && known !== undefined && known > limit) throw new UiExportTooLarge(known, limit);
  const out: UiRecord[] = [];
  for (let offset = 0; ; offset += chunk) {
    const page = await list({ ...base, offset, limit: chunk });
    for (const row of page.items) {
      const id = String(key(row));
      if (wanted ? wanted.has(id) : !except?.has(id)) out.push(row);
    }
    if (out.length > limit) throw new UiExportTooLarge(out.length, limit);
    if (wanted && out.length >= wanted.size) break;
    if (page.items.length < chunk || (page.total !== undefined && offset + chunk >= page.total)) break;
  }
  return out;
}

export class UiExportTooLarge extends Error {
  readonly count: number;
  readonly limit: number;
  constructor(count: number, limit: number) {
    super(`${count} rows: more than ${limit} is a server export`);
    this.name = "UiExportTooLarge";
    this.count = count;
    this.limit = limit;
  }
}
