/**
 * What every chart shares (components.md 11): its data, from a shared query (`query="orders"`, the
 * filters of the screen apply: architecture.md 4.4), a resource (`resource="orders"`) or `values`
 * set by hand; `x` the categories ("createdAt:month", "region"), `y` the measures ("total:sum",
 * comma-separated, named by `names`: "Sales,Orders"), `series` a second group field. One grouped request (`limit=0`) per change.
 * Around the drawing: a title (`label`), a legend that hides and shows series, a tooltip that follows
 * the pointer and the arrow keys (also read out), a data table (the same numbers for screen readers
 * and anyone who wants them), and downloads as SVG and PNG. Subclasses draw. `values` sets the
 * numbers by hand; `data` is the data client, as on a form or a table.
 */
import { effect, signal, type UiCleanup } from "../../core/signal.ts";
import type { UiDataClient } from "../../data/client.ts";
import { watchQuery, type UiQueryState } from "../../data/query-store.ts";
import type { UiFilter, UiListQuery, UiPage } from "../../data/types.ts";
import { consume } from "../../dom/context.ts";
import { el } from "../../dom/field-element.ts";
import { localeOf, t } from "../../dom/i18n.ts";
import { bucketLabel, chartFromGroups, parseAxis, parseMeasure, type UiChartData } from "./chart-model.ts";

export type { UiChartData, UiChartSeries } from "./chart-model.ts";

export const SVG = "http://www.w3.org/2000/svg";

/** An SVG element with attributes. */
export function svg<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}, ...kids: Node[]): SVGElementTagNameMap[K] {
  const e = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  e.append(...kids);
  return e;
}

/** A series' colour: the theme's --ui-chart-1…12, then round again. */
export const colorOf = (i: number): string => `var(--ui-chart-${(i % 12) + 1})`;

/** The plot's size and the series shown, handed to `draw`. */
export interface UiChartFrame {
  width: number;
  height: number;
  data: UiChartData;
  /** Indexes (into data.series) of the series shown. */
  shown: number[];
  /** Category labels as people read them. */
  labels: string[];
  value: (v: number | null) => string;
}

export abstract class UiChartElement extends HTMLElement {
  static readonly observedAttributes = ["query", "resource", "x", "y", "series", "names", "label", "format", "lang", "tz"];
  protected abstract readonly kind: string;
  /** How the plot names itself to assistive tech (a pie counts slices, not series). */
  protected readonly summaryKey: string = "ui.chart.summary";
  #data = signal<UiChartData | null>(null);
  #own: UiChartData | null = null;
  #hidden = new Set<number>();
  #client = signal<UiDataClient | null>(null);
  #given: UiDataClient | null = null;
  #cleanups: UiCleanup[] = [];
  #built = false;
  #status!: HTMLElement;
  #title!: HTMLElement;
  #plot!: HTMLElement;
  #legend!: HTMLElement;
  #table!: HTMLTableElement;
  #tip!: HTMLElement;
  #live!: HTMLElement;
  #size = { width: 0, height: 0 };
  #active = -1;
  #request = 0;
  protected svgEl: SVGSVGElement | null = null;

  /** The numbers drawn; set them to draw your own (the attributes that load data are then ignored). */
  get values(): UiChartData | null {
    return this.#data.peek();
  }
  set values(d: UiChartData | null) {
    this.#own = d;
    this.#data.value = d;
  }

  /** The data client to read through (else the one an ancestor provides as context). */
  get data(): UiDataClient | null {
    return this.#client.peek();
  }
  set data(c: UiDataClient | null) {
    this.#given = c;
    this.#client.value = c;
  }

  /** Where category `i` is, for the tooltip: [x, y] in plot pixels. */
  protected abstract draw(frame: UiChartFrame): { nodes: SVGElement[]; at: (i: number) => [number, number] | null; hit: (x: number, y: number) => number };

  connectedCallback(): void {
    if (!this.#built) this.#build();
    if (!this.#given) this.#cleanups.push(consume<UiDataClient>(this, "data", (d) => (this.#client.value = d.peek())));
    const resize = new ResizeObserver(() => {
      const w = this.#plot.clientWidth;
      const h = this.#plot.clientHeight;
      if (w === this.#size.width && h === this.#size.height) return;
      this.#size = { width: w, height: h };
      this.#render();
    });
    resize.observe(this.#plot);
    this.#cleanups.push(() => resize.disconnect());
    this.#cleanups.push(effect(() => (this.#data.value, this.#render())));
    this.#follow();
  }

  disconnectedCallback(): void {
    this.#cleanups.splice(0).forEach((c) => c());
  }

  attributeChangedCallback(name: string): void {
    if (!this.#built) return;
    if (name === "label") this.#render();
    else if (this.isConnected) {
      this.#cleanups.splice(0).forEach((c) => c());
      this.connectedCallback();
    }
  }

  #build(): void {
    this.#built = true;
    const locale = localeOf(this);
    this.classList.add("ui-chart", `ui-chart--${this.kind}`);
    this.#title = el("p", { class: "ui-chart__title" });
    this.#status = el("p", { class: "ui-chart__status" });
    this.#status.setAttribute("role", "status");
    this.#plot = el("div", { class: "ui-chart__plot", tabIndex: 0 });
    this.#plot.setAttribute("role", "group");
    this.#plot.setAttribute("aria-roledescription", t(locale, "ui.chart.chart"));
    this.#tip = el("div", { class: "ui-chart__tip", hidden: true });
    this.#live = el("p", { class: "ui-visually-hidden" });
    this.#live.setAttribute("aria-live", "polite");
    this.#legend = el("div", { class: "ui-chart__legend" });
    this.#legend.setAttribute("role", "group");
    this.#legend.setAttribute("aria-label", t(locale, "ui.chart.legend"));
    this.#table = el("table", { class: "ui-chart__table" });
    const details = el("details", { class: "ui-chart__data" }, el("summary", {}, t(locale, "ui.chart.table")), el("div", { class: "ui-chart__table-wrap" }, this.#table));
    const download = (kind: "svg" | "png"): HTMLButtonElement => {
      const b = el("button", { class: "ui-button", type: "button", "data-ui-size": "small", "data-ui-quiet": "" }, kind.toUpperCase());
      b.setAttribute("aria-label", t(locale, `ui.chart.${kind}`));
      b.title = b.getAttribute("aria-label")!;
      b.addEventListener("click", () => void this.download(kind));
      return b;
    };
    const tools = el("div", { class: "ui-chart__tools" }, download("svg"), download("png"));
    this.replaceChildren(el("div", { class: "ui-chart__head" }, this.#title, tools), this.#status, el("div", { class: "ui-chart__stage" }, this.#plot, this.#tip), this.#legend, details, this.#live);
    this.#plot.addEventListener("pointermove", (e) => {
      const r = this.#plot.getBoundingClientRect();
      this.#point(this.#hit(e.clientX - r.left, e.clientY - r.top), false);
    });
    this.#plot.addEventListener("pointerleave", () => this.#point(-1, false));
    this.#plot.addEventListener("blur", () => this.#point(-1, false));
    this.#plot.addEventListener("keydown", (e) => {
      const d = this.#data.peek();
      const n = d ? this.count(d) : 0;
      if (!n) return;
      const rtl = getComputedStyle(this).direction === "rtl";
      const step = { ArrowRight: rtl ? -1 : 1, ArrowDown: 1, ArrowLeft: rtl ? 1 : -1, ArrowUp: -1 }[e.key];
      // Positions in the order shown (a funnel's steps), each naming an item.
      const seq = this.sequence(d!);
      const now = this.#active < 0 ? -1 : seq.indexOf(this.#active);
      const to = e.key === "Home" ? 0 : e.key === "End" ? n - 1 : step === undefined ? null : Math.min(n - 1, Math.max(0, (now < 0 ? (step > 0 ? -1 : n) : now) + step));
      if (e.key === "Escape") this.#point(-1, true);
      if (to === null) return;
      e.preventDefault();
      this.#point(seq[to] ?? to, true);
    });
  }

  /** The data: a shared query or a resource, read again whenever either changes. */
  #follow(): void {
    if (this.#own) return;
    const x = this.getAttribute("x");
    const y = this.getAttribute("y");
    const name = this.getAttribute("query");
    if (!x || !y) return;
    const read = (resource: string, state: UiQueryState | null): void => {
      const client = this.#client.peek();
      if (!client) return;
      const filter: UiFilter = {};
      for (const [f, text] of Object.entries(state?.filters ?? {})) if (text.trim()) filter[f] = { contains: text.trim() };
      const { query: asked, read: toData } = this.ask(x, y);
      const query: UiListQuery = {
        ...asked,
        ...(state?.q ? { q: state.q } : {}),
        ...(Object.keys(filter).length ? { filter } : {}),
        ...(this.getAttribute("tz") ? { tz: this.getAttribute("tz")! } : {}),
      };
      const request = ++this.#request;
      this.#say(t(localeOf(this), "ui.chart.loading"));
      client.list(resource, query).then(
        (page) => {
          if (request !== this.#request) return;
          this.#say("");
          this.#data.value = toData(page);
        },
        (err: unknown) => {
          if (request !== this.#request || (err as Error)?.name === "AbortError") return;
          this.#say(t(localeOf(this), "ui.chart.failed"));
        },
      );
    };
    if (name) {
      this.#cleanups.push(
        watchQuery(name, (store) => {
          if (!store) return;
          this.#cleanups.push(effect(() => (this.#client.value, read(store.resource, store.state.value))));
        }),
      );
    } else {
      const resource = this.getAttribute("resource");
      if (resource) this.#cleanups.push(effect(() => (this.#client.value, read(resource, null))));
    }
  }

  /** The request for `x` and `y`, and how its answer becomes chart data (default: grouped totals). */
  protected ask(x: string, y: string): { query: UiListQuery; read: (page: UiPage) => UiChartData } {
    const axis = parseAxis(x);
    const measures = y.split(",").map(parseMeasure);
    const seriesField = this.getAttribute("series");
    const names = (this.getAttribute("names") ?? "").split(",").map((n) => n.trim()).filter(Boolean);
    return {
      query: { limit: 0, group: seriesField ? [axis, parseAxis(seriesField)] : [axis], aggregate: measures },
      read: (page) => chartFromGroups(page.groups ?? [], measures, axis.bucket, names),
    };
  }

  /** How many items the keyboard and the tooltip go through (categories; a scatter: points). */
  protected count(data: UiChartData): number {
    return data.categories.length;
  }

  /** A line above the plot (empty: none), e.g. "Showing 1,000 of 4,210 points". */
  protected notice(text: string): void {
    this.#say(text);
  }

  /** The items in the order the keyboard goes through them (default: as they are). */
  protected sequence(data: UiChartData): number[] {
    return Array.from({ length: this.count(data) }, (_, i) => i);
  }

  #say(text: string): void {
    this.#status.textContent = text;
    this.#status.hidden = !text;
  }

  /** Values formatted with `format` (Intl.NumberFormat options as JSON). */
  protected formatter(compact = false): Intl.NumberFormat {
    let opts: Intl.NumberFormatOptions = {};
    try {
      opts = JSON.parse(this.getAttribute("format") ?? "{}") as Intl.NumberFormatOptions;
    } catch {
      // A broken format: plain numbers.
    }
    return new Intl.NumberFormat(localeOf(this), compact ? { ...opts, notation: "compact", maximumFractionDigits: 1 } : opts);
  }

  #hit: (x: number, y: number) => number = () => -1;
  #at: (i: number) => [number, number] | null = () => null;

  #render(): void {
    if (!this.#built) return;
    const locale = localeOf(this);
    const data = this.#data.peek();
    const label = this.getAttribute("label") ?? "";
    this.#title.textContent = label;
    this.#title.hidden = !label;
    const empty = !data || this.count(data) === 0 || data.series.length === 0;
    if (data && empty) this.#say(t(locale, "ui.chart.empty"));
    const bucket = parseAxis(this.getAttribute("x") ?? "").bucket;
    const labels = (data?.categories ?? []).map((c) => (c === "" ? t(locale, "ui.chart.none") : bucketLabel(c, bucket, locale)));
    const fmt = this.formatter();
    const value = (v: number | null): string => (v === null ? "–" : fmt.format(v));
    const shown = (data ? this.keys(data) : []).map((_, i) => i).filter((i) => !this.#hidden.has(i));
    const { width, height } = this.#size;
    this.#plot.setAttribute("aria-label", t(locale, this.summaryKey, { label: label || t(locale, `ui.chart.${this.kind}`), n: data ? this.count(data) : 0, series: shown.length }));
    if (!data || empty || width < 10 || height < 10) {
      this.svgEl?.remove();
      this.svgEl = null;
      this.#legend.replaceChildren();
      this.#table.replaceChildren();
      return;
    }
    const drawn = this.draw({ width, height, data, shown, labels, value });
    this.#hit = drawn.hit;
    this.#at = drawn.at;
    const root = svg("svg", { class: "ui-chart__svg", viewBox: `0 0 ${width} ${height}`, width, height, "aria-hidden": "true", focusable: "false" }, ...drawn.nodes);
    if (this.svgEl) this.svgEl.replaceWith(root);
    else this.#plot.append(root);
    this.svgEl = root;
    this.#legendFor(data);
    const table = this.table(data, labels, value);
    const caption = this.getAttribute("label");
    this.#table.replaceChildren(...(caption ? [el("caption", {}, caption)] : []), el("thead", {}, el("tr", {}, ...table.head.map((h) => el("th", { scope: "col" }, h)))), el("tbody", {}, ...table.rows.map(([h, ...cells]) => el("tr", {}, el("th", { scope: "row" }, h ?? ""), ...cells.map((c) => el("td", {}, c))))));
    if (this.#active >= this.count(data)) this.#active = -1;
    if (this.#active >= 0) this.#point(this.#active, false);
  }

  /** What the legend lists, and what it hides and shows: the series (a pie: its slices). */
  protected keys(data: UiChartData): string[] {
    return data.series.map((s) => s.name);
  }

  #legendFor(data: UiChartData): void {
    const keys = this.keys(data);
    this.#legend.hidden = keys.length < 2;
    this.#legend.replaceChildren(
      ...keys.map((name, i) => {
        const b = el("button", { class: "ui-chart__key", type: "button" }, el("span", { class: "ui-chart__swatch" }), name || t(localeOf(this), "ui.chart.none"));
        (b.firstChild as HTMLElement).style.setProperty("--_c", colorOf(i));
        b.setAttribute("aria-pressed", String(!this.#hidden.has(i)));
        b.addEventListener("click", () => {
          // At least one series stays.
          if (!this.#hidden.has(i) && this.#hidden.size === keys.length - 1) return;
          if (this.#hidden.has(i)) this.#hidden.delete(i);
          else this.#hidden.add(i);
          this.#render();
          (this.#legend.children[i] as HTMLElement | undefined)?.focus();
        });
        return b;
      }),
    );
  }

  /** The data table: column heads, then rows (the first cell heads its row). */
  protected table(data: UiChartData, labels: string[], value: (v: number | null) => string): { head: string[]; rows: string[][] } {
    return {
      head: [this.getAttribute("x")?.split(":")[0] ?? "", ...data.series.map((s) => s.name)],
      rows: labels.map((l, i) => [l, ...data.series.map((s) => value(s.values[i] ?? null))]),
    };
  }

  /** The category's name as people read it. */
  protected categoryLabel(data: UiChartData, i: number): string {
    const locale = localeOf(this);
    return data.categories[i] === "" ? t(locale, "ui.chart.none") : bucketLabel(data.categories[i]!, parseAxis(this.getAttribute("x") ?? "").bucket, locale);
  }

  /** What the tooltip says about item `i` (a category; a pie: a slice): a title and a row per value. */
  protected describe(i: number, data: UiChartData, shown: (key: number) => boolean): { title: string; rows: { name: string; text: string; color: number }[] } {
    const fmt = this.formatter();
    return {
      title: this.categoryLabel(data, i),
      rows: data.series.flatMap((s, n) => (shown(n) ? [{ name: s.name, text: s.values[i] == null ? "–" : fmt.format(s.values[i]!), color: n }] : [])),
    };
  }

  /** Points at category `i` (-1: none): the tooltip shows its values; from the keyboard they are read out. */
  #point(i: number, announce: boolean): void {
    const data = this.#data.peek();
    this.#active = i;
    this.svgEl?.querySelectorAll("[data-ui-i]").forEach((n) => n.toggleAttribute("data-ui-active", Number(n.getAttribute("data-ui-i")) === i));
    const at = i >= 0 ? this.#at(i) : null;
    if (!data || !at) {
      this.#tip.hidden = true;
      return;
    }
    const { title: label, rows: parts } = this.describe(i, data, (n) => !this.#hidden.has(n));
    const rows = parts.map(({ name, text, color }) => {
      const sw = el("span", { class: "ui-chart__swatch" });
      sw.style.setProperty("--_c", colorOf(color));
      return { node: el("p", { class: "ui-chart__tip-row" }, sw, `${name}: `, el("strong", {}, text)), text: `${name} ${text}` };
    });
    this.#tip.replaceChildren(el("p", { class: "ui-chart__tip-title" }, label), ...rows.map((r) => r.node));
    this.#tip.hidden = false;
    const w = this.#plot.clientWidth;
    const left = Math.min(Math.max(0, at[0] + 12), Math.max(0, w - this.#tip.offsetWidth));
    this.#tip.style.insetInlineStart = `${getComputedStyle(this).direction === "rtl" ? w - left - this.#tip.offsetWidth : left}px`;
    this.#tip.style.insetBlockStart = `${Math.max(0, at[1] - this.#tip.offsetHeight - 8)}px`;
    if (announce) this.#live.textContent = `${label}: ${rows.map((r) => r.text).join(", ")}`;
  }

  /** Downloads the chart as SVG or PNG, with its colours written in (so it looks the same anywhere). */
  async download(kind: "svg" | "png"): Promise<void> {
    if (!this.svgEl) return;
    const { width, height } = this.#size;
    const copy = this.svgEl.cloneNode(true) as SVGSVGElement;
    copy.setAttribute("xmlns", SVG);
    const from = [this.svgEl, ...this.svgEl.querySelectorAll("*")];
    const to = [copy, ...copy.querySelectorAll("*")];
    from.forEach((node, i) => {
      const s = getComputedStyle(node);
      const target = to[i] as SVGElement;
      target.style.removeProperty("--_c");
      target.removeAttribute("data-ui-i");
      target.removeAttribute("data-ui-active");
      for (const p of ["fill", "stroke", "stroke-width", "stroke-dasharray", "opacity", "fill-opacity", "font-size", "font-family", "font-weight", "text-anchor", "dominant-baseline"]) target.style.setProperty(p, s.getPropertyValue(p));
    });
    copy.prepend(svg("rect", { width, height, fill: getComputedStyle(this).getPropertyValue("background-color") === "rgba(0, 0, 0, 0)" ? getComputedStyle(document.body).backgroundColor : getComputedStyle(this).backgroundColor }));
    const text = new XMLSerializer().serializeToString(copy);
    const name = (this.getAttribute("label") || this.kind).replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || "chart";
    let blob = new Blob([text], { type: "image/svg+xml" });
    if (kind === "png") {
      const img = new Image();
      const url = URL.createObjectURL(blob);
      img.src = url;
      await img.decode();
      const canvas = document.createElement("canvas");
      canvas.width = width * 2;
      canvas.height = height * 2;
      canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      blob = await new Promise<Blob>((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error("no PNG"))), "image/png"));
    }
    const a = el("a", { href: URL.createObjectURL(blob), download: `${name}.${kind}` });
    this.dispatchEvent(new CustomEvent("ui-download", { detail: { kind, blob, name: a.download }, bubbles: true, cancelable: true })) && a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
}
