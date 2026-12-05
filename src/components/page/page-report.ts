/**
 * The "report" template of ui-page (components.md 2.12): a period on top, key figures, charts, and
 * the table below, all reading one shared query, from the schema alone:
 *
 *   "x-ui-page": { "template": "report", "create": false },
 *   "x-ui-report": {
 *     "range": { "field": "at", "presets": ["last7", "thisMonth"], "default": "last7",
 *                "timezones": ["UTC", "Asia/Ho_Chi_Minh"] },
 *     "stats": [{ "y": "amount:sum", "label": "app.sales.total", "format": "money", "currency": "EUR" }],
 *     "charts": [{ "type": "bar", "x": "at:day", "y": "amount:sum", "label": "app.sales.byDay" }]
 *   }
 *
 * - The period is a filter of the shared query on `range.field`, half-open ("[from,to)", sent as
 *   gte / lt): dates for a date field; for a date-time field the UTC instants of 00:00 in the chosen
 *   zone. It goes into the address, views and "Clear filters" with the other filters, and the
 *   picker follows them.
 * - `timezones`: a choice of zone beside the period (the browser's when it is in the list, else the
 *   first); it moves the period's ends and the charts' date buckets (`tz`). Without it the browser's.
 * - Each stat is a total over every matching row (`aggregate`, backend-contract.md 2); each chart is
 *   a `ui-chart-<type>` (bar, line, area, pie, combo) on the query, its other keys its attributes.
 */
import { effect, type UiCleanup } from "../../core/signal.ts";
import type { UiDataClient } from "../../data/client.ts";
import { parseMeasure } from "../chart/chart-model.ts";
import { queryFilter, rangeOf, rangeText, type UiQueryStore } from "../../data/query-store.ts";
import type { UiListQuery } from "../../data/types.ts";
import { el, uid } from "../../dom/field-element.ts";
import { localeOf, onLocaleChange, t } from "../../dom/i18n.ts";
import { createForm, type UiForm } from "../../form/form.ts";
import type { UiSchema } from "../../schema/types.ts";
import { localToUtc, utcToLocal } from "../date/date-format.ts";
import { presetRange, toValue, type UiRangePreset } from "../date-range/range-model.ts";
import "../card/ui-card.ts";
import "../context/ui-context.ts";
import "../date-range/ui-date-range.ts";
import "../query/ui-query.ts";
import "../select/ui-select.ts";
import type { UiContext } from "../context/ui-context.ts";
import type { UiQuery } from "../query/ui-query.ts";

export interface UiReportSpec {
  range?: { field: string; label?: string; presets?: string[]; default?: string; timezones?: string[] };
  stats?: { y: string; label?: string; format?: "number" | "money" | "percent"; currency?: string }[];
  charts?: ({ type: "bar" | "line" | "area" | "pie" | "combo"; label?: string } & Record<string, unknown>)[];
}

export interface UiReportHost {
  element: HTMLElement;
  schema: UiSchema;
  resource: string;
  data(): UiDataClient | null;
}

const CHARTS: Record<string, () => Promise<unknown>> = {
  bar: () => import("../chart/ui-chart-bar.ts"),
  line: () => import("../chart/ui-chart-line.ts"),
  area: () => import("../chart/ui-chart-line.ts"),
  pie: () => import("../chart/ui-chart-pie.ts"),
  combo: () => import("../chart/ui-chart-combo.ts"),
};

type Day = { from?: string; to?: string };

export class UiReport {
  /** The period, the figures and the charts, to go above the table. */
  readonly element: HTMLElement;
  /** The shared query's name (the table's `query`). */
  readonly query: string;
  readonly #h: UiReportHost;
  readonly #spec: UiReportSpec;
  readonly #store: UiQueryStore;
  readonly #form: UiForm;
  readonly #stats: { spec: NonNullable<UiReportSpec["stats"]>[number]; el: HTMLElement }[] = [];
  readonly #charts: { label?: string; el: HTMLElement & { data?: UiDataClient | null } }[] = [];
  readonly #cleanups: UiCleanup[] = [];
  /** The filter text the period wrote last (a different one came from elsewhere: a view, Clear). */
  #wrote: string | undefined;
  #request = 0;

  constructor(host: UiReportHost) {
    this.#h = host;
    const spec = (this.#spec = (host.schema["x-ui-report"] ?? {}) as UiReportSpec);
    this.query = uid("ui-report");
    const q = document.createElement("ui-query") as UiQuery;
    q.id = this.query;
    q.setAttribute("resource", host.resource);
    this.#store = q.store;
    const range = spec.range;
    const zones = range?.timezones ?? [];
    const browser = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const zone = zones.includes(browser) ? browser : zones[0];
    this.#form = createForm({
      schema: {
        type: "object",
        properties: {
          range: { type: "object", title: range?.label ?? "ui.report.range", "x-ui-range": { presets: range?.presets ?? [] }, properties: { from: { type: "string", format: "date" }, to: { type: "string", format: "date" } } },
          zone: { type: "string", title: "ui.report.zone", enum: zones },
        },
      } as UiSchema,
      value: zone ? { zone } : {},
    });
    const filters = el("div", { class: "ui-report__filters" });
    if (range) {
      const ctx = document.createElement("ui-context") as UiContext;
      ctx.form = this.#form;
      const picker = document.createElement("ui-date-range");
      picker.setAttribute("path", "/range");
      ctx.append(picker);
      if (zones.length > 1) {
        const select = document.createElement("ui-select");
        select.setAttribute("path", "/zone");
        ctx.append(select);
      }
      filters.append(ctx);
    }
    const stats = el("div", { class: "ui-report__stats" });
    for (const s of spec.stats ?? []) {
      const stat = document.createElement("ui-stat");
      if (s.format) stat.setAttribute("format", s.format);
      if (s.currency) stat.setAttribute("currency", s.currency);
      this.#stats.push({ spec: s, el: stat });
      stats.append(stat);
    }
    stats.hidden = this.#stats.length === 0;
    const charts = el("div", { class: "ui-report__charts" });
    for (const c of spec.charts ?? []) {
      const load = CHARTS[c.type];
      if (!load) continue;
      const real = document.createElement(`ui-chart-${c.type}`) as HTMLElement & { data?: UiDataClient | null };
      for (const [k, v] of Object.entries(c)) if (k !== "type" && k !== "label" && v !== false && v !== undefined) real.setAttribute(k, v === true ? "" : String(v));
      real.setAttribute("query", this.query);
      real.data = host.data();
      void load();
      this.#charts.push({ ...(c.label ? { label: c.label } : {}), el: real });
      charts.append(real);
    }
    charts.hidden = this.#charts.length === 0;
    this.element = el("section", { class: "ui-report" }, q, filters, stats, charts);
    if (range) this.#period(range.field, range.default);
    this.#cleanups.push(
      effect(() => this.#figures(this.#store.state.value)),
      effect(() => {
        const z = this.#zone();
        for (const c of this.#charts) c.el.setAttribute("tz", z);
      }),
      onLocaleChange(() => this.#texts()),
    );
    this.#texts();
  }

  /** The data client changed (the page's). */
  data(c: UiDataClient | null): void {
    for (const ch of this.#charts) ch.el.data = c;
    this.#figures(this.#store.state.peek());
  }

  stop(): void {
    this.#cleanups.splice(0).forEach((c) => c());
  }

  #zone(): string {
    const z = this.#form.field("/zone").value.value;
    return typeof z === "string" && z ? z : Intl.DateTimeFormat().resolvedOptions().timeZone;
  }

  /** Whether the period's field holds instants (date-time) rather than dates. */
  #instants(field: string): boolean {
    const props = (this.#h.schema.properties ?? {}) as Record<string, UiSchema>;
    return props[field]?.format === "date-time";
  }

  /** The period ↔ the query's filter on `field`, both ways; `preset` when the query has none. */
  #period(field: string, preset: string | undefined): void {
    const instants = this.#instants(field);
    const toText = (d: Day | undefined, zone: string): string | undefined => {
      if (!d?.from && !d?.to) return undefined;
      const at = (day?: string): string | undefined => (day && instants ? localToUtc(`${day}T00:00`, zone) : day);
      return rangeText(at(d.from), at(d.to));
    };
    const toDays = (text: string | undefined, zone: string): Day | undefined => {
      const r = rangeOf(text);
      if (!r) return undefined;
      const day = (x?: string): string | undefined => (x ? (instants ? utcToLocal(x, zone) : x).slice(0, 10) : undefined);
      const out: Day = {};
      const from = day(r.from);
      const to = day(r.to);
      if (from) out.from = from;
      if (to) out.to = to;
      return out;
    };
    // A preset to start with, unless the query (its address, a view) already has a period.
    if (preset && this.#store.state.peek().filters[field] === undefined) {
      const days = toValue(presetRange(preset as UiRangePreset, this.#zone()));
      if (days) this.#form.set("/range", days);
    }
    this.#cleanups.push(
      // The person's period (or zone) → the query.
      effect(() => {
        const text = toText(this.#form.field("/range").value.value as Day | undefined, this.#zone());
        const now = this.#store.state.peek().filters;
        if (text === this.#wrote && now[field] === text) return;
        this.#wrote = text;
        const { [field]: _old, ...rest } = now;
        this.#store.patch({ filters: text ? { ...rest, [field]: text } : rest });
      }),
      // The query's period from elsewhere (an address, a view, Clear filters) → the picker.
      effect(() => {
        const text = this.#store.state.value.filters[field];
        if (text === this.#wrote) return;
        this.#wrote = text;
        const days = toDays(text, this.#zone());
        this.#form.set("/range", days);
      }),
    );
  }

  /** Each figure's total over the rows the query matches now. */
  #figures(state: ReturnType<UiQueryStore["state"]["peek"]>): void {
    const client = this.#h.data();
    if (!client || this.#stats.length === 0) return;
    const filter = queryFilter(state);
    const measures = this.#stats.map((s) => parseMeasure(s.spec.y));
    const query: UiListQuery = { limit: 0, aggregate: measures, ...(state.q ? { q: state.q } : {}), ...(Object.keys(filter).length ? { filter } : {}) };
    const request = ++this.#request;
    void client.list(this.#h.resource, query).then(
      (page) => {
        if (request !== this.#request) return;
        this.#stats.forEach((s, i) => {
          const m = measures[i]!;
          const v = page.aggregates?.[m.field]?.[m.op];
          if (typeof v === "number") s.el.setAttribute("value", String(v));
          else s.el.removeAttribute("value");
        });
      },
      () => {},
    );
  }

  /** The figures' and charts' names in the page's language. */
  #texts(): void {
    const locale = localeOf(this.#h.element);
    for (const s of this.#stats) s.el.setAttribute("label", t(locale, s.spec.label ?? s.spec.y));
    for (const c of this.#charts) if (c.label) c.el.setAttribute("label", t(locale, c.label));
  }
}
