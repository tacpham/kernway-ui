// Charts: one grouped request per query change, bars and lines drawn from it, the legend, the tooltip
// by keyboard (read out), the data table, an SVG download with its colours written in.
import "../../src/components/chart/ui-chart-bar.ts";
import "../../src/components/chart/ui-chart-line.ts";
import "../../src/components/chart/ui-chart-pie.ts";
import "../../src/components/chart/ui-chart-scatter.ts";
import "../../src/components/chart/ui-sparkline.ts";
import "../../src/components/chart/ui-gauge.ts";
import "../../src/components/chart/ui-heatmap.ts";
import "../../src/components/chart/ui-funnel.ts";
import { UiQuery } from "../../src/components/query/ui-query.ts";
import type { UiChartElement } from "../../src/components/chart/chart-element.ts";
import { UiDataClient } from "../../src/data/client.ts";
import { UiMemoryAdapter } from "../../src/data/memory-adapter.ts";
import type { UiListQuery } from "../../src/data/types.ts";

const until = async (ok: () => boolean, what: string): Promise<void> => {
  for (let i = 0; i < 150; i++, await new Promise((r) => setTimeout(r, 20))) if (ok()) return;
  throw new Error(`timed out: ${what}`);
};

export const chartTests: [string, () => Promise<void>][] = [
  [
    "charts: a shared query → one grouped request; bars stacked or side by side; the legend; keyboard tooltip read out; the data table; an SVG download",
    async () => {
      const rows = [
        { id: 1, day: "2026-01-10", kind: "a", total: 10 },
        { id: 2, day: "2026-01-20", kind: "b", total: 5 },
        { id: 3, day: "2026-03-02", kind: "a", total: 7 },
        { id: 4, day: "2026-03-05", kind: "b", total: -2 },
      ];
      const asked: UiListQuery[] = [];
      const client = new UiDataClient(new UiMemoryAdapter({ sales: rows }, { onRequest: (r) => void asked.push((r as { query: UiListQuery }).query) }));
      const query = new UiQuery();
      query.id = "test-chart-query";
      query.setAttribute("resource", "sales");
      const box = document.createElement("div");
      box.style.inlineSize = "600px";
      const bar = document.createElement("ui-chart-bar") as UiChartElement;
      Object.assign(bar, { data: client });
      for (const [k, v] of Object.entries({ label: "Sales", query: query.id, x: "day:month", y: "total:sum", series: "kind", lang: "en-US" })) bar.setAttribute(k, v);
      const line = document.createElement("ui-chart-line") as UiChartElement;
      line.data = client;
      for (const [k, v] of Object.entries({ query: query.id, x: "day:month", y: "id:count", lang: "en-US" })) line.setAttribute(k, v);
      box.append(query, bar, line);
      document.getElementById("stage")!.append(box);
      try {
        await until(() => bar.querySelectorAll(".ui-chart__bar").length === 6 && line.querySelectorAll(".ui-chart__dot").length === 3, "drawn");
        const groupReads = asked.filter((q) => q.group);
        if (groupReads.length !== 2 || groupReads[0]!.limit !== 0 || JSON.stringify(groupReads[0]!.group) !== JSON.stringify([{ field: "day", bucket: "month" }, { field: "kind" }])) throw new Error(`requests: ${JSON.stringify(groupReads)}`);
        // February is filled in: 3 months, the line has a dot for each (0 orders in February).
        if (bar.values!.categories.join() !== "2026-01,2026-02,2026-03" || line.values!.series[0]!.values.join() !== "2,0,2") throw new Error(`filled months: ${JSON.stringify(line.values)}`);
        // A negative bar goes below the zero line.
        const zero = Number(bar.querySelector(".ui-chart__zero")!.getAttribute("y1"));
        const negative = [...bar.querySelectorAll<SVGRectElement>(".ui-chart__bar")].find((r) => Number(r.getAttribute("y")) >= zero - 0.5 && Number(r.getAttribute("height")) > 1);
        if (!negative) throw new Error("a negative bar below zero");
        // The legend hides a series; the last one shown cannot be hidden.
        const keys = [...bar.querySelectorAll<HTMLButtonElement>(".ui-chart__key")];
        if (keys.length !== 2) throw new Error("two legend keys");
        keys[1]!.click();
        if (bar.querySelectorAll(".ui-chart__bar").length !== 3 || bar.querySelectorAll<HTMLButtonElement>(".ui-chart__key")[1]!.getAttribute("aria-pressed") !== "false") throw new Error("hidden series");
        bar.querySelectorAll<HTMLButtonElement>(".ui-chart__key")[0]!.click();
        if (bar.querySelectorAll(".ui-chart__bar").length !== 3) throw new Error("one series always stays");
        bar.querySelectorAll<HTMLButtonElement>(".ui-chart__key")[1]!.click();
        // Keyboard: the tooltip shows the category, the values are read out.
        const plot = bar.querySelector<HTMLElement>(".ui-chart__plot")!;
        plot.focus();
        plot.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
        const tip = bar.querySelector<HTMLElement>(".ui-chart__tip")!;
        const live = bar.querySelector<HTMLElement>("[aria-live]")!;
        const said = (): string => live.textContent ?? "";
        if (tip.hidden || !tip.textContent!.startsWith("Jan 2026") || said() !== "Jan 2026: a 10, b 5") throw new Error(`tooltip: ${tip.textContent} / ${live.textContent}`);
        plot.dispatchEvent(new KeyboardEvent("keydown", { key: "End", bubbles: true }));
        if (said() !== "Mar 2026: a 7, b -2") throw new Error(`End: ${live.textContent}`);
        if (!plot.getAttribute("aria-label")!.startsWith("Sales: 3 categories, 2 series")) throw new Error(`summary: ${plot.getAttribute("aria-label")}`);
        // The data table holds the same numbers.
        const cells = [...bar.querySelectorAll(".ui-chart__table tbody tr")].map((r) => [...r.children].map((c) => c.textContent).join("|"));
        if (cells.join(";") !== "Jan 2026|10|5;Feb 2026|0|0;Mar 2026|7|-2") throw new Error(`table: ${cells.join(";")}`);
        // A search on the shared query: each chart reads once more.
        const before = asked.filter((q) => q.group).length;
        const store = query.store;
        store.patch({ q: "b" });
        await until(() => asked.filter((q) => q.group).length === before + 2, "one read per chart");
        await until(() => bar.values!.series.length === 1, "redrawn");
        // SVG download: colours written in, no var().
        let file: Blob | null = null;
        bar.addEventListener("ui-download", (e) => {
          e.preventDefault();
          file = (e as CustomEvent<{ blob: Blob }>).detail.blob;
        }, { once: true });
        await (bar as unknown as { download(k: string): Promise<void> }).download("svg");
        const text = await (file as Blob | null)?.text();
        if (!text?.startsWith("<svg") || text.includes("var(") || !/fill: (rgb|oklch|color)/.test(text)) throw new Error(`svg: ${text?.slice(0, 200)}`);
      } finally {
        box.remove();
      }
    },
  ],
  [
    "charts: a pie — slices from one measure, the legend hides slices (the rest share the whole), the keyboard reads value and share",
    async () => {
      const pie = document.createElement("ui-chart-pie") as UiChartElement;
      pie.setAttribute("lang", "en-US");
      pie.setAttribute("donut", "");
      pie.style.inlineSize = "400px";
      pie.values = { categories: ["a", "b", "c"], series: [{ name: "Orders", values: [1, 3, 4] }] };
      document.getElementById("stage")!.append(pie);
      try {
        await until(() => pie.querySelectorAll(".ui-chart__slice").length === 3, "slices");
        if (pie.querySelector(".ui-chart__total")?.textContent !== "8") throw new Error("donut total");
        const plot = pie.querySelector<HTMLElement>(".ui-chart__plot")!;
        if (!plot.getAttribute("aria-label")!.endsWith("3 slices. Arrow keys read the values.")) throw new Error(`summary: ${plot.getAttribute("aria-label")}`);
        plot.focus();
        plot.dispatchEvent(new KeyboardEvent("keydown", { key: "End", bubbles: true }));
        const live = pie.querySelector<HTMLElement>("[aria-live]")!;
        const said = (): string => live.textContent ?? "";
        if (said() !== "c: Orders 4 (50%)") throw new Error(`read: ${live.textContent}`);
        pie.querySelectorAll<HTMLButtonElement>(".ui-chart__key")[0]!.click();
        await until(() => pie.querySelectorAll(".ui-chart__slice").length === 2, "a hidden slice");
        plot.dispatchEvent(new KeyboardEvent("keydown", { key: "End", bubbles: true }));
        if (said() !== "c: Orders 4 (57.1%)") throw new Error(`after hiding: ${live.textContent}`);
      } finally {
        pie.remove();
      }
    },
  ],
  [
    "charts: a scatter — records, not totals, at most `limit` (a line says so); dots by keyboard left to right; the legend hides a series; a row per dot in the table",
    async () => {
      const rows = [
        { id: 1, name: "P1", kind: "a", price: 30, rating: 4 },
        { id: 2, name: "P2", kind: "b", price: 10, rating: 3 },
        { id: 3, name: "P3", kind: "a", price: 20, rating: 5 },
        { id: 4, name: "P4", kind: "b", price: 40, rating: 2 },
        { id: 5, name: "P5", kind: "a", price: 50, rating: 1 },
      ];
      const sc = document.createElement("ui-chart-scatter") as UiChartElement;
      sc.data = new UiDataClient(new UiMemoryAdapter({ products: rows }));
      for (const [k, v] of Object.entries({ resource: "products", x: "price", y: "rating", series: "kind", "point-label": "name", names: "Price,Rating", limit: "3", lang: "en-US", label: "Products" })) sc.setAttribute(k, v);
      sc.style.inlineSize = "500px";
      document.getElementById("stage")!.append(sc);
      try {
        await until(() => sc.querySelectorAll(".ui-chart__point").length === 3, "three dots");
        const status = sc.querySelector<HTMLElement>(".ui-chart__status")!;
        if (status.hidden || status.textContent !== "Showing 3 of 5 points.") throw new Error(`status: ${status.textContent}`);
        const plot = sc.querySelector<HTMLElement>(".ui-chart__plot")!;
        if (!plot.getAttribute("aria-label")!.startsWith("Products: 3 points, 2 series")) throw new Error(`summary: ${plot.getAttribute("aria-label")}`);
        plot.focus();
        plot.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
        const live = sc.querySelector<HTMLElement>("[aria-live]")!;
        if (live.textContent !== "P2: Price 10, Rating 3") throw new Error(`read: ${live.textContent}`);
        const cells = [...sc.querySelectorAll(".ui-chart__table tbody tr")].map((r) => [...r.children].map((c) => c.textContent).join("|"));
        if (cells.join(";") !== "P2|10|3|b;P3|20|5|a;P1|30|4|a") throw new Error(`table: ${cells.join(";")}`);
        sc.querySelectorAll<HTMLButtonElement>(".ui-chart__key")[0]!.click();
        if (sc.querySelectorAll(".ui-chart__point").length !== 1) throw new Error("series a hidden");
      } finally {
        sc.remove();
      }
    },
  ],
  [
    "ui-sparkline and ui-gauge: one named image with the trend in words; a meter with its value as text, coloured as <meter> reads it",
    async () => {
      const box = document.createElement("div");
      const s = document.createElement("ui-sparkline");
      s.setAttribute("lang", "en-US");
      s.setAttribute("label", "Sales");
      s.setAttribute("values", "3,5,,2,8");
      const g = document.createElement("ui-gauge");
      for (const [k, v] of Object.entries({ lang: "en-US", label: "Load", value: "88", low: "50", high: "80", optimum: "0" })) g.setAttribute(k, v);
      box.append(s, g);
      document.getElementById("stage")!.append(box);
      try {
        if (s.getAttribute("role") !== "img" || s.getAttribute("aria-label") !== "Sales: 5 values, from 3 to 8, lowest 2, highest 8") throw new Error(`sparkline: ${s.getAttribute("aria-label")}`);
        const d = s.querySelector(".ui-sparkline__line")!.getAttribute("d")!;
        if ((d.match(/M/g) ?? []).length !== 2) throw new Error(`a gap breaks the line: ${d}`);
        (s as unknown as { values: (number | null)[] }).values = [1, 2];
        if (!s.getAttribute("aria-label")!.startsWith("Sales: 2 values")) throw new Error("values from code");
        if (g.getAttribute("role") !== "meter" || g.getAttribute("aria-valuenow") !== "88" || g.getAttribute("aria-valuetext") !== "88" || g.dataset["uiState"] !== "poor") throw new Error(`gauge: ${g.outerHTML.slice(0, 200)}`);
        g.setAttribute("value", "60");
        if ((g.dataset["uiState"] as string) !== "fair" || g.querySelector(".ui-gauge__number")!.textContent !== "60") throw new Error("gauge after a change");
        g.setAttribute("value", "500");
        if (g.getAttribute("aria-valuenow") !== "100") throw new Error("kept within max");
      } finally {
        box.remove();
      }
    },
  ],
  [
    "ui-heatmap and ui-funnel: a cell per value shaded by it; funnel steps in `order`, the keyboard follows them with shares of the first and previous step",
    async () => {
      const box = document.createElement("div");
      box.style.inlineSize = "500px";
      const h = document.createElement("ui-heatmap") as UiChartElement;
      h.setAttribute("lang", "en-US");
      h.values = { categories: ["Mon", "Tue"], series: [{ name: "a", values: [0, 10] }, { name: "b", values: [5, null] }] };
      const f = document.createElement("ui-funnel") as UiChartElement;
      f.setAttribute("lang", "en-US");
      f.setAttribute("order", "Visits,Sign-ups,Paid");
      f.values = { categories: ["Paid", "Visits", "Sign-ups"], series: [{ name: "People", values: [50, 1000, 200] }] };
      box.append(h, f);
      document.getElementById("stage")!.append(box);
      try {
        await until(() => h.querySelectorAll(".ui-heatmap__cell[data-ui-i]").length === 4 && f.querySelectorAll(".ui-chart__bar").length === 3, "drawn");
        const shade = [...h.querySelectorAll<SVGElement>(".ui-heatmap__cell[data-ui-i]")].map((c) => c.style.getPropertyValue("--_a") || "none");
        if (shade.join() !== "0.08,1,0.54,none") throw new Error(`shades: ${shade.join()}`);
        const plot = f.querySelector<HTMLElement>(".ui-chart__plot")!;
        plot.focus();
        const live = f.querySelector<HTMLElement>("[aria-live]")!;
        const said = (): string => live.textContent ?? "";
        plot.dispatchEvent(new KeyboardEvent("keydown", { key: "Home", bubbles: true }));
        if (said() !== "Visits: People 1,000 (100% of the first step, 100% of the step before)") throw new Error(`Home: ${said()}`);
        plot.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
        if (said() !== "Sign-ups: People 200 (20% of the first step, 20% of the step before)") throw new Error(`next: ${said()}`);
        plot.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
        if (said() !== "Paid: People 50 (5% of the first step, 25% of the step before)") throw new Error(`last: ${said()}`);
        const firsts = [...f.querySelectorAll(".ui-chart__table tbody th")].map((c) => c.textContent).join();
        if (firsts !== "Visits,Sign-ups,Paid") throw new Error(`table order: ${firsts}`);
      } finally {
        box.remove();
      }
    },
  ],
];
