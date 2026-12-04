/**
 * From a file's table to records the schema accepts (`ui-import`, components.md 5), with no DOM:
 * - The fields a file can fill: the schema's top-level fields of a plain type, not read-only.
 * - Mapping a file column to a field: guessed from the title (the field's name or title, letters
 *   and digits only, case aside), editable, and kept as a template by title for the next file.
 * - Each cell made the field's type (`coerceCell`): numbers with either decimal mark and grouping,
 *   yes/no words, enum labels back to their values, dates as ISO. A cell that cannot be read keeps
 *   its text, so the schema reports it.
 * - Each row checked with the schema itself (`validate`): errors per field, so per cell.
 */
import { deref } from "../../schema/at.ts";
import type { UiError, UiSchema } from "../../schema/types.ts";
import { validate } from "../../schema/validate.ts";
import type { UiRecord } from "../../data/types.ts";
import type { UiImportCell, UiImportTable } from "./import-parse.ts";

export interface UiImportField {
  field: string;
  title: string;
  schema: UiSchema;
  required: boolean;
}

/** For each file column, the field it fills (null: not imported). */
export type UiImportMapping = (string | null)[];

/** Titles (normalized) to fields, as the person last mapped them. */
export type UiImportTemplate = Record<string, string>;

const norm = (s: string): string => s.normalize("NFKD").replace(/[^\p{L}\p{N}]/gu, "").toLowerCase();

export function importFields(schema: UiSchema): UiImportField[] {
  const root = deref(schema, schema) ?? schema;
  const required = new Set(root.required ?? []);
  return Object.entries(root.properties ?? {})
    .map(([field, s]) => ({ field, s: deref(schema, s) ?? s }))
    .filter(({ s }) => !s.readOnly && ["string", "number", "integer", "boolean"].includes(String(s.type)))
    .map(({ field, s }) => ({ field, title: s.title ?? field, schema: s, required: required.has(field) }));
}

/**
 * The mapping of `headers`: from `template` first, then by name (exact, then a title that starts
 * with or contains the field's name or title). A field fills one column at most.
 */
export function guessMapping(headers: readonly string[], fields: readonly UiImportField[], template: UiImportTemplate = {}): UiImportMapping {
  const known = new Set(fields.map((f) => f.field));
  const used = new Set<string>();
  const out: UiImportMapping = headers.map((h) => {
    const f = template[norm(h)];
    if (!f || !known.has(f) || used.has(f)) return null;
    used.add(f);
    return f;
  });
  const names = fields.map((f) => [f.field, [norm(f.field), norm(f.title)]] as const);
  for (const pass of [(h: string, n: string) => h === n, (h: string, n: string) => n.length > 2 && (h.startsWith(n) || h.includes(n))]) {
    headers.forEach((h, i) => {
      if (out[i]) return;
      const key = norm(h);
      const hit = names.find(([f, ns]) => !used.has(f) && ns.some((n) => n && pass(key, n)));
      if (hit) {
        out[i] = hit[0];
        used.add(hit[0]);
      }
    });
  }
  return out;
}

/** The template to keep after the person mapped `headers`. */
export function mappingTemplate(headers: readonly string[], mapping: UiImportMapping): UiImportTemplate {
  const out: UiImportTemplate = {};
  headers.forEach((h, i) => {
    if (mapping[i]) out[norm(h)] = mapping[i]!;
  });
  return out;
}

const SPACES = /[\s\u00a0\u202f']/g;

/**
 * The decimal mark a column of numbers uses, from all its texts: "," when one of them shows it
 * (`1.500,00`, `12,5`), "." when one shows that (`1,500.00`, `12.5`), else unknown (null).
 */
export function decimalMark(texts: readonly string[]): "," | "." | null {
  for (const raw of texts) {
    const s = raw.replace(SPACES, "");
    const dot = s.lastIndexOf(".");
    const comma = s.lastIndexOf(",");
    if (dot >= 0 && comma >= 0) return dot > comma ? "." : ",";
    if (comma >= 0 && !/^[-+]?\d{1,3}(,\d{3})+$/.test(s)) return ",";
    if (dot >= 0 && !/^[-+]?\d{1,3}(\.\d{3})+$/.test(s)) return ".";
  }
  return null;
}

/**
 * A number from text: spaces and grouping dropped. `mark` is the column's decimal mark when known
 * (`decimalMark`); else the last `.` or `,` is the decimal mark unless it groups thousands.
 */
export function parseNumber(text: string, mark: "," | "." | null = null): number {
  let s = text.replace(SPACES, "");
  const dot = s.lastIndexOf(".");
  const comma = s.lastIndexOf(",");
  if (mark) s = mark === "," ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
  else if (dot >= 0 && comma >= 0) s = dot > comma ? s.replace(/,/g, "") : s.replace(/\./g, "").replace(",", ".");
  else if (comma >= 0) s = /^[-+]?\d{1,3}(,\d{3})+$/.test(s) ? s.replace(/,/g, "") : s.replace(",", ".");
  else if (/^[-+]?\d{1,3}(\.\d{3}){2,}$/.test(s)) s = s.replace(/\./g, "");
  return s === "" || !/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(s) ? NaN : Number(s);
}

const YES = ["true", "yes", "y", "1", "x", "on"];
const NO = ["false", "no", "n", "0", "off"];

/** `cell` as the field's type; undefined when empty. `words`: the locale's yes/no too; `mark`: the column's decimal mark. */
export function coerceCell(cell: UiImportCell, s: UiSchema, words: [string, string] = ["Yes", "No"], mark: "," | "." | null = null): unknown {
  if (cell === null || (typeof cell === "string" && cell.trim() === "")) return undefined;
  const labels = (s["x-ui-options"] as { labels?: Record<string, string> } | undefined)?.labels;
  if (labels && typeof cell === "string") {
    const hit = Object.entries(labels).find(([, l]) => norm(l) === norm(cell));
    if (hit) return s.type === "number" || s.type === "integer" ? Number(hit[0]) : hit[0];
  }
  switch (s.type) {
    case "number":
    case "integer": {
      if (typeof cell === "number") return cell;
      const n = typeof cell === "string" ? parseNumber(cell, mark) : NaN;
      return Number.isNaN(n) ? cell : n;
    }
    case "boolean": {
      if (typeof cell === "boolean") return cell;
      const w = norm(String(cell));
      if (YES.includes(w) || w === norm(words[0])) return true;
      if (NO.includes(w) || w === norm(words[1])) return false;
      return cell;
    }
    default: {
      const text = typeof cell === "string" ? cell.trim() : String(cell);
      // A date field takes the date of a date-time.
      return s.format === "date" && /^\d{4}-\d{2}-\d{2}T/.test(text) ? text.slice(0, 10) : text;
    }
  }
}

export interface UiImportRow {
  record: UiRecord;
  /** The schema's errors for this row (paths `/field`). */
  errors: UiError[];
}

/** Each row of `table` as a record of the mapped fields, with its errors. */
export function importRows(schema: UiSchema, table: UiImportTable, mapping: UiImportMapping, words?: [string, string]): UiImportRow[] {
  const fields = new Map(importFields(schema).map((f) => [f.field, f]));
  // Each number column's decimal mark, from all its texts (`25.000` beside `1.500,00` is 25000).
  const marks = mapping.map((f, i) => {
    const type = f ? fields.get(f)?.schema.type : undefined;
    return type === "number" || type === "integer" ? decimalMark(table.rows.flatMap((r) => (typeof r[i] === "string" ? [r[i] as string] : []))) : null;
  });
  return table.rows.map((cells) => {
    const record: UiRecord = {};
    mapping.forEach((f, i) => {
      const field = f ? fields.get(f) : undefined;
      if (!field) return;
      const v = coerceCell(cells[i] ?? null, field.schema, words, marks[i]);
      if (v !== undefined) record[field.field] = v;
    });
    return { record, errors: validate(schema, record) };
  });
}

/** Required fields no column fills: every row would fail on them. */
export function unmappedRequired(fields: readonly UiImportField[], mapping: UiImportMapping): UiImportField[] {
  return fields.filter((f) => f.required && !mapping.includes(f.field));
}
