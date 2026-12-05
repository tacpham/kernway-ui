import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { looksLikeKey, schemaTexts } from "../../src/cli/schema-texts.ts";
import { addMessages, frameworkMessages, labelText } from "../../src/dom/i18n.ts";
import { i18nCheck } from "../../src/cli/i18n-check.ts";

const schema = {
  title: "app.staff.title",
  properties: {
    name: { title: "app.staff.name", description: "Plain help" },
    kind: { enum: ["a"], "x-ui-options": { labels: { a: "app.kind.a" } } },
    hours: { "x-ui-options": { referenceLabel: "app.hours.ref" } },
    list: { type: "array", items: { properties: { x: { title: "LOVE" } } } },
  },
  "x-ui-tabs": [{ title: "app.tab.main", fields: ["name"], groups: [{ title: "app.group.pay", groups: [{ title: "app.group.inner" }] }] }],
  "x-ui-table": { columns: [{ field: "name", title: "app.col.name" }], quickFilters: [{ field: "kind", all: "app.all" }], rowActions: [{ name: "x", label: "app.do.x" }] },
  "x-ui-page": { create: [{ label: "app.new" }], recordActions: [{ name: "p", label: "app.password" }] },
};

test("schemaTexts: every text the framework shows, with its place", () => {
  const texts = schemaTexts(schema);
  const at = Object.fromEntries(texts.map((x) => [x.text, x.at]));
  assert.equal(at["app.staff.title"], "/title");
  assert.equal(at["app.kind.a"], "/properties/kind/x-ui-options/labels/a");
  assert.equal(at["LOVE"], "/properties/list/items/properties/x/title");
  assert.equal(at["app.group.inner"], "/x-ui-tabs/0/groups/0/groups/0/title");
  for (const k of ["app.staff.name", "Plain help", "app.hours.ref", "app.tab.main", "app.group.pay", "app.col.name", "app.all", "app.do.x", "app.new", "app.password"]) assert.ok(k in at, k);
});

test("looksLikeKey: dotted names and capitals, not sentences", () => {
  assert.deepEqual(["app.staff.name", "LOVE", "ui.form.save", "Plain help", "Name", "e.g. this"].map(looksLikeKey), [true, true, true, false, false, false]);
});

test("labelText: an option's label written through t()", () => {
  addMessages("xx", { "app.kind.a": "Alpha (xx)" });
  assert.equal(labelText("xx", { a: "app.kind.a" }, "a"), "Alpha (xx)");
  assert.equal(labelText("xx", { a: "Literal" }, "a"), "Literal");
  assert.equal(labelText("xx", undefined, 3), "3");
  assert.equal(labelText("xx", {}, null, "—"), "—");
});

test("i18n-check: framework and schema keys a dictionary lacks", () => {
  const dir = mkdtempSync(join(tmpdir(), "ui-i18n-"));
  writeFileSync(join(dir, "staff.schema.json"), JSON.stringify(schema));
  const full = Object.fromEntries([...Object.keys(frameworkMessages()), "app.staff.title", "app.staff.name", "app.kind.a", "app.hours.ref", "LOVE", "app.tab.main", "app.group.pay", "app.group.inner", "app.col.name", "app.all", "app.do.x", "app.new", "app.password"].map((k) => [k, "x"]));
  writeFileSync(join(dir, "full.json"), JSON.stringify(full));
  const lacking = { ...full };
  delete lacking["ui.form.save"];
  delete lacking["LOVE"];
  writeFileSync(join(dir, "lacking.json"), JSON.stringify(lacking));
  const out: string[] = [];
  assert.equal(i18nCheck(["--dict", join(dir, "full.json"), dir], (l) => out.push(l)), 0);
  out.length = 0;
  assert.equal(i18nCheck(["--dict", join(dir, "lacking.json"), dir], (l) => out.push(l)), 1);
  assert.ok(out.some((l) => l.includes("missing ui.form.save")), out.join("\n"));
  assert.ok(out.some((l) => l.includes("missing LOVE") && l.includes("/properties/list/items/properties/x/title")), out.join("\n"));
  assert.ok(!out.some((l) => l.includes("Plain help")));
  // One language in two files: checked together.
  const ui = Object.fromEntries(Object.keys(frameworkMessages()).map((k) => [k, "x"]));
  const own = Object.fromEntries(Object.entries(full).filter(([k]) => !k.startsWith("ui.")));
  writeFileSync(join(dir, "ui.json"), JSON.stringify(ui));
  writeFileSync(join(dir, "own.json"), JSON.stringify(own));
  out.length = 0;
  assert.equal(i18nCheck(["--dict", `xx=${join(dir, "own.json")}`, "--dict", `xx=${join(dir, "ui.json")}`, dir], (l) => out.push(l)), 0, out.join("\n"));
  assert.ok(out.some((l) => l.startsWith("xx: 1 schema file(s)") && l.endsWith("0 framework key(s) and 0 schema key(s) missing")), out.join("\n"));
  // English: the framework's own texts count.
  out.length = 0;
  assert.equal(i18nCheck(["--dict", `en=${join(dir, "own.json")}`, dir], (l) => out.push(l)), 0, out.join("\n"));
  out.length = 0;
  assert.equal(i18nCheck(["--dict", join(dir, "full.json"), "--all", dir], (l) => out.push(l)), 1);
  assert.ok(out.some((l) => l.includes("missing Plain help")));
});

test("i18n-check: plain *.json schemas found, the dictionaries skipped, nothing read fails, framework keys in a schema", () => {
  const dir = mkdtempSync(join(tmpdir(), "ui-i18n-"));
  writeFileSync(join(dir, "employees.json"), JSON.stringify({ properties: { a: { title: "app.a" } }, "x-ui-table": { rowActions: [{ name: "edit", label: "ui.action.edit" }] } }));
  writeFileSync(join(dir, "notes.json"), JSON.stringify({ hello: "world" }));
  writeFileSync(join(dir, "en.json"), JSON.stringify({ "app.a": "A" }));
  const out: string[] = [];
  assert.equal(i18nCheck(["--dict", `en=${join(dir, "en.json")}`, dir], (l) => out.push(l)), 0, out.join("\n"));
  assert.ok(out.some((l) => l.startsWith("en: 1 schema file(s), 2 schema key(s); 0 framework")), out.join("\n"));
  // Another language: the framework key in the schema is one of the framework keys it lacks.
  out.length = 0;
  assert.equal(i18nCheck(["--dict", `xx=${join(dir, "en.json")}`, dir], (l) => out.push(l)), 1);
  assert.ok(out.some((l) => l.includes("missing ui.action.edit (")) && !out.some((l) => l.includes("missing ui.action.edit (" + "employees")), out.join("\n"));
  // --pattern: only those names.
  out.length = 0;
  assert.equal(i18nCheck(["--dict", `en=${join(dir, "en.json")}`, "--pattern", "nothing-*.json", dir], (l) => out.push(l)), 1);
  assert.ok(out[0]!.startsWith("no schema files under"), out.join("\n"));
  const empty = mkdtempSync(join(tmpdir(), "ui-i18n-"));
  out.length = 0;
  assert.equal(i18nCheck(["--dict", `en=${join(dir, "en.json")}`, empty], (l) => out.push(l)), 1);
});
