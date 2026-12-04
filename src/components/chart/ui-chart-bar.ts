/**
 * <ui-chart-bar query="orders" x="createdAt:month" y="total:sum" series="region" stacked horizontal>:
 * bars (components.md 11.1). Several series stand side by side, or on top of each other with
 * `stacked`; `horizontal` lays the bars down (long category names read better). Negative values go
 * below the zero line. Everything else (data, legend, tooltip, table, downloads): chart-element.ts.
 */
import { stack } from "./chart-model.ts";
import { axes } from "./cartesian.ts";
import { colorOf, svg, UiChartElement, type UiChartFrame } from "./chart-element.ts";

export class UiChartBar extends UiChartElement {
  static override readonly observedAttributes = [...UiChartElement.observedAttributes, "stacked", "horizontal"];
  protected readonly kind = "bar";

  protected draw(frame: UiChartFrame): ReturnType<UiChartElement["draw"]> {
    const stacked = this.hasAttribute("stacked");
    const horizontal = this.hasAttribute("horizontal");
    const a = axes(frame, this.formatter(true), { stacked, horizontal });
    const { data, shown } = frame;
    const levels = stacked ? stack(shown.map((i) => data.series[i]!)) : null;
    const bars: SVGElement[] = [];
    const ends: number[] = data.categories.map(() => Infinity);
    shown.forEach((si, k) => {
      const s = data.series[si]!;
      s.values.forEach((value, i) => {
        if (value === null) return;
        const [from, to] = levels ? levels[k]![i]! : [0, value];
        const slotAt = a.band.at(i);
        const thick = levels ? a.band.width : a.band.width / shown.length;
        const offset = levels ? 0 : thick * k;
        const p0 = a.v(Math.min(from, to));
        const p1 = a.v(Math.max(from, to));
        const rect = horizontal
          ? { x: p0, y: slotAt + offset, width: Math.max(1, p1 - p0), height: Math.max(1, thick - 1) }
          : { x: slotAt + offset, y: p1, width: Math.max(1, thick - 1), height: Math.max(1, p0 - p1) };
        const bar = svg("rect", { class: "ui-chart__bar", ...rect, "data-ui-i": i });
        bar.style.setProperty("--_c", colorOf(si));
        bars.push(bar);
        ends[i] = Math.min(ends[i]!, horizontal ? -(rect.x + rect.width) : rect.y);
      });
    });
    return {
      nodes: [...a.nodes, ...bars],
      hit: (x, y) => a.pick(horizontal ? y : x),
      at: (i) => {
        const end = Number.isFinite(ends[i]) ? ends[i]! : null;
        return horizontal ? [end === null ? a.box[0] : Math.min(frame.width, -end), a.band.at(i)] : [a.band.at(i) + a.band.width / 2, end ?? a.box[3]];
      },
    };
  }
}

if (!customElements.get("ui-chart-bar")) customElements.define("ui-chart-bar", UiChartBar);
