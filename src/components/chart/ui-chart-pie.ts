/**
 * <ui-chart-pie query="orders" x="status" y="id:count" donut>: shares of a whole (components.md
 * 11.2), one slice per category of the first measure; `donut` leaves a hole with the total in it.
 * The legend lists the slices and hides or shows them (the rest share the whole again); the tooltip
 * and the arrow keys go slice by slice, with its value and percentage. A slice too thin for its label
 * shows it in the tooltip only.
 */
import { arcPath, slices, type UiChartData } from "./chart-model.ts";
import { colorOf, svg, UiChartElement, type UiChartFrame } from "./chart-element.ts";
import { localeOf } from "../../dom/i18n.ts";

export class UiChartPie extends UiChartElement {
  static override readonly observedAttributes = [...UiChartElement.observedAttributes, "donut"];
  protected readonly kind = "pie";
  protected override readonly summaryKey = "ui.chart.summaryPie";

  protected override keys(data: UiChartData): string[] {
    return data.categories.map((_, i) => this.categoryLabel(data, i));
  }

  protected override describe(i: number, data: UiChartData, shown: (key: number) => boolean): ReturnType<UiChartElement["describe"]> {
    const values = data.series[0]?.values ?? [];
    const total = values.reduce<number>((s, v, n) => s + (shown(n) ? Math.max(0, v ?? 0) : 0), 0);
    const v = values[i] ?? null;
    const pct = new Intl.NumberFormat(localeOf(this), { style: "percent", maximumFractionDigits: 1 }).format(total > 0 ? Math.max(0, v ?? 0) / total : 0);
    return { title: this.categoryLabel(data, i), rows: [{ name: data.series[0]?.name ?? "", text: `${v === null ? "–" : this.formatter().format(v)} (${pct})`, color: i }] };
  }

  protected draw(frame: UiChartFrame): ReturnType<UiChartElement["draw"]> {
    const { width, height, data, shown, labels } = frame;
    const values = (data.series[0]?.values ?? []).map((v, i) => (shown.includes(i) ? v : 0));
    const outer = Math.max(10, Math.min(width, height) / 2 - 8);
    const inner = this.hasAttribute("donut") ? outer * 0.6 : 0;
    const cx = width / 2;
    const cy = height / 2;
    const parts = slices(values);
    const nodes: SVGElement[] = [];
    parts.forEach((p, i) => {
      if (p.share <= 0) return;
      const path = svg("path", { class: "ui-chart__slice", d: arcPath(cx, cy, outer, inner, p.a0, p.a1), "data-ui-i": i });
      path.style.setProperty("--_c", colorOf(i));
      nodes.push(path);
      // A label on the slice when there is room for it.
      const mid = (p.a0 + p.a1) / 2;
      const r = inner ? (outer + inner) / 2 : outer * 0.62;
      const room = (p.a1 - p.a0) * r;
      const text = `${Math.round(p.share * 100)}%`;
      if (room > text.length * 8 + 6 && outer > 50) nodes.push(svg("text", { class: "ui-chart__slice-label", x: cx + r * Math.sin(mid), y: cy - r * Math.cos(mid), "text-anchor": "middle", "dominant-baseline": "middle" }, document.createTextNode(text)));
    });
    if (inner) {
      const total = values.reduce<number>((s, v) => s + Math.max(0, v ?? 0), 0);
      nodes.push(svg("text", { class: "ui-chart__total", x: cx, y: cy, "text-anchor": "middle", "dominant-baseline": "middle" }, document.createTextNode(this.formatter(true).format(total))));
    }
    return {
      nodes,
      hit: (x, y) => {
        const dx = x - cx;
        const dy = y - cy;
        const d = Math.hypot(dx, dy);
        if (d > outer || d < inner) return -1;
        let a = Math.atan2(dx, -dy);
        if (a < 0) a += Math.PI * 2;
        return parts.findIndex((p) => p.share > 0 && a >= p.a0 && a < p.a1);
      },
      at: (i) => {
        const p = parts[i];
        if (!p || p.share <= 0 || i >= labels.length) return null;
        const mid = (p.a0 + p.a1) / 2;
        return [cx + outer * 0.8 * Math.sin(mid), cy - outer * 0.8 * Math.cos(mid)];
      },
    };
  }
}

if (!customElements.get("ui-chart-pie")) customElements.define("ui-chart-pie", UiChartPie);
