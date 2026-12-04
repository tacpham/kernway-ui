// Import: rows from a file into the customers below (CSV, TSV, XLSX or JSON). "Use a sample file"
// loads one with a few mistakes to fix in the preview; the table's Export makes a file to import back.
import "../../src/components/import/ui-import.ts";
import "../../src/components/table/ui-table.ts";
import type { UiImport } from "../../src/components/import/ui-import.ts";
import type { UiTable } from "../../src/components/table/ui-table.ts";
import { UiDataClient } from "../../src/data/client.ts";
import { UiMemoryAdapter } from "../../src/data/memory-adapter.ts";
import type { UiSchema } from "../../src/schema/types.ts";

const schema = {
  resource: "customers",
  type: "object",
  required: ["code", "name"],
  properties: {
    id: { type: "integer", readOnly: true },
    code: { type: "string", title: "Code", maxLength: 8, "x-ui-unique": true },
    name: { type: "string", title: "Name", minLength: 2 },
    kind: { type: "string", title: "Kind", enum: ["person", "company"], "x-ui-options": { labels: { person: "Person", company: "Company" } } },
    email: { type: "string", title: "Email", format: "email" },
    creditLimit: { type: "number", title: "Credit limit", widget: "money", minimum: 0 },
    vip: { type: "boolean", title: "VIP" },
  },
  "x-ui-table": { pageSize: 5 },
} as unknown as UiSchema;

const SAMPLE = [
  "Customer code;Name;Type;E-mail;Credit limit;VIP",
  "C-101;Ann Lee;Person;ann@example.com;1.500,00;yes",
  "C-102;Northwind Ltd;Company;sales@example.com;25.000;no",
  "C-103;B;Person;not-an-email;-10;maybe",
  "C-104;Bo Chen;Person;bo@example.com;800;",
].join("\r\n");

function heading(frame: HTMLElement, text: string): void {
  const h = document.createElement("h2");
  h.className = "gallery-subtitle";
  h.textContent = text;
  frame.append(h);
}

export function render(frame: HTMLElement): void {
  const client = new UiDataClient(new UiMemoryAdapter({ customers: [{ id: 1, code: "C-001", name: "Existing customer", kind: "company", creditLimit: 5000, vip: false }] }));
  heading(frame, "Import customers");
  const box = document.createElement("div");
  box.className = "gallery-demo";
  const imp = document.createElement("ui-import") as UiImport;
  imp.schema = schema;
  imp.data = client;
  const sample = document.createElement("button");
  sample.type = "button";
  sample.className = "ui-button";
  sample.textContent = "Use a sample file";
  sample.addEventListener("click", () => {
    imp.reset();
    void imp.load(new File([SAMPLE], "customers.csv", { type: "text/csv" }));
  });
  const bar = document.createElement("p");
  bar.append(sample);
  box.append(bar, imp);
  frame.append(box);

  heading(frame, "Customers");
  const table = document.createElement("ui-table") as UiTable;
  table.schema = schema;
  table.data = client;
  frame.append(table);
}
