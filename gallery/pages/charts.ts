// Charts (components.md 11): bar (grouped, stacked, horizontal), line, area, pie and donut on one shared query
// with a table, so searching or filtering the table redraws every chart; one by hand with negatives.
import "../../src/components/chart/ui-chart-bar.ts";
import "../../src/components/chart/ui-chart-line.ts";
import "../../src/components/chart/ui-chart-pie.ts";
import "../../src/components/chart/ui-chart-combo.ts";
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
  const client = new UiDataClient(new UiMemoryAdapter({ orders }, { latency: 150, onRequest: () => void (counts.textContent = `requests: ${++sent}`) }));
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
  frame.append(note, query, grid, counts, table);
}
