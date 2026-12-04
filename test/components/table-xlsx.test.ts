import { test } from "node:test";
import assert from "node:assert/strict";
import { columnName, crc32, dateSerial, sheetXml, toXlsx } from "../../src/components/table/table-xlsx.ts";
import type { UiResolvedColumn } from "../../src/components/table/table-model.ts";

const col = (field: string, schema: Record<string, unknown>, extra: Partial<UiResolvedColumn> = {}): UiResolvedColumn =>
  ({ field, title: field[0]!.toUpperCase() + field.slice(1), schema, ...extra }) as UiResolvedColumn;

/** The files of a ZIP, read through its central directory and inflated. */
async function unzip(bytes: Uint8Array): Promise<Map<string, string>> {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const end = bytes.length - 22;
  assert.equal(v.getUint32(end, true), 0x06054b50, "end of central directory");
  const count = v.getUint16(end + 10, true);
  let p = v.getUint32(end + 16, true);
  const out = new Map<string, string>();
  for (let i = 0; i < count; i++) {
    assert.equal(v.getUint32(p, true), 0x02014b50);
    const crc = v.getUint32(p + 16, true);
    const packed = v.getUint32(p + 20, true);
    const nameLength = v.getUint16(p + 28, true);
    const local = v.getUint32(p + 42, true);
    const name = new TextDecoder().decode(bytes.subarray(p + 46, p + 46 + nameLength));
    const start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
    const stream = new Blob([bytes.subarray(start, start + packed) as BlobPart]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
    const raw = new Uint8Array(await new Response(stream).arrayBuffer());
    assert.equal(crc32(raw), crc, `crc of ${name}`);
    out.set(name, new TextDecoder().decode(raw));
    p += 46 + nameLength;
  }
  return out;
}

test("xlsx: column names, date serials, crc", () => {
  assert.deepEqual([0, 25, 26, 27, 701, 702].map(columnName), ["A", "Z", "AA", "AB", "ZZ", "AAA"]);
  assert.equal(dateSerial("1900-03-01", false), 61);
  assert.equal(dateSerial("2026-12-04", false), 46360);
  assert.equal(dateSerial("12/04/2026", false), null);
  assert.equal(crc32(new TextEncoder().encode("123456789")), 0xcbf43926);
});

test("xlsx: cells keep their types; titles bold; text guarded and escaped", () => {
  const columns = [
    col("code", { type: "string" }),
    col("total", { type: "number", widget: "money" }),
    col("qty", { type: "integer" }),
    col("day", { type: "string", format: "date" }),
    col("paid", { type: "boolean" }),
    col("status", { type: "string", "x-ui-options": { labels: { new: "New" } } }),
  ];
  const s = sheetXml([{ code: "=SUM(A1) & <b>", total: 12.5, qty: 3, day: "2026-12-04", paid: true, status: "new" }, { code: "B" }], columns);
  assert.match(s, /<c r="A1" t="inlineStr" s="1"><is><t xml:space="preserve">Code<\/t>/);
  assert.match(s, /<c r="A2" t="inlineStr"><is><t xml:space="preserve">'=SUM\(A1\) &amp; &lt;b&gt;<\/t>/);
  assert.match(s, /<c r="B2" s="6"><v>12.5<\/v><\/c>/, "money with 2 digits");
  assert.match(s, /<c r="C2"><v>3<\/v><\/c>/);
  assert.match(s, /<c r="D2" s="2"><v>46360<\/v><\/c>/);
  assert.match(s, /<c r="E2" t="b"><v>1<\/v><\/c>/);
  assert.match(s, /<c r="F2" t="inlineStr"><is><t xml:space="preserve">New<\/t>/);
  assert.match(s, /<row r="3"><c r="A3" t="inlineStr">.*?B<\/t><\/is><\/c><\/row>/, "empty cells left out");
  assert.match(s, /<pane ySplit="1"/);
});

test("xlsx: a ZIP that unpacks to the workbook's parts, the same bytes each time", async () => {
  const columns = [col("code", { type: "string" }), col("name", { type: "string" })];
  const rows = [{ code: "C1", name: "Ann Lee" }];
  const bytes = await toXlsx(rows, columns, ["Yes", "No"], "Orders: 2026/12");
  const files = await unzip(bytes);
  assert.deepEqual([...files.keys()], ["[Content_Types].xml", "_rels/.rels", "xl/workbook.xml", "xl/_rels/workbook.xml.rels", "xl/styles.xml", "xl/worksheets/sheet1.xml"]);
  assert.match(files.get("xl/workbook.xml")!, /<sheet name="Orders  2026 12"/);
  assert.match(files.get("xl/worksheets/sheet1.xml")!, /Ann Lee/);
  assert.deepEqual(await toXlsx(rows, columns, ["Yes", "No"], "Orders: 2026/12"), bytes);
});
