import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseDelimited, parseJson, readImportFile, sniffDelimiter } from "../../src/components/import/import-parse.ts";
import { columnIndex, readXlsx, serialDate } from "../../src/components/import/import-xlsx.ts";
import { toXlsx, zip } from "../../src/components/table/table-xlsx.ts";
import type { UiResolvedColumn } from "../../src/components/table/table-model.ts";

test("csv: quotes, line breaks inside, CRLF, BOM, guarded formulas, empty rows", () => {
  const t = parseDelimited('\uFEFFCode,Name,Note\r\nC1,"Lee, Ann","say ""hi""\nthere"\r\n,,\r\nC2,Bo,\'=1+1\r\nC3,"\'=2"\n');
  assert.deepEqual(t.headers, ["Code", "Name", "Note"]);
  assert.deepEqual(t.rows, [
    ["C1", "Lee, Ann", 'say "hi"\nthere'],
    ["C2", "Bo", "=1+1"],
    ["C3", "'=2", null],
  ]);
});

test("delimiters: found from the first line (not inside quotes); TSV by extension", async () => {
  assert.equal(sniffDelimiter('a;b;"c,d,e"'), ";");
  assert.equal(sniffDelimiter("a\tb\tc"), "\t");
  assert.equal(sniffDelimiter("one"), ",");
  assert.deepEqual(parseDelimited("a;b\n1;2").rows, [["1", "2"]]);
  const file = Object.assign(new Blob(["x,y\ty\n1,2\t3\n"]), { name: "data.TSV" });
  assert.deepEqual(await readImportFile(file), { headers: ["x,y", "y"], rows: [["1,2", "3"]] });
});

test("json: objects (keys in first-seen order) or arrays; blank titles named", () => {
  assert.deepEqual(parseJson('[{"a":1,"b":true},{"c":{"x":1},"a":null}]'), { headers: ["a", "b", "c"], rows: [[1, true, null], [null, null, '{"x":1}']] });
  assert.deepEqual(parseJson('[["a",""],[1,2,3]]'), { headers: ["a", "Column 2", "Column 3"], rows: [[1, 2, 3]] });
  assert.throws(() => parseJson('{"a":1}'), /array/);
});

test("xlsx: references and serials", () => {
  assert.deepEqual(["A1", "Z9", "AA1", "AB12"].map(columnIndex), [0, 25, 26, 27]);
  assert.equal(serialDate(45352), "2024-03-01");
  assert.equal(serialDate(45659.395833333336), "2025-01-02T09:30:00");
});

test("xlsx: a file written by another tool (inline strings, its own date formats)", async () => {
  const t = await readXlsx(new Uint8Array(readFileSync(new URL("fixtures/import-sample.xlsx", import.meta.url).pathname)));
  assert.deepEqual(t.headers, ["Code", "Name", "Credit limit", "Since", "VIP", "Note"]);
  assert.deepEqual(t.rows, [
    ["C-001", "Ann Lee", 1500.5, "2024-03-01", true, "Tom & Jerry <co>"],
    ["C-002", "Bo Chen", 200, "2025-01-02T09:30:00", false, null],
    ["C-003", "Ann Lee", null, null, null, "=1+1 text"],
    [null, "late", null, null, null, null],
  ]);
});

test("xlsx: shared strings and rich runs; our own export reads back", async () => {
  const sheet = `<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="s"><v>1</v></c></row><row r="3"><c r="A3" t="s"><v>2</v></c><c r="C3"><v>7</v></c></row></sheetData></worksheet>`;
  const strings = `<sst><si><t>Code</t></si><si><r><t>Qty</t></r><r><t xml:space="preserve"> (pcs)</t></r></si><si><t>A&amp;B</t></si></sst>`;
  const bytes = await zip([
    ["xl/workbook.xml", `<workbook><sheets><sheet name="S" sheetId="1" r:id="rId1"/></sheets></workbook>`],
    ["xl/_rels/workbook.xml.rels", `<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>`],
    ["xl/sharedStrings.xml", strings],
    ["xl/worksheets/sheet1.xml", sheet],
  ]);
  assert.deepEqual(await readXlsx(bytes), { headers: ["Code", "Column 2", "Qty (pcs)"], rows: [["A&B", null, 7]] });

  const columns = [
    { field: "code", title: "Code", schema: { type: "string" } },
    { field: "total", title: "Total", schema: { type: "number", widget: "money" } },
    { field: "day", title: "Day", schema: { type: "string", format: "date" } },
    { field: "ok", title: "OK", schema: { type: "boolean" } },
  ] as unknown as UiResolvedColumn[];
  const back = await readXlsx(await toXlsx([{ code: "=x", total: 12.5, day: "2026-12-04", ok: false }], columns));
  assert.deepEqual(back, { headers: ["Code", "Total", "Day", "OK"], rows: [["=x", 12.5, "2026-12-04", false]] });
});
