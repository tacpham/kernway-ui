/**
 * <ui-heatmap query="orders" x="orderedOn:month" y="id:count" series="status">: a grid of cells
 * (components.md 11.6), the categories across, the `series` field's values down, each cell's shade
 * its value (one hue, lighter is less; a scale below says how much). The number is written in a cell
 * when it fits. The keyboard and the tooltip go column by column with every row's value; the data
 * table has them all.
 */
import { labelStep } from "./chart-model.ts";
import { svg, UiChartElement, type UiChartFrame } from "./chart-element.ts";

export class UiHeatmap extends UiChartElement {
  protected readonly kind = "heatmap";

  protected draw(frame: UiChartFrame): ReturnType<UiChartElement["draw"]> {
    const { width, height, data, shown, labels, value } = frame;
    const rows = shown.map((i) => data.series[i]!);
    const all = rows.flatMap((s) => s.values.filter((v): v is number => v !== null));
    // The shades span the values there are (not from 0), so close values still differ.
    const lo = all.length ? Math.min(...all) : 0;
    const hi = Math.max(lo + 1e-9, ...all);
    const left = Math.min(width * 0.35, Math.max(...rows.map((s) => s.name.length)) * 7 + 12);
    const [top, bottom] = [4, height - 44];
    const n = data.categories.length;
    const cw = (width - left - 4) / Math.max(1, n);
    const ch = (bottom - top) / Math.max(1, rows.length);
    const nodes: SVGElement[] = [];
    const compact = this.formatter(true);
    rows.forEach((s, r) => {
      nodes.push(svg("text", { class: "ui-chart__tick", x: left - 6, y: top + ch * r + ch / 2, "text-anchor": "end", "dominant-baseline": "middle" }, document.createTextNode(s.name)));
      s.values.forEach((v, i) => {
        const x = left + cw * i;
        const y = top + ch * r;
        const cell = svg("rect", { class: v === null ? "ui-heatmap__cell ui-heatmap__cell--none" : "ui-heatmap__cell", x: x + 1, y: y + 1, width: Math.max(1, cw - 2), height: Math.max(1, ch - 2), "data-ui-i": i });
        if (v !== null) cell.style.setProperty("--_a", (0.08 + (0.92 * (v - lo)) / (hi - lo)).toFixed(2).replace(/\.?0+$/, ""));
        nodes.push(cell);
        const text = v === null ? "" : compact.format(v);
        if (text && cw >= text.length * 7 + 8 && ch >= 18) nodes.push(svg("text", { class: "ui-heatmap__value", x: x + cw / 2, y: y + ch / 2, "text-anchor": "middle", "dominant-baseline": "middle" }, document.createTextNode(text)));
      });
    });
    const step = labelStep(n, width - left, Math.min(120, Math.max(...labels.map((l) => l.length)) * 7));
    labels.forEach((l, i) => {
      if (i % step === 0) nodes.push(svg("text", { class: "ui-chart__tick", x: left + cw * i + cw / 2, y: bottom + 14, "text-anchor": "middle" }, document.createTextNode(l)));
    });
    // The scale: light (least) to full (most).
    const sw = Math.min(160, width - left - 4);
    const stops = 5;
    for (let k = 0; k < stops; k++) {
      const cell = svg("rect", { class: "ui-heatmap__cell", x: left + (sw / stops) * k, y: height - 18, width: sw / stops, height: 10 });
      cell.style.setProperty("--_a", String(0.08 + (0.92 * k) / (stops - 1)));
      nodes.push(cell);
    }
    nodes.push(svg("text", { class: "ui-chart__tick", x: left - 6, y: height - 13, "text-anchor": "end", "dominant-baseline": "middle" }, document.createTextNode(value(lo))));
    nodes.push(svg("text", { class: "ui-chart__tick", x: left + sw + 6, y: height - 13, "dominant-baseline": "middle" }, document.createTextNode(value(hi))));
    return {
      nodes,
      hit: (x) => (x < left || x > width - 4 ? -1 : Math.min(n - 1, Math.floor((x - left) / cw))),
      at: (i) => [left + cw * i + cw / 2, top],
    };
  }
}

if (!customElements.get("ui-heatmap")) customElements.define("ui-heatmap", UiHeatmap);
