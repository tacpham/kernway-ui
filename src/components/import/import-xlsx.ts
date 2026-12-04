/**
 * The first sheet of an XLSX file as a table of cells (for `ui-import`, components.md 5), with no
 * library and no DOM: the ZIP read through its central directory, its files inflated by the
 * platform's `DecompressionStream`, the sheet's XML read by pattern (it is machine-written and flat).
 * - Shared strings, inline strings (rich runs joined), numbers, booleans, formula results. Text
 *   an export guarded against formulas (`'=…`) gets its text back, as in CSV.
 * - A number in a date format becomes an ISO date (`2026-12-04`), or a date-time without zone
 *   (`2026-12-04T10:30:00`) when it has a time of day.
 * Loaded for XLSX files only.
 */
import { tableOf, unguard, type UiImportCell, type UiImportTable } from "./import-parse.ts";

/** The files of a ZIP, by name (only those `want` accepts are inflated). */
export async function unzip(bytes: Uint8Array, want: (name: string) => boolean = () => true): Promise<Map<string, string>> {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = bytes.length - 22;
  while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error("XLSX: not a ZIP file");
  const count = v.getUint16(end + 10, true);
  let p = v.getUint32(end + 16, true);
  const out = new Map<string, string>();
  const text = new TextDecoder();
  for (let i = 0; i < count; i++) {
    if (v.getUint32(p, true) !== 0x02014b50) throw new Error("XLSX: a broken ZIP directory");
    const method = v.getUint16(p + 10, true);
    const size = v.getUint32(p + 20, true);
    const nameLength = v.getUint16(p + 28, true);
    const skip = nameLength + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
    const local = v.getUint32(p + 42, true);
    const name = text.decode(bytes.subarray(p + 46, p + 46 + nameLength));
    p += 46 + skip;
    if (!want(name)) continue;
    const start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
    const packed = bytes.subarray(start, start + size);
    if (method === 0) out.set(name, text.decode(packed));
    else if (method === 8) {
      const stream = new Blob([packed as BlobPart]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
      out.set(name, text.decode(await new Response(stream).arrayBuffer()));
    } else throw new Error(`XLSX: compression ${method} is not supported`);
  }
  return out;
}

const decode = (s: string): string =>
  s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_, e: string) =>
    e[0] === "#" ? String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : ({ amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" } as Record<string, string>)[e.toLowerCase()]!,
  );

const attr = (tag: string, name: string): string | undefined => new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1];

/** The text of the `<t>` runs inside `xml` (a shared string or an inline string). */
const runs = (xml: string): string => decode([...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>|<t\s*\/>/g)].map((m) => m[1] ?? "").join(""));

/** Column index (0-based) of a cell reference (`AB12` → 27). */
export function columnIndex(ref: string): number {
  let n = 0;
  for (const ch of /^[A-Z]+/i.exec(ref)?.[0].toUpperCase() ?? "A") n = n * 26 + ch.charCodeAt(0) - 64;
  return n - 1;
}

/** An ISO date (or date-time, no zone) from a spreadsheet serial. */
export function serialDate(serial: number): string {
  const ms = Math.round((serial - 25569) * 86_400_000);
  const iso = new Date(ms).toISOString();
  return ms % 86_400_000 === 0 ? iso.slice(0, 10) : iso.slice(0, 19);
}

/** The styles (cellXfs index) whose number format shows a date. */
function dateStyles(styles: string | undefined): Set<number> {
  const out = new Set<number>();
  if (!styles) return out;
  const custom = new Map<number, string>();
  for (const m of styles.matchAll(/<numFmt\s[^>]*>/g)) custom.set(Number(attr(m[0], "numFmtId")), decode(attr(m[0], "formatCode") ?? ""));
  const isDate = (id: number): boolean => {
    if ((id >= 14 && id <= 22) || (id >= 45 && id <= 47)) return true;
    // Date letters outside quoted text and [colour] / [h] brackets.
    const code = custom.get(id)?.replace(/"[^"]*"|\[[^\]]*\]|\\./g, "");
    return !!code && /[dmyhs]/i.test(code) && !/^[#0.,%\s]*$/.test(code);
  };
  const xfs = /<cellXfs[^>]*>([\s\S]*?)<\/cellXfs>/.exec(styles)?.[1] ?? "";
  [...xfs.matchAll(/<xf\s[^>]*?\/?>/g)].forEach((m, i) => {
    if (isDate(Number(attr(m[0], "numFmtId") ?? 0))) out.add(i);
  });
  return out;
}

export async function readXlsx(bytes: Uint8Array): Promise<UiImportTable> {
  const files = await unzip(bytes, (n) => /^xl\/(workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|styles\.xml|worksheets\/[^/]+\.xml)$/.test(n));
  // The first sheet: workbook order, through its relationship to a file.
  const first = /<sheet\s[^>]*>/.exec(files.get("xl/workbook.xml") ?? "")?.[0];
  const rid = first && (attr(first, "r:id") ?? attr(first, "id"));
  const rel = [...(files.get("xl/_rels/workbook.xml.rels") ?? "").matchAll(/<Relationship\s[^>]*>/g)].map((m) => m[0]).find((r) => attr(r, "Id") === rid);
  const target = rel ? attr(rel, "Target")!.replace(/^\/?(xl\/)?/, "") : "worksheets/sheet1.xml";
  const sheet = files.get(`xl/${target}`) ?? [...files].find(([n]) => n.startsWith("xl/worksheets/"))?.[1];
  if (!sheet) throw new Error("XLSX: no sheet");
  const shared = [...(files.get("xl/sharedStrings.xml") ?? "").matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => runs(m[1]!));
  const dates = dateStyles(files.get("xl/styles.xml"));
  const rows: UiImportCell[][] = [];
  for (const r of sheet.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const index = Number(attr(r[1]!, "r") ?? rows.length + 1) - 1;
    const row: UiImportCell[] = [];
    for (const c of (r[2] ?? "").matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const head = c[1]!;
      const body = c[2] ?? "";
      const at = attr(head, "r");
      const col = at ? columnIndex(at) : row.length;
      const type = attr(head, "t");
      const raw = /<v>([\s\S]*?)<\/v>/.exec(body)?.[1];
      let value: UiImportCell = null;
      if (type === "inlineStr") value = unguard(runs(body));
      else if (raw === undefined) value = null;
      else if (type === "s") value = unguard(shared[Number(raw)] ?? "");
      else if (type === "b") value = raw === "1";
      else if (type === "str" || type === "e") value = decode(raw);
      else {
        const n = Number(raw);
        value = dates.has(Number(attr(head, "s") ?? 0)) ? serialDate(n) : n;
      }
      row[col] = value;
    }
    rows[index] = Array.from(row, (x) => x ?? null);
  }
  return tableOf(Array.from(rows, (x) => x ?? []));
}
