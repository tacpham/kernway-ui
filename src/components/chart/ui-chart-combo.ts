/**
 * <ui-chart-combo query="orders" x="orderedOn:month" y="total:sum,id:count" dual>: bars and lines on
 * one chart (components.md 11.3). The last `lines` measures (1 by default) are lines, the others bars
 * side by side. With `dual` the lines have their own scale, on the right (two kinds of number:
 * money and a count), its axis line in the line's colour when there is one line.
 */
import { extent, linear, linePath, niceTicks } from "./chart-model.ts";
import { axes } from "./cartesian.ts";
import { colorOf, svg, UiChartElement, type UiChartFrame } from "./chart-element.ts";

export class UiChartCombo extends UiChartElement {
  static override readonly observedAttributes = [...UiChartElement.observedAttributes, "lines", "dual"];
  protected readonly kind = "combo";

  protected draw(frame: UiChartFrame): ReturnType<UiChartElement["draw"]> {
    const { data, shown, height } = frame;
    const count = data.series.length;
    const lineCount = Math.min(count - (count > 1 ? 1 : 0), Math.max(0, Number(this.getAttribute("lines") ?? 1) || 0));
    const isLine = (si: number): boolean => si >= count - lineCount;
    const barsShown = shown.filter((i) => !isLine(i));
    const linesShown = shown.filter(isLine);
    const dual = this.hasAttribute("dual") && barsShown.length > 0 && linesShown.length > 0;
    const compact = this.formatter(true);
    // The right axis: its own nice ticks over the lines' values.
    const [lo2, hi2] = extent({ categories: data.categories, series: linesShown.map((i) => data.series[i]!) }, false);
    const ticks2 = niceTicks(lo2, hi2, Math.max(2, Math.floor(height / 48)));
    const text2 = ticks2.ticks.map((n) => compact.format(n));
    const right = dual ? Math.max(...text2.map((s) => s.length)) * 7 + 14 : 10;
    const a = axes({ ...frame, shown: dual ? barsShown : shown }, compact, { right });
    const [left, top, end, bottom] = a.box;
    const v2 = dual ? linear(ticks2.min, ticks2.max, bottom, top) : a.v;
    const nodes: SVGElement[] = [...a.nodes];
    if (dual) {
      // The right axis is drawn in the line's colour (one line), so it is clear which scale is whose.
      const rule = svg("line", { class: "ui-chart__axis2", x1: end, x2: end, y1: top, y2: bottom });
      rule.style.setProperty("--_c", linesShown.length === 1 ? colorOf(linesShown[0]!) : "var(--ui-border)");
      nodes.push(rule);
      ticks2.ticks.forEach((value, k) => nodes.push(svg("text", { class: "ui-chart__tick", x: end + 6, y: v2(value), "dominant-baseline": "middle" }, document.createTextNode(text2[k]!))));
    }
    const slot = (end - left) / Math.max(1, data.categories.length);
    const cx = (i: number): number => left + slot * i + slot / 2;
    const tops: number[] = data.categories.map(() => Infinity);
    barsShown.forEach((si, k) => {
      data.series[si]!.values.forEach((value, i) => {
        if (value === null) return;
        const thick = a.band.width / barsShown.length;
        const p0 = a.v(Math.min(0, value));
        const p1 = a.v(Math.max(0, value));
        const bar = svg("rect", { class: "ui-chart__bar", x: a.band.at(i) + thick * k, y: p1, width: Math.max(1, thick - 1), height: Math.max(1, p0 - p1), "data-ui-i": i });
        bar.style.setProperty("--_c", colorOf(si));
        nodes.push(bar);
        tops[i] = Math.min(tops[i]!, p1);
      });
    });
    const dots: SVGElement[] = [];
    for (const si of linesShown) {
      const points = data.series[si]!.values.map((v, i): [number, number] | null => (v === null ? null : [cx(i), v2(v)]));
      const line = svg("path", { class: "ui-chart__line", d: linePath(points) });
      line.style.setProperty("--_c", colorOf(si));
      nodes.push(line);
      points.forEach((p, i) => {
        if (!p) return;
        tops[i] = Math.min(tops[i]!, p[1]);
        const dot = svg("circle", { class: data.categories.length <= 40 ? "ui-chart__dot" : "ui-chart__dot ui-chart__dot--hidden", cx: p[0], cy: p[1], r: 3.5, "data-ui-i": i });
        dot.style.setProperty("--_c", colorOf(si));
        dots.push(dot);
      });
    }
    return { nodes: [...nodes, ...dots], hit: (x) => a.pick(x), at: (i) => [cx(i), Number.isFinite(tops[i]) ? tops[i]! : bottom] };
  }
}

if (!customElements.get("ui-chart-combo")) customElements.define("ui-chart-combo", UiChartCombo);
