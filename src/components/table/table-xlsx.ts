/**
 * Table rows as an XLSX workbook, written on the client (components.md 2.7), with no library: the
 * sheet's XML in a ZIP whose files are compressed by the platform's `CompressionStream`.
 * - One sheet: the titles in a bold first row, kept in view (frozen); then a row per record.
 * - Numbers stay numbers; money columns get a number format with their digits; dates and date-times
 *   are real dates (spreadsheet serials with a date format; a date-time in the local time zone, as
 *   the table shows it); booleans are booleans; enum and yes/no become their labels.
 * - Text is written inline (no shared strings); a text cell that a spreadsheet would run as a
 *   formula gets a leading ' (guardFormula), as in CSV.
 * - The output is the same bytes for the same rows (fixed file times), so it can be compared.
 * No DOM: runs in Node too. Loaded on the first XLSX export only.
 */
import type { UiRecord } from "../../data/types.ts";
import { moneyDigits } from "../money/money-format.ts";
import { exportValue, guardFormula } from "./table-export.ts";
import type { UiResolvedColumn } from "./table-model.ts";

export const XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

/** Text escaped for XML, without the control characters XML 1.0 refuses. */
const xml = (s: string): string =>
  s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").replace(/[&<>"]/g, (c) => `&${{ "&": "amp", "<": "lt", ">": "gt", '"': "quot" }[c]};`);

/** A, B, …, Z, AA, … for column `i` (0-based). */
export function columnName(i: number): string {
  let s = "";
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

const DAY = 86_400_000;
const EPOCH = Date.UTC(1899, 11, 30);

/** The spreadsheet serial of an ISO date (`2026-12-04`) or date-time (local time), or null. */
export function dateSerial(value: string, withTime: boolean): number | null {
  if (!withTime) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    return m ? (Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!) - EPOCH) / DAY : null;
  }
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return Math.round(((d.getTime() - d.getTimezoneOffset() * 60_000 - EPOCH) / DAY) * 1e8) / 1e8;
}

// Styles (cellXfs): 0 plain, 1 bold title, 2 date, 3 date-time, 4.. money with 0..6 digits.
const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="9"><numFmt numFmtId="164" formatCode="yyyy-mm-dd"/><numFmt numFmtId="165" formatCode="yyyy-mm-dd hh:mm"/>${[0, 1, 2, 3, 4, 5, 6]
  .map((d) => `<numFmt numFmtId="${166 + d}" formatCode="#,##0${d ? `.${"0".repeat(d)}` : ""}"/>`)
  .join("")}</numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="11"><xf/><xf fontId="1" applyFont="1"/><xf numFmtId="164" applyNumberFormat="1"/><xf numFmtId="165" applyNumberFormat="1"/>${[0, 1, 2, 3, 4, 5, 6]
  .map((d) => `<xf numFmtId="${166 + d}" applyNumberFormat="1"/>`)
  .join("")}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;

/** The sheet's XML: `rows` under the titles of `columns`. */
export function sheetXml(rows: readonly UiRecord[], columns: readonly UiResolvedColumn[], yesNo: [string, string] = ["Yes", "No"]): string {
  const text = (ref: string, s: string, style = 0): string => `<c r="${ref}" t="inlineStr"${style ? ` s="${style}"` : ""}><is><t xml:space="preserve">${xml(s)}</t></is></c>`;
  const kinds = columns.map((c) => {
    const s = c.schema;
    if ((c.widget ?? s.widget) === "money") return 4 + Math.max(0, Math.min(6, moneyDigits(s)));
    return s.format === "date" ? 2 : s.format === "date-time" ? 3 : 0;
  });
  const cell = (r: number, i: number, raw: unknown): string => {
    const ref = `${columnName(i)}${r}`;
    const c = columns[i]!;
    const kind = kinds[i]!;
    if (kind === 2 || kind === 3) {
      const serial = typeof raw === "string" ? dateSerial(raw, kind === 3) : null;
      if (serial !== null) return `<c r="${ref}" s="${kind}"><v>${serial}</v></c>`;
    }
    const v = exportValue(raw, c, yesNo);
    if (v === null) return "";
    if (typeof v === "number") return Number.isFinite(v) ? `<c r="${ref}"${kind >= 4 ? ` s="${kind}"` : ""}><v>${v}</v></c>` : "";
    if (typeof v === "boolean") return `<c r="${ref}" t="b"><v>${v ? 1 : 0}</v></c>`;
    return text(ref, guardFormula(v));
  };
  const head = `<row r="1">${columns.map((c, i) => text(`${columnName(i)}1`, c.title, 1)).join("")}</row>`;
  const body = rows.map((row, k) => `<row r="${k + 2}">${columns.map((c, i) => cell(k + 2, i, row[c.field])).join("")}</row>`).join("");
  // Widths from the titles and the first rows' text, in characters.
  const widths = columns.map((c, i) => {
    let w = c.title.length;
    for (const row of rows.slice(0, 200)) w = Math.max(w, String(exportValue(row[c.field], c, yesNo) ?? "").length);
    return Math.min(60, Math.max(8, w + 2 + (kinds[i]! >= 2 ? 4 : 0)));
  });
  const cols = columns.length ? `<cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols>` : "";
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>${cols}<sheetData>${head}${body}</sheetData></worksheet>`;
}

/** The workbook: one sheet named `sheet` (cut to the 31 characters a sheet name may have). */
export async function toXlsx(rows: readonly UiRecord[], columns: readonly UiResolvedColumn[], yesNo: [string, string] = ["Yes", "No"], sheet = "Sheet1"): Promise<Uint8Array> {
  const name = xml(sheet.replace(/[\\/?*[\]:]/g, " ").slice(0, 31) || "Sheet1");
  const rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  return zip([
    [
      "[Content_Types].xml",
      `${head}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`,
    ],
    ["_rels/.rels", `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ["xl/workbook.xml", `${head}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${rel}"><sheets><sheet name="${name}" sheetId="1" r:id="rId1"/></sheets></workbook>`],
    [
      "xl/_rels/workbook.xml.rels",
      `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${rel}/styles" Target="styles.xml"/></Relationships>`,
    ],
    ["xl/styles.xml", STYLES],
    ["xl/worksheets/sheet1.xml", sheetXml(rows, columns, yesNo)],
  ]);
}

// --- ZIP ------------------------------------------------------------------------------------------

let table: Uint32Array | null = null;

export function crc32(data: Uint8Array): number {
  if (!table) {
    table = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      table[n] = c >>> 0;
    }
  }
  let crc = 0xffffffff;
  for (const b of data) crc = table[(crc ^ b) & 0xff]! ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

async function deflate(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new CompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** A ZIP of `files` ([name, text]), deflated, with a fixed time (1980-01-01). */
export async function zip(files: [string, string][]): Promise<Uint8Array> {
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const [name, text] of files) {
    const raw = enc.encode(text);
    const packed = await deflate(raw);
    const path = enc.encode(name);
    const crc = crc32(raw);
    const header = (central_: boolean): Uint8Array => {
      const b = new Uint8Array((central_ ? 46 : 30) + path.length);
      const v = new DataView(b.buffer);
      let p = 0;
      const u32 = (n: number): void => {
        v.setUint32(p, n, true);
        p += 4;
      };
      const u16 = (n: number): void => {
        v.setUint16(p, n, true);
        p += 2;
      };
      u32(central_ ? 0x02014b50 : 0x04034b50);
      if (central_) u16(20);
      u16(20); // version needed
      u16(0x0800); // UTF-8 names
      u16(8); // deflate
      u16(0); // time
      u16(0x21); // date: 1980-01-01
      u32(crc);
      u32(packed.length);
      u32(raw.length);
      u16(path.length);
      u16(0); // extra
      if (central_) {
        u16(0); // comment
        u16(0); // disk
        u16(0); // internal attributes
        u32(0); // external attributes
        u32(offset);
      }
      b.set(path, p);
      return b;
    };
    const local = header(false);
    central.push(header(true));
    parts.push(local, packed);
    offset += local.length + packed.length;
  }
  const size = central.reduce((n, b) => n + b.length, 0);
  const end = new Uint8Array(22);
  const v = new DataView(end.buffer);
  v.setUint32(0, 0x06054b50, true);
  v.setUint16(8, files.length, true);
  v.setUint16(10, files.length, true);
  v.setUint32(12, size, true);
  v.setUint32(16, offset, true);
  const out = new Uint8Array(offset + size + 22);
  let p = 0;
  for (const b of [...parts, ...central, end]) {
    out.set(b, p);
    p += b.length;
  }
  return out;
}
