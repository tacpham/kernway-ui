// Charts: one grouped request per query change, bars and lines drawn from it, the legend, the tooltip
// by keyboard (read out), the data table, an SVG download with its colours written in.
import "../../src/components/chart/ui-chart-bar.ts";
import "../../src/components/chart/ui-chart-line.ts";
import "../../src/components/chart/ui-chart-pie.ts";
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
];
