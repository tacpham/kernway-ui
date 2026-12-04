// Charts (components.md 11): bar (grouped, stacked, horizontal), line, area, pie, donut, combo, scatter, heat map, funnel, sparkline and gauge on one shared query
// with a table, so searching or filtering the table redraws every chart; one by hand with negatives.
import "../../src/components/chart/ui-chart-bar.ts";
import "../../src/components/chart/ui-chart-line.ts";
import "../../src/components/chart/ui-chart-pie.ts";
import "../../src/components/chart/ui-chart-combo.ts";
import "../../src/components/chart/ui-chart-scatter.ts";
import "../../src/components/chart/ui-sparkline.ts";
import "../../src/components/chart/ui-gauge.ts";
import "../../src/components/chart/ui-heatmap.ts";
import "../../src/components/chart/ui-funnel.ts";
import { UiPivot } from "../../src/components/pivot/ui-pivot.ts";
import type { UiSchema } from "../../src/schema/types.ts";
import { UiQuery } from "../../src/components/query/ui-query.ts";
import { UiTable } from "../../src/components/table/ui-table.ts";
import type { UiChartElement } from "../../src/components/chart/chart-element.ts";
import { UiDataClient } from "../../src/data/client.ts";
import { UiMemoryAdapter } from "../../src/data/memory-adapter.ts";
import { orders, ordersSchema } from "./table.ts";

export function render(frame: HTMLElement): void {
  const counts = document.createElement("p");
  counts.className = "gallery-log";
  let sent = 0;
  const kinds = ["Tools", "Garden", "Kitchen"];
  const products = Array.from({ length: 1200 }, (_, i) => ({
    id: i + 1,
    name: `Product ${i + 1}`,
    kind: kinds[i % 3] as string,
    price: 5 + ((i * 37) % 200) + (i % 3) * 40,
    rating: Math.round((2 + ((i * 13) % 30) / 10 + (i % 3) * 0.3) * 10) / 10,
  }));
  const client = new UiDataClient(new UiMemoryAdapter({ orders, products }, { latency: 150, onRequest: () => void (counts.textContent = `requests: ${++sent}`) }));
  const query = new UiQuery();
  query.id = "chart-orders";
  query.setAttribute("resource", "orders");
  query.setAttribute("size", "5");
  const note = document.createElement("p");
  note.textContent = "The charts and the table follow one query: search or filter the table and every chart is drawn again. Focus a chart and use the arrow keys; the legend hides and shows series.";
  const grid = document.createElement("div");
  grid.className = "gallery-charts";
  const chart = (tag: string, attrs: Record<string, string>): UiChartElement => {
    const c = document.createElement(tag) as UiChartElement;
    for (const [k, v] of Object.entries(attrs)) c.setAttribute(k, v);
    c.data = client;
    grid.append(c);
    return c;
  };
  const money = JSON.stringify({ style: "currency", currency: "USD", maximumFractionDigits: 0 });
  chart("ui-chart-bar", { label: "Sales by month and status", query: query.id, x: "orderedOn:month", y: "total:sum", series: "status", stacked: "", format: money });
  chart("ui-chart-line", { label: "Orders per month", query: query.id, x: "orderedOn:month", y: "id:count" });
  chart("ui-chart-area", { label: "Orders by status (stacked)", query: query.id, x: "orderedOn:quarter", y: "id:count", series: "status", stacked: "" });
  chart("ui-chart-combo", { label: "Sales (bars) and orders (line, right axis)", query: query.id, x: "orderedOn:month", y: "total:sum,id:count", names: "Sales,Orders", dual: "" });
  chart("ui-chart-pie", { label: "Orders by status", query: query.id, x: "status", y: "id:count" });
  chart("ui-chart-pie", { label: "Sales by status (donut)", query: query.id, x: "status", y: "total:sum", donut: "", format: money });
  chart("ui-chart-bar", { label: "Sales by customer", query: query.id, x: "customer", y: "total:sum", horizontal: "", format: money });
  chart("ui-chart-scatter", { label: "Price and rating (records, not totals)", resource: "products", x: "price", y: "rating", series: "kind", "point-label": "name", names: "Price,Rating", limit: "300" });
  chart("ui-heatmap", { label: "Orders by month and status", query: query.id, x: "orderedOn:month", y: "id:count", series: "status" });
  const funnel = chart("ui-funnel", { label: "Sign-up funnel (values set by hand)", order: "Visits,Sign-ups,Trials,Paid" });
  funnel.values = { categories: ["Paid", "Visits", "Trials", "Sign-ups"], series: [{ name: "People", values: [150, 5000, 600, 1200] }] };
  const own = chart("ui-chart-bar", { label: "Profit and loss (values set by hand)" });
  own.values = {
    categories: ["Q1", "Q2", "Q3", "Q4"],
    series: [
      { name: "Shop", values: [12, -4, 8, 15] },
      { name: "Online", values: [5, 9, -2, 11] },
    ],
  };
  const table = new UiTable();
  table.setAttribute("query", query.id);
  table.data = client;
  table.schema = ordersSchema;
  // Small ones: a trend in a sentence or a cell, a measurement on a dial.
  const small = document.createElement("div");
  small.className = "gallery-charts-small";
  const trend = (text: string, values: string, kind?: string): HTMLElement => {
    const p = document.createElement("p");
    const s = document.createElement("ui-sparkline");
    s.setAttribute("values", values);
    s.setAttribute("label", text);
    if (kind) s.setAttribute("kind", kind);
    p.append(`${text} `, s);
    return p;
  };
  const gauge = (attrs: Record<string, string>): HTMLElement => {
    const g = document.createElement("ui-gauge");
    for (const [k, v] of Object.entries(attrs)) g.setAttribute(k, v);
    return g;
  };
  small.append(
    trend("Sales, last 12 weeks", "12,14,11,15,18,17,21,19,24,23,27,30"),
    trend("Returns, last 12 weeks", "5,4,6,3,7,2,4,,3,5,2,1", "bar"),
    trend("Visitors, last 12 days", "300,320,280,350,400,390,420,410,460,430,480,520", "area"),
    gauge({ label: "Stock level", value: "72", low: "30", high: "60", optimum: "100", format: JSON.stringify({ style: "unit", unit: "percent" }) }),
    gauge({ label: "Server load", value: "88", low: "50", high: "80", optimum: "0", format: JSON.stringify({ style: "unit", unit: "percent" }) }),
    gauge({ label: "Monthly target", value: "41500", max: "60000", format: money }),
  );
  // A pivot on the same query: customers by month, the value and both axes picked from the schema.
  const pivotTitle = document.createElement("h2");
  pivotTitle.className = "gallery-subtitle";
  pivotTitle.textContent = "Pivot";
  const pivot = new UiPivot();
  pivot.id = "orders-pivot";
  const props = ordersSchema.properties!;
  pivot.schema = {
    ...ordersSchema,
    properties: {
      ...props,
      customer: { ...props["customer"], "x-ui-groupable": true },
      status: { ...props["status"], "x-ui-groupable": true },
      paid: { ...props["paid"], "x-ui-groupable": true },
      orderedOn: { ...props["orderedOn"], "x-ui-groupable": "quarter" },
    },
  } as UiSchema;
  for (const [k, v] of Object.entries({ label: "Orders", query: query.id, rows: "customer", columns: "orderedOn:quarter", value: "total:sum", heat: "" })) pivot.setAttribute(k, v);
  pivot.data = client;
  frame.append(note, query, grid, small, pivotTitle, pivot, counts, table);
}
