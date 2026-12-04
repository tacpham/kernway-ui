// ui-dashboard (components.md 17): a shop overview of figures, charts and a list as tiles. Customize
// shows each tile's toolbar: drag its handle (or focus it and use the arrow keys), resize, hide;
// the layout is kept on this device and logged below.
import "../../src/components/dashboard/ui-dashboard.ts";
import "../../src/components/card/ui-card.ts";
import "../../src/components/chart/ui-chart-bar.ts";
import "../../src/components/chart/ui-gauge.ts";
import "../../src/components/chart/ui-sparkline.ts";
import type { UiChartElement } from "../../src/components/chart/chart-element.ts";

export function render(frame: HTMLElement): void {
  const log = document.createElement("output");
  log.className = "gallery-log";
  log.setAttribute("aria-label", "Layout events");
  frame.insertAdjacentHTML(
    "beforeend",
    `<ui-dashboard editable storage-key="gallery-dashboard" label="Shop overview">
      <section data-ui-tile="revenue" data-ui-span="3"><ui-stat label="Revenue" value="48200" format="money" currency="EUR" previous="41000" period="vs last month"></ui-stat></section>
      <section data-ui-tile="orders" data-ui-span="3"><ui-stat label="Orders" value="312" previous="298" period="vs last month"></ui-stat></section>
      <section data-ui-tile="returns" data-ui-span="3"><ui-stat label="Returns" value="0.031" format="percent" previous="0.042" period="vs last month" lower-is-better></ui-stat></section>
      <section data-ui-tile="target" data-ui-span="3" data-ui-title="Monthly target"><ui-gauge label="Monthly target" value="48200" max="60000"></ui-gauge></section>
      <section data-ui-tile="sales" data-ui-span="8" data-ui-rows="2" data-ui-title="Sales by store"><ui-chart-bar label="Sales by store"></ui-chart-bar></section>
      <section data-ui-tile="trend" data-ui-span="4" data-ui-rows="2"><h2 class="gallery-subtitle">Daily visits</h2><ui-sparkline label="Daily visits" values="320,410,380,450,500,470,520,610,580,640"></ui-sparkline></section>
      <section data-ui-tile="tasks" data-ui-span="12"><h2 class="gallery-subtitle">Today</h2><ul><li>Count the cold room</li><li>Call the glass supplier</li><li>Price the clearance rack</li></ul></section>
    </ui-dashboard>`,
  );
  const sales = frame.querySelector<UiChartElement>("ui-chart-bar")!;
  sales.values = { categories: ["North", "South", "East", "West"], series: [{ name: "This month", values: [14200, 9800, 12600, 11600] }, { name: "Last month", values: [12100, 10400, 9900, 8600] }] };
  frame.querySelector("ui-dashboard")!.addEventListener("ui-layout-change", (e) => {
    log.textContent = `ui-layout-change: ${JSON.stringify((e as CustomEvent<{ layout: unknown }>).detail.layout)}`;
  });
  frame.append(log);
}
