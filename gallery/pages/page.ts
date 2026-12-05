// <ui-page> templates from one schema (acceptance D3): List+Detail by default, `?template=list`
// for the plain list, `?template=screen` for the list and each record at their own addresses
// (<ui-resource-screen>, hash routes #/customers and #/customers/{id}). The detail form has tabs (`x-ui-tabs`); an error on a closed tab shows on it.
import { UiDataClient } from "../../src/data/client.ts";
import { UiMemoryAdapter } from "../../src/data/memory-adapter.ts";
import type { UiSchema } from "../../src/schema/types.ts";
import { UiPage } from "../../src/components/page/ui-page.ts";
import { UiResourceScreen } from "../../src/components/page/ui-resource-screen.ts";

const first = ["Ann", "Ben", "Cara", "Dan", "Eva", "Finn", "Gail", "Hugo", "Iris", "Jack", "Kim", "Leo"];
const last = ["Lee", "Moore", "Park", "Reed", "Shaw", "Young"];
const customers = Array.from({ length: 64 }, (_, i) => {
  const n = i + 1;
  const company = n % 4 === 0;
  const name = company ? `${last[n % last.length]} & ${first[n % first.length]} Ltd` : `${first[(n * 7) % first.length]} ${last[n % last.length]}`;
  return {
    id: n,
    version: 1,
    code: `CUS-${String(n).padStart(3, "0")}`,
    name,
    kind: company ? "company" : "person",
    ...(company ? { taxId: `0${String(310000000 + n * 7919).slice(0, 9)}` } : {}),
    email: `${name.toLowerCase().replace(/[^a-z]+/g, ".").replace(/^\.|\.$/g, "")}@example.com`,
    phone: `09${String(10000000 + n * 1234567).slice(-8)}`,
    address: { street: `${n} Main Street`, city: ["Springfield", "Riverton", "Lakewood", "Hillview"][n % 4] as string },
    creditLimit: (n % 9) * 5_000_000,
    vip: n % 5 === 0,
  };
});

export const customersSchema = {
  type: "object",
  title: "Customers",
  resource: "customers",
  required: ["name", "email"],
  "x-ui-table": {
    pageSize: 10,
    detailRoute: "/customers/{id}",
    columns: [
      { field: "code", "x-ui-sortable": true, "x-ui-filterable": "text" },
      { field: "name", "x-ui-sortable": true, "x-ui-filterable": "text" },
      { field: "kind" },
      { field: "email" },
      { field: "creditLimit", "x-ui-sortable": true },
      { field: "phone", hidden: true },
    ],
    rowActions: [
      { name: "open", label: "ui.action.open" },
      { type: "separator" },
      { name: "delete", label: "ui.action.delete", danger: true, confirm: true },
    ],
  },
  "x-ui-tabs": [
    { title: "General", fields: ["code", "name", "kind", "taxId"] },
    { title: "Contact", fields: ["email", "phone", "address"] },
    { title: "Finance", fields: ["creditLimit", "vip", "note"] },
  ],
  properties: {
    code: { title: "Code", type: "string", readOnly: true },
    name: { title: "Name", type: "string", minLength: 2, maxLength: 120 },
    kind: { title: "Kind", enum: ["person", "company"], "x-ui-options": { labels: { person: "Person", company: "Company" } } },
    taxId: { title: "Tax ID", type: "string", pattern: "^[0-9]{10}$", "x-ui-visibleWhen": { $field: "/kind", eq: "company" }, "x-ui-requiredWhen": { $field: "/kind", eq: "company" } },
    email: { title: "Email", type: "string", format: "email" },
    phone: { title: "Phone", type: "string", pattern: "^0[0-9]{9}$" },
    address: {
      title: "Address",
      type: "object",
      properties: { street: { title: "Street", type: "string" }, city: { title: "City", type: "string" } },
    },
    creditLimit: { title: "Credit limit", type: "number", widget: "money", minimum: 0, multipleOf: 1000, "x-ui-options": { currency: "JPY" } },
    vip: { title: "VIP", type: "boolean" },
    note: { title: "Note", type: "string", maxLength: 2000 },
  },
} as UiSchema;

export function render(frame: HTMLElement): void {
  const log = document.createElement("p");
  log.className = "gallery-log";
  log.setAttribute("aria-label", "Last request");
  const regions = ["North", "South", "East", "West"].map((name) => ({ id: name.toLowerCase(), name }));
  const db = new UiMemoryAdapter({ customers: customers.map((c) => ({ ...c, regionId: ["north", "south", "east", "west"][c.id % 4] })), regions }, {
    latency: 250,
    onRequest: (c) => {
      const q = c.query ?? {};
      log.textContent = `${c.method} /${c.resource}${c.id !== undefined ? `/${c.id}` : ""}${c.query ? ` page=${q.page ?? 1}` : ""}${q.sort ? ` sort=${q.sort}` : ""}${q.filter ? ` filter=${JSON.stringify(q.filter)}` : ""}`;
    },
  });
  const template = new URLSearchParams(location.search).get("template");
  if (template === "screen") {
    const screen = new UiResourceScreen();
    screen.data = new UiDataClient(db);
    // Widgets loaded when their field first appears (a record's address opened directly must show them too).
    const extra = {
      photo: { title: "Photo", type: "string", widget: "photo", "x-ui-options": { nameField: "name", store: "data-url" } },
      colour: { title: "Colour", type: "string", widget: "color", "x-ui-options": { picker: false, palette: ["#0f766e", "#b91c1c", "#1d4ed8", "#a16207"] } },
      mobile: { title: "Mobile", type: "string", widget: "phone", "x-ui-options": { country: "US" } },
      regionId: { title: "Region", type: "string", "x-ui-options": { resource: "regions", labelField: "name" } },
      hours: { title: "Opening hours", type: "array", widget: "week-hours" },
      // The Pay tab: groups with their own columns, and one value per region (reference-map).
      payType: { title: "Pay type", type: "string", enum: ["hourly", "salary", "commission"], default: "hourly" },
      payRule: { title: "Base pay rule", type: "string", enum: ["fixed", "minimum"] },
      basePay: { title: "Base pay", type: "number", widget: "money", minimum: 0, "x-ui-readonlyWhen": { $field: "/payType", eq: "commission" } },
      method: { title: "Calculation", type: "string", enum: ["gross", "net"] },
      check: { title: "Check", type: "number", widget: "percent", minimum: 0, maximum: 100 },
      cash: { title: "Cash", type: "number", widget: "percent", minimum: 0, maximum: 100 },
      tax: { title: "Tax withheld on cash", type: "boolean", widget: "switch" },
      regionCommission: {
        title: "By region",
        type: "object",
        additionalProperties: { type: "number", minimum: 0, maximum: 100, default: 0 },
        widget: "reference-map",
        "x-ui-options": { resource: "regions", labelField: "name", value: { widget: "percent" }, cols: 3 },
      },
      productCommission: { title: "Products", type: "number", widget: "percent", minimum: 0, maximum: 100 },
    };
    screen.schema = {
      ...customersSchema,
      properties: { ...customersSchema.properties, ...extra },
      "x-ui-tabs": [...(customersSchema["x-ui-tabs"] as object[]), { title: "Profile", fields: ["colour", "mobile", "regionId", "hours"] },
        {
          title: "Pay",
          groups: [
            { cols: 4, fields: ["payType", "payRule", "basePay", "method"] },
            { cols: 3, fields: ["check", "cash", "tax"] },
            { title: "Commission", groups: [{ title: "Services", fields: ["regionCommission"], width: 2 }, { title: "Products", fields: ["productCommission"], width: 1 }] },
          ],
        },
      ],
      "x-ui-page": { ...(customersSchema["x-ui-page"] as object), routes: { list: "#/customers", detail: "#/customers/{id}", new: "#/customers/new" } },
      "x-ui-layout": { cols: 4, aside: ["photo"] },
    } as UiSchema;
    if (!location.hash) history.replaceState(null, "", "#/customers");
    frame.append(screen, log);
    return;
  }
  const page = new UiPage();
  if (template === "list" || template === "list-detail") page.template = template;
  page.data = new UiDataClient(db);
  page.schema = customersSchema;
  page.addEventListener("ui-row-open", (e) => {
    // The list template navigates; in the gallery, show where to instead.
    if (page.template !== "list") return;
    e.preventDefault();
    log.textContent = `navigate to ${(e as CustomEvent<{ href: string }>).detail.href}`;
  });
  frame.append(page, log);
  const open = Number(new URLSearchParams(location.search).get("open"));
  if (open > 0) void page.open(open);
}
