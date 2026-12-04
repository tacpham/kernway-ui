/**
 * Reading the file of a `ui-import` (components.md 5) into a plain table of cells, with no DOM:
 * - CSV / TSV: quoted fields (`""` inside), line breaks inside quotes, CRLF or LF, a BOM; the
 *   delimiter (`,` `;` tab `|`) found from the first line when not given. A text cell that an
 *   export guarded against formulas (`'=…`) gets its text back.
 * - JSON: an array of objects (their keys, in first-seen order, are the columns) or of arrays
 *   (the first one the titles).
 * - XLSX: the first sheet (import-xlsx.ts, loaded for XLSX files only).
 * The first row holds the titles; rows with no value at all are left out.
 */

export type UiImportCell = string | number | boolean | null;

export interface UiImportTable {
  headers: string[];
  rows: UiImportCell[][];
}

/** The delimiter of `line`: the candidate seen most outside quotes (`,` when none is). */
export function sniffDelimiter(line: string): string {
  let best = ",";
  let most = 0;
  for (const sep of [",", ";", "\t", "|"]) {
    let n = 0;
    let quoted = false;
    for (const ch of line) {
      if (ch === '"') quoted = !quoted;
      else if (ch === sep && !quoted) n++;
    }
    if (n > most) [best, most] = [sep, n];
  }
  return best;
}

/** `'=SUM(…)` (as an export guards a formula) back to `=SUM(…)`; other text as it is. */
export function unguard(text: string): string {
  return /^'[=+\-@\t\r]/.test(text) ? text.slice(1) : text;
}

/** Rows of `text` split on `sep` (found when not given). */
export function parseDelimited(text: string, sep?: string): UiImportTable {
  const src = text.replace(/^\uFEFF/, "");
  const d = sep ?? sniffDelimiter(src.slice(0, src.search(/\r?\n|$/)));
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  let wasQuoted = false;
  const endCell = (): void => {
    row.push(wasQuoted ? cell : unguard(cell));
    cell = "";
    wasQuoted = false;
  };
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]!;
    if (quoted) {
      if (ch !== '"') cell += ch;
      else if (src[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = false;
    } else if (ch === '"' && cell === "") quoted = wasQuoted = true;
    else if (ch === d) endCell();
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      endCell();
      rows.push(row);
      row = [];
    } else cell += ch;
  }
  if (cell !== "" || row.length) {
    endCell();
    rows.push(row);
  }
  return tableOf(rows);
}

/** A JSON array of objects or of arrays. */
export function parseJson(text: string): UiImportTable {
  const data: unknown = JSON.parse(text.replace(/^\uFEFF/, ""));
  if (!Array.isArray(data)) throw new Error("JSON: an array of rows is expected");
  const cell = (v: unknown): UiImportCell => (v === undefined || v === null ? null : typeof v === "object" ? JSON.stringify(v) : (v as UiImportCell));
  if (data.every(Array.isArray)) return tableOf((data as unknown[][]).map((r) => r.map(cell)));
  const keys: string[] = [];
  for (const r of data) if (r && typeof r === "object") for (const k of Object.keys(r)) if (!keys.includes(k)) keys.push(k);
  return tableOf([keys, ...data.map((r) => keys.map((k) => cell((r as Record<string, unknown> | null)?.[k])))]);
}

/** The first row as titles (blank ones named "Column N"); empty rows dropped; rows as wide as the titles. */
export function tableOf(all: UiImportCell[][]): UiImportTable {
  const blank = (c: UiImportCell): boolean => c === null || c === "";
  const filled = all.filter((r) => r.some((c) => !blank(c)));
  const width = Math.max(0, ...filled.map((r) => r.length));
  const headers = Array.from({ length: width }, (_, i) => String(filled[0]?.[i] ?? "").trim() || `Column ${i + 1}`);
  const rows = filled.slice(1).map((r) => Array.from({ length: width }, (_, i) => (r[i] === undefined || r[i] === "" ? null : r[i]!)));
  return { headers, rows };
}

/** The table of a file, by its name's extension (`.csv` `.tsv` `.txt` `.json` `.xlsx`). */
export async function readImportFile(file: Blob & { name?: string }): Promise<UiImportTable> {
  const ext = /\.([a-z0-9]+)$/i.exec(file.name ?? "")?.[1]?.toLowerCase() ?? "";
  if (ext === "xlsx") {
    const { readXlsx } = await import("./import-xlsx.ts");
    return readXlsx(new Uint8Array(await file.arrayBuffer()));
  }
  const text = await file.text();
  if (ext === "json") return parseJson(text);
  return parseDelimited(text, ext === "tsv" ? "\t" : undefined);
}
