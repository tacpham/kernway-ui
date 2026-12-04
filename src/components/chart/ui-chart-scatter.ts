/**
 * <ui-chart-scatter query="products" x="price" y="rating" series="category" point-label="name">: one
 * dot per record (components.md 11.4), at two numbers. It reads records, not totals: at most `limit`
 * of them (1000 by default; a line says when there are more), in the shared query's search and
 * filters. `names` titles the two axes ("Price,Rating"). The keyboard goes from dot to dot, left to
 * right; the pointer finds the nearest dot within a finger's width.
 */
import { linear, niceTicks, pointsFromRows, type UiChartData } from "./chart-model.ts";
import { colorOf, svg, UiChartElement, type UiChartFrame } from "./chart-element.ts";
import type { UiListQuery, UiPage } from "../../data/types.ts";
import { localeOf, t } from "../../dom/i18n.ts";

export class UiChartScatter extends UiChartElement {
  static override readonly observedAttributes = [...UiChartElement.observedAttributes, "point-label", "limit"];
  protected readonly kind = "scatter";
  protected override readonly summaryKey = "ui.chart.summaryScatter";

  protected override ask(x: string, y: string): { query: UiListQuery; read: (page: UiPage) => UiChartData } {
    const limit = Math.max(1, Number(this.getAttribute("limit") ?? 1000) || 1000);
    return {
      query: { limit },
      read: (page) => {
        const data = pointsFromRows(page.items as Record<string, unknown>[], x, y, this.getAttribute("series"), this.getAttribute("point-label"));
        const fmt = new Intl.NumberFormat(localeOf(this));
        if (page.total !== undefined && page.total > page.items.length) this.notice(t(localeOf(this), "ui.chart.some", { n: fmt.format(page.items.length), total: fmt.format(page.total) }));
        return data;
      },
    };
  }

  protected override count(data: UiChartData): number {
    return data.points?.length ?? 0;
  }

  #titles(): [string, string] {
    const [a, b] = (this.getAttribute("names") ?? "").split(",").map((n) => n.trim());
    return [a || (this.getAttribute("x") ?? ""), b || (this.getAttribute("y") ?? "")];
  }

  protected override describe(i: number, data: UiChartData): ReturnType<UiChartElement["describe"]> {
    const p = data.points![i]!;
    const fmt = this.formatter();
    const [tx, ty] = this.#titles();
    const s = data.series[p.series]?.name ?? "";
    return { title: p.label ?? s, rows: [{ name: tx, text: fmt.format(p.x), color: p.series }, { name: ty, text: fmt.format(p.y), color: p.series }] };
  }

  protected override table(data: UiChartData): { head: string[]; rows: string[][] } {
    const fmt = this.formatter();
    const [tx, ty] = this.#titles();
    const many = data.series.length > 1;
    return {
      head: ["", tx, ty, ...(many ? [t(localeOf(this), "ui.chart.legend")] : [])],
      rows: (data.points ?? []).map((p, i) => [p.label ?? String(i + 1), fmt.format(p.x), fmt.format(p.y), ...(many ? [data.series[p.series]?.name ?? ""] : [])]),
    };
  }

  protected draw(frame: UiChartFrame): ReturnType<UiChartElement["draw"]> {
    const { width, height, data, shown } = frame;
    const points = data.points ?? [];
    const visible = points.filter((p) => shown.includes(p.series));
    const compact = this.formatter(true);
    const range = (vs: number[]): [number, number] => (vs.length ? [Math.min(...vs), Math.max(...vs)] : [0, 1]);
    const ty = niceTicks(...range(visible.map((p) => p.y)), Math.max(2, Math.floor(height / 48)));
    const yText = ty.ticks.map((n) => compact.format(n));
    const left = Math.max(...yText.map((s) => s.length)) * 7 + 12;
    const tx = niceTicks(...range(visible.map((p) => p.x)), Math.max(2, Math.floor((width - left) / 80)));
    const [top, right, bottom] = [18, width - 10, height - 36];
    const vx = linear(tx.min, tx.max, left, right);
    const vy = linear(ty.min, ty.max, bottom, top);
    const [titleX, titleY] = this.#titles();
    const nodes: SVGElement[] = [];
    ty.ticks.forEach((v, k) => {
      nodes.push(svg("line", { class: "ui-chart__grid", x1: left, x2: right, y1: vy(v), y2: vy(v) }));
      nodes.push(svg("text", { class: "ui-chart__tick", x: left - 6, y: vy(v), "text-anchor": "end", "dominant-baseline": "middle" }, document.createTextNode(yText[k]!)));
    });
    tx.ticks.forEach((v) => {
      nodes.push(svg("line", { class: "ui-chart__grid", x1: vx(v), x2: vx(v), y1: top, y2: bottom }));
      nodes.push(svg("text", { class: "ui-chart__tick", x: vx(v), y: bottom + 16, "text-anchor": "middle" }, document.createTextNode(compact.format(v))));
    });
    nodes.push(svg("text", { class: "ui-chart__axis-title", x: right, y: height - 2, "text-anchor": "end" }, document.createTextNode(titleX)));
    nodes.push(svg("text", { class: "ui-chart__axis-title", x: left, y: 10 }, document.createTextNode(titleY)));
    const at = points.map((p): [number, number] | null => (shown.includes(p.series) ? [vx(p.x), vy(p.y)] : null));
    points.forEach((p, i) => {
      const xy = at[i];
      if (!xy) return;
      const dot = svg("circle", { class: "ui-chart__point", cx: xy[0], cy: xy[1], r: 4, "data-ui-i": i });
      dot.style.setProperty("--_c", colorOf(p.series));
      nodes.push(dot);
    });
    return {
      nodes,
      at: (i) => at[i] ?? null,
      hit: (x, y) => {
        let best = -1;
        let dist = 24;
        at.forEach((xy, i) => {
          if (!xy) return;
          const d = Math.hypot(xy[0] - x, xy[1] - y);
          if (d < dist) [best, dist] = [i, d];
        });
        return best;
      },
    };
  }
}

if (!customElements.get("ui-chart-scatter")) customElements.define("ui-chart-scatter", UiChartScatter);
