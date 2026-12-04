// ui-table over an in-memory backend with latency (components.md 2, mode `pages`): server-side
// sort / search / column filters, multi-select with "select all matching", rows as links, a totals
// row computed by the server over every matching row.
import { UiDataClient } from "../../src/data/client.ts";
import { UiMemoryAdapter } from "../../src/data/memory-adapter.ts";
import { UiQuery } from "../../src/components/query/ui-query.ts";
import type { UiSchema } from "../../src/schema/types.ts";
import type { UiAdapter, UiRecord } from "../../src/data/types.ts";
import { UiTable } from "../../src/components/table/ui-table.ts";

const names = ["Ann Lee", "Ben Moore", "Cara Park", "Dan Reed", "Eva Shaw", "Finn Young", "Gail Lee", "Hugo Moore", "Iris Park", "Jack Reed", "Kim Shaw", "Leo Young"];
const statuses = ["new", "paid", "shipped", "cancelled"];
// Long enough to be cut in the `truncate` column at most widths.
const notes = ["", "Leave the parcel with the neighbour at number 12 if nobody answers the door.", "Gift wrap, no invoice in the box.", "Call before delivery: the gate code changes every week and the office closes at 17:00."];
export const orders = Array.from({ length: 237 }, (_, i) => {
  const n = i + 1;
  const day = 1 + ((n * 7) % 28);
  return {
    id: n,
    code: `ORD-${String(n).padStart(4, "0")}`,
    customer: names[(n * 5) % names.length] as string,
    orderedOn: `2026-${String(1 + (n % 11)).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
    total: ((n * 7919) % 500) * 10000 + 50000,
    status: statuses[(n * 3) % statuses.length] as string,
    paid: n % 3 !== 0,
    note: notes[n % notes.length] as string,
  };
});

export const ordersSchema: UiSchema = {
  type: "object",
  resource: "orders",
  "x-ui-table": {
    selection: "multi",
    detailRoute: "#/orders/{id}",
    pageSize: 10,
    rowActions: [
      { name: "edit", label: "ui.action.edit" },
      { name: "duplicate", label: "ui.action.duplicate" },
      { type: "separator" },
      { name: "delete", label: "ui.action.delete", danger: true, confirm: true, roles: ["manager"] },
    ],
    bulkActions: ["export", "delete"],
    url: true,
    views: true,
    columns: [
      { field: "code", "x-ui-sortable": true, "x-ui-filterable": "text" },
      { field: "customer", "x-ui-sortable": true, "x-ui-filterable": "text" },
      { field: "orderedOn", "x-ui-sortable": true, "x-ui-filterable": "date-range", "x-ui-groupable": "month" },
      { field: "total", "x-ui-sortable": true, aggregate: "sum", "x-ui-filterable": "range" },
      { field: "status", "x-ui-filterable": "enum", "x-ui-groupable": true },
      { field: "paid", "x-ui-filterable": "boolean", "x-ui-groupable": true },
      { field: "note", truncate: true },
    ],
  },
  properties: {
    code: { title: "Code", type: "string", "x-ui-sortable": true, "x-ui-filterable": "text" },
    customer: { title: "Customer", type: "string", "x-ui-sortable": true, "x-ui-filterable": "text" },
    orderedOn: { title: "Ordered on", type: "string", format: "date", "x-ui-sortable": true },
    total: { title: "Total", type: "number", widget: "money", "x-ui-sortable": true },
    status: {
      title: "Status",
      enum: statuses,
      widget: "badge",
      "x-ui-options": { labels: { new: "New", paid: "Paid", shipped: "Shipped", cancelled: "Cancelled" }, tones: { new: "primary", paid: "success", shipped: "neutral", cancelled: "danger" } },
    },
    paid: { title: "Paid", type: "boolean" },
    note: { title: "Note", type: "string" },
  },
} as UiSchema;

export function render(frame: HTMLElement): void {
  const log = document.createElement("p");
  log.className = "gallery-log";
  log.setAttribute("aria-label", "Last request");
  // Requests sent and cancelled (acceptance T2: 5 characters typed → 1 request; the old one cancelled).
  // `?latency=2000` slows the fake server so a second change lands while the first is still out.
  const counts = document.createElement("p");
  counts.className = "gallery-log";
  counts.setAttribute("aria-label", "Request count");
  let sent = 0;
  let cancelled = 0;
  const show = (): void => void (counts.textContent = `requests: ${sent}, cancelled: ${cancelled}`);
  show();
  const db = new UiMemoryAdapter({ orders }, {
    latency: Number(new URLSearchParams(location.search).get("latency")) || 300,
    onRequest: (c) => {
      sent++;
      c.signal?.addEventListener("abort", () => {
        cancelled++;
        show();
      });
      show();
      const q = c.query ?? {};
      log.textContent = `GET /${c.resource} ${q.offset !== undefined ? `offset=${q.offset} limit=${q.limit}` : `page=${q.page ?? 1} size=${q.size ?? ""}`}${q.sort ? ` sort=${q.sort}` : ""}${q.q ? ` q=${q.q}` : ""}${q.filter ? ` filter=${JSON.stringify(q.filter)}` : ""}`;
    },
  });
  const table = new UiTable();
  table.data = new UiDataClient(db);
  table.schema = ordersSchema;
  const picked = document.createElement("pre");
  picked.className = "gallery-json";
  picked.setAttribute("aria-label", "Selection sent to the server");
  picked.tabIndex = 0;
  picked.textContent = "{}";
  table.addEventListener("ui-selection-change", (e) => (picked.textContent = JSON.stringify((e as CustomEvent).detail, null, 2)));
  table.addEventListener("ui-bulk-action", (e) => {
    const d = (e as CustomEvent<{ name: string; count: number; request: unknown }>).detail;
    picked.textContent = `bulk ${d.name} on ${d.count} rows: ${JSON.stringify(d.request)}`;
  });
  table.addEventListener("ui-row-action", (e) => {
    const d = (e as CustomEvent<{ name: string; id: unknown }>).detail;
    picked.textContent = `action ${d.name} on ${String(d.id)}`;
  });
  table.addEventListener("ui-row-open", (e) => {
    e.preventDefault();
    picked.textContent = `open ${(e as CustomEvent<{ href: string }>).detail.href}`;
  });
  // Pages or infinite scroll (by offset), switchable while the table is on screen.
  const modes = document.createElement("div");
  modes.className = "gallery-modes";
  modes.setAttribute("role", "group");
  modes.setAttribute("aria-label", "Loading mode");
  const initial = new URLSearchParams(location.search).get("mode") === "infinite" ? "infinite" : "pages";
  table.mode = initial;
  for (const [mode, label] of [["pages", "Pages"], ["infinite", "Infinite scroll"]] as const) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "ui-button";
    b.dataset["uiSize"] = "small";
    b.textContent = label;
    b.setAttribute("aria-pressed", String(mode === initial));
    b.addEventListener("click", () => {
      table.mode = mode;
      for (const x of modes.children) x.setAttribute("aria-pressed", String(x === b));
    });
    modes.append(b);
  }
  frame.append(modes, table, log, counts, picked);
  sharedQuery(frame);
  rowDetails(frame);
  cellEditing(frame);
  millionRows(frame);
}

/**
 * In-cell editing (components.md 2.10), batch mode: double click or F2 on a cell opens its widget;
 * changed cells are marked until "Save changes". The code is read-only; a customer needs 2
 * characters, a total cannot be negative.
 */
function cellEditing(frame: HTMLElement): void {
  const title = document.createElement("h2");
  title.className = "gallery-subtitle";
  title.textContent = "Editing in cells";
  const p = ordersSchema.properties!;
  const table = new UiTable();
  table.data = new UiDataClient(new UiMemoryAdapter({ orders: orders.slice(0, 6).map((o) => ({ ...o, version: 1 })) }, { latency: 200 }));
  table.schema = {
    type: "object",
    resource: "orders",
    required: ["customer"],
    properties: {
      code: { ...p["code"], readOnly: true },
      customer: { ...p["customer"], minLength: 2 },
      total: { ...p["total"], minimum: 0 },
      status: p["status"],
      paid: p["paid"],
    },
    "x-ui-table": { pageSize: 6, edit: "batch" },
  } as UiSchema;
  frame.append(title, table);
}

/**
 * Row expansion (components.md 2.6, acceptance T3): ▸ opens an order's lines in a nested table,
 * read on the first opening only; one order open at a time.
 */
function rowDetails(frame: HTMLElement): void {
  const title = document.createElement("h2");
  title.className = "gallery-subtitle";
  title.textContent = "Row details";
  const items = ["Paper", "Ink", "Stapler", "Folder", "Pens"];
  const lines = (id: number): UiRecord[] =>
    Array.from({ length: 1 + (id % 4) }, (_, k) => ({ id: k + 1, item: items[(id + k) % items.length], qty: 1 + ((id * (k + 3)) % 9), price: (((id + k) * 37) % 90) * 1000 + 5000 }));
  const db = new UiMemoryAdapter({ orders: orders.slice(0, 12) }, { latency: 200 });
  const adapter: UiAdapter = {
    list: (resource, q, opts) => {
      const order = /^orders\/(\d+)\/lines$/.exec(resource);
      if (!order) return db.list(resource, q, opts);
      return new Promise((resolve) => setTimeout(() => resolve({ items: lines(Number(order[1])), total: lines(Number(order[1])).length }), 200));
    },
    get: (r, id, o) => db.get(r, id, o),
    create: (r, d) => db.create(r, d),
    update: (r, id, d, v) => db.update(r, id, d, v),
    remove: (r, id, v) => db.remove(r, id, v),
  };
  const table = new UiTable();
  table.data = new UiDataClient(adapter);
  table.schema = {
    type: "object",
    resource: "orders",
    properties: { code: ordersSchema.properties!["code"], customer: ordersSchema.properties!["customer"], total: ordersSchema.properties!["total"] },
    "x-ui-table": {
      pageSize: 5,
      expand: {
        type: "table",
        resource: "orders/{id}/lines",
        single: true,
        schema: {
          properties: {
            item: { type: "string", title: "Item" },
            qty: { type: "integer", title: "Qty" },
            price: { type: "number", title: "Price", widget: "money" },
          },
          "x-ui-table": { pageSize: 10 },
        },
      },
    },
  } as UiSchema;
  frame.append(title, table);
}

/**
 * Virtual mode (components.md 2.2, acceptance T1): a million rows made on demand by a small adapter,
 * read in blocks of 100 as the scroll moves; the DOM holds only the rows in view.
 */
function millionRows(frame: HTMLElement): void {
  const title = document.createElement("h2");
  title.className = "gallery-subtitle";
  title.textContent = "A million rows";
  const total = 1_000_000;
  const log = document.createElement("p");
  log.className = "gallery-log";
  log.setAttribute("aria-label", "Blocks read");
  let reads = 0;
  const row = (i: number): UiRecord => ({ id: i + 1, code: `ROW-${String(i + 1).padStart(7, "0")}`, amount: ((i * 7919) % 100_000) / 100 });
  const adapter: UiAdapter = {
    list: (_resource, q, opts) =>
      new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          const offset = q.offset ?? 0;
          const desc = q.sort === "-id";
          const items = Array.from({ length: Math.max(0, Math.min(q.limit ?? 100, total - offset)) }, (_, k) => row(desc ? total - 1 - offset - k : offset + k));
          log.textContent = `blocks read: ${++reads}, last offset ${offset}`;
          resolve({ items, total });
        }, 120);
        opts?.signal?.addEventListener("abort", () => {
          clearTimeout(timer);
          reject(opts.signal?.reason);
        });
      }),
    get: (_r, id) => Promise.resolve(row(Number(id) - 1)),
    create: () => Promise.reject(new Error("read only")),
    update: () => Promise.reject(new Error("read only")),
    remove: () => Promise.reject(new Error("read only")),
  };
  const table = new UiTable();
  table.data = new UiDataClient(adapter);
  table.schema = {
    resource: "rows",
    type: "object",
    properties: {
      id: { type: "integer", title: "#", "x-ui-sortable": true },
      code: { type: "string", title: "Code" },
      amount: { type: "number", title: "Amount" },
    },
    "x-ui-table": { mode: "virtual" },
  } as UiSchema;
  frame.append(title, table, log);
}

/**
 * Two tables on one `<ui-query>` (architecture 4.4, acceptance A3): sorting, searching or paging one
 * changes the other, a Clear button sends the query a command, and each change makes one request
 * (both tables read through one data client, which shares identical reads).
 */
function sharedQuery(frame: HTMLElement): void {
  const title = document.createElement("h2");
  title.className = "gallery-subtitle";
  title.textContent = "Shared query";
  const query = new UiQuery();
  query.id = "gallery-orders";
  query.setAttribute("resource", "orders");
  query.setAttribute("sort", "-total");
  query.setAttribute("size", "5");
  const counts = document.createElement("p");
  counts.className = "gallery-log";
  counts.setAttribute("aria-label", "Shared query requests");
  let sent = 0;
  const client = new UiDataClient(
    new UiMemoryAdapter({ orders }, {
      latency: 200,
      onRequest: () => void (counts.textContent = `requests: ${++sent}`),
    }),
  );
  const clear = document.createElement("button");
  clear.type = "button";
  clear.className = "ui-button";
  clear.dataset["uiSize"] = "small";
  clear.textContent = "Clear search and filters";
  clear.setAttribute("commandfor", query.id);
  clear.setAttribute("command", "--clear");
  const tables = [0, 1].map(() => {
    const t = new UiTable();
    t.setAttribute("query", query.id);
    t.data = client;
    t.schema = ordersSchema;
    return t;
  });
  frame.append(title, query, clear, ...tables, counts);
}
