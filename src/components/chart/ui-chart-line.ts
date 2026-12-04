/**
 * <ui-chart-line query="orders" x="createdAt:week" y="total:sum,total:avg">: lines (components.md
 * 11.1), a dot on each value while there are few; a missing value breaks the line. <ui-chart-area>:
 * the same with the area under each line filled, or the series piled up with `stacked`.
 */
import { areaPath, linePath, stack } from "./chart-model.ts";
import { axes } from "./cartesian.ts";
import { colorOf, svg, UiChartElement, type UiChartFrame } from "./chart-element.ts";

export class UiChartLine extends UiChartElement {
  static override readonly observedAttributes = [...UiChartElement.observedAttributes, "stacked"];
  protected readonly kind: string = "line";
  protected readonly filled: boolean = false;

  protected draw(frame: UiChartFrame): ReturnType<UiChartElement["draw"]> {
    const stacked = this.filled && this.hasAttribute("stacked");
    const a = axes(frame, this.formatter(true), { stacked, gap: 0 });
    const { data, shown } = frame;
    const cx = (i: number): number => a.band.at(i) + a.band.width / 2;
    const levels = stacked ? stack(shown.map((i) => data.series[i]!)) : null;
    const nodes: SVGElement[] = [];
    const dots: SVGElement[] = [];
    const few = data.categories.length <= 40;
    const tops: number[] = data.categories.map(() => Infinity);
    shown.forEach((si, k) => {
      const s = data.series[si]!;
      const points = s.values.map((v, i): [number, number] | null => (v === null ? null : [cx(i), a.v(levels ? levels[k]![i]![1] : v)]));
      const color = colorOf(si);
      if (this.filled) {
        const top = points.map((p, i): [number, number] => p ?? [cx(i), a.v(levels ? levels[k]![i]![1] : 0)]);
        const bottom = top.map(([x], i): [number, number] => [x, a.v(levels ? levels[k]![i]![0] : 0)]);
        const area = svg("path", { class: "ui-chart__area", d: areaPath(top, bottom) });
        area.style.setProperty("--_c", color);
        nodes.push(area);
      }
      const line = svg("path", { class: "ui-chart__line", d: linePath(points) });
      line.style.setProperty("--_c", color);
      nodes.push(line);
      points.forEach((p, i) => {
        if (!p) return;
        tops[i] = Math.min(tops[i]!, p[1]);
        const dot = svg("circle", { class: few ? "ui-chart__dot" : "ui-chart__dot ui-chart__dot--hidden", cx: p[0], cy: p[1], r: 3.5, "data-ui-i": i });
        dot.style.setProperty("--_c", color);
        dots.push(dot);
      });
    });
    return {
      nodes: [...a.nodes, ...nodes, ...dots],
      hit: (x) => a.pick(x),
      at: (i) => [cx(i), Number.isFinite(tops[i]) ? tops[i]! : a.box[3]],
    };
  }
}

export class UiChartArea extends UiChartLine {
  protected override readonly kind = "area";
  protected override readonly filled = true;
}

if (!customElements.get("ui-chart-line")) customElements.define("ui-chart-line", UiChartLine);
if (!customElements.get("ui-chart-area")) customElements.define("ui-chart-area", UiChartArea);
