// The report template of ui-page: a period on one shared query with figures, charts and the table;
// a preset to start, the time zone moving the period's ends and the charts' days, Clear filters
// emptying the period.
import "../../src/components/page/ui-page.ts";
import type { UiPage } from "../../src/components/page/ui-page.ts";
import type { UiQuery } from "../../src/components/query/ui-query.ts";
import { UiDataClient } from "../../src/data/client.ts";
import { rangeOf } from "../../src/data/query-store.ts";
import { UiMemoryAdapter } from "../../src/data/memory-adapter.ts";
import type { UiSchema } from "../../src/schema/types.ts";

const tick = (ms = 0): Promise<void> => new Promise((r) => setTimeout(r, ms));
const check = (ok: boolean, what: string): void => {
  if (!ok) throw new Error(what);
};
const until = async (ok: () => boolean, what: string): Promise<void> => {
  for (let i = 0; i < 150; i++, await tick(20)) if (ok()) return;
  throw new Error(`timed out: ${what}`);
};

export const reportTests: [string, () => Promise<void>][] = [
  [
    "ui-page report: a preset period on one query (figures, charts, table), the zone moves its ends, Clear filters empties it",
    async () => {
      const midnight = Math.floor(Date.now() / 86_400_000) * 86_400_000;
      // Two sales a day for 20 days before today, at 01:00 and 20:00 UTC.
      const sales = Array.from({ length: 40 }, (_, i) => ({
        id: i + 1, number: `S-${i + 1}`, channel: i % 2 ? "store" : "online", amount: 10,
        at: new Date(midnight - (Math.floor(i / 2) + 1) * 86_400_000 + (i % 2 ? 20 : 1) * 3_600_000).toISOString(),
      }));
      const page = document.createElement("ui-page") as UiPage;
      page.data = new UiDataClient(new UiMemoryAdapter({ sales }));
      page.schema = {
        type: "object",
        title: "Sales",
        resource: "sales",
        "x-ui-page": { template: "report", create: false },
        "x-ui-report": {
          range: { field: "at", presets: ["last7", "last30"], default: "last7", timezones: ["UTC", "Asia/Ho_Chi_Minh"] },
          stats: [{ y: "id:count", label: "Sales" }, { y: "amount:sum", label: "Total" }],
          charts: [{ type: "bar", x: "at:day", y: "amount:sum", label: "By day" }],
        },
        "x-ui-table": { columns: [{ field: "number" }, { field: "at" }, { field: "amount" }] },
        properties: { id: { type: "integer" }, number: { type: "string", title: "Number" }, at: { type: "string", format: "date-time", title: "Time" }, channel: { type: "string" }, amount: { type: "number", title: "Amount" } },
      } as unknown as UiSchema;
      page.lang = "en-US";
      document.getElementById("stage")?.append(page);
      try {
        await until(() => !!page.querySelector("ui-query"), "the report's parts");
        const store = page.querySelector<UiQuery>("ui-query")!.store;
        const text = (): string | undefined => store.state.peek().filters["at"];
        const stat = (i: number): string => page.querySelectorAll(".ui-report__stats ui-stat")[i]?.querySelector(".ui-stat__value")?.textContent ?? "";
        await until(() => !!text() && stat(0) !== "" && stat(0) !== "—", "the preset period and the figures");
        const form = page.querySelector<HTMLElement & { form: { get(p: string): unknown; set(p: string, v: unknown): void } }>(".ui-report__filters ui-context")!.form;
        // The browser's zone when listed, else the first; the period's ends are 00:00 there.
        const mid = (zone: unknown): string => (zone === "UTC" ? "T00:00:00.000Z" : "T17:00:00.000Z");
        const first = form.get("/zone");
        const browser = Intl.DateTimeFormat().resolvedOptions().timeZone;
        check(first === (browser === "Asia/Ho_Chi_Minh" ? browser : "UTC"), `the starting zone: ${String(first)}`);
        check(rangeOf(text())!.from!.endsWith(mid(first)) && rangeOf(text())!.to!.endsWith(mid(first)), `ends at 00:00 in ${String(first)}: ${text()}`);
        await until(() => page.querySelectorAll("tbody tr[data-index]").length > 0, "rows");
        const rows = page.querySelectorAll("tbody tr[data-index]").length;
        check(stat(0) === String(rows), `the figure counts the table's rows: ${stat(0)} vs ${rows}`);
        check(page.table.getAttribute("query") === page.querySelector("ui-query")!.id, "the table on the shared query");
        const chart = page.querySelector<HTMLElement>(".ui-report__charts ui-chart-bar")!;
        check(chart.getAttribute("query") === page.table.getAttribute("query") && chart.getAttribute("label") === "By day", "the chart on the query");
        // Another zone: the period's ends are 00:00 there, the chart counts its days there.
        check(!!page.querySelector(".ui-report__filters ui-select"), "a zone choice");
        const other = first === "UTC" ? "Asia/Ho_Chi_Minh" : "UTC";
        const before = text();
        form.set("/zone", other);
        await until(() => text() !== before, "the period moved with the zone");
        check(rangeOf(text())!.from!.endsWith(mid(other)), `00:00 in ${other}: ${text()}`);
        check(chart.getAttribute("tz") === other, `the chart's days: ${chart.getAttribute("tz")}`);
        // Clear filters: the period goes, the figures count every sale.
        store.patch({ filters: {} });
        await until(() => stat(0) === "40", "every sale counted");
        const picker = page.querySelector(".ui-report__filters ui-date-range") as HTMLElement & { value?: unknown };
        const inputs = [...picker.querySelectorAll<HTMLInputElement>("input")].map((i) => i.value).join("");
        check(inputs === "", `the picker emptied: ${inputs}`);
      } finally {
        page.remove();
      }
    },
  ],
];
