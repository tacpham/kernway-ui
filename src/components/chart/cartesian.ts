/**
 * Axes for charts with categories and values (bar, line, area, combo): the value ticks (fewer on a
 * small chart), a grid, a zero line, and category labels thinned out so they never overlap. With
 * `horizontal` the categories run down the side.
 */
import { bands, extent, labelStep, linear, niceTicks, type UiChartData } from "./chart-model.ts";
import { svg, type UiChartFrame } from "./chart-element.ts";

const CHAR = 7;

export interface UiAxes {
  nodes: SVGElement[];
  /** Value → pixel along the value axis. */
  v: (n: number) => number;
  /** Category i: where its band starts and how wide it is, along the category axis. */
  band: { at: (i: number) => number; width: number };
  /** Pixel along the category axis → category index (-1 outside). */
  pick: (px: number) => number;
  horizontal: boolean;
  /** The plot's box: [left, top, right, bottom]. */
  box: [number, number, number, number];
}

const fit = (text: string, px: number): string => (text.length * CHAR <= px ? text : `${text.slice(0, Math.max(1, Math.floor(px / CHAR) - 1))}…`);

export function axes(frame: UiChartFrame, compact: Intl.NumberFormat, opts: { horizontal?: boolean; stacked?: boolean; gap?: number; data?: UiChartData; right?: number }): UiAxes {
  const { width, height, labels, shown } = frame;
  const data = opts.data ?? frame.data;
  const horizontal = opts.horizontal === true;
  const visible = { categories: data.categories, series: shown.map((i) => data.series[i]!).filter(Boolean) };
  const [lo, hi] = extent(visible, opts.stacked === true);
  const valueLength = horizontal ? width : height;
  const ticks = niceTicks(lo, hi, Math.max(2, Math.floor(valueLength / (horizontal ? 90 : 48))));
  const tickText = ticks.ticks.map((n) => compact.format(n));
  const longestLabel = Math.max(0, ...labels.map((l) => l.length)) * CHAR;
  const left = horizontal ? Math.min(width * 0.35, longestLabel + 12) : Math.max(...tickText.map((s) => s.length)) * CHAR + 12;
  const top = 10;
  const right = opts.right ?? (horizontal ? 16 : 10);
  const bottom = height - 24;
  const nodes: SVGElement[] = [];
  const n = data.categories.length;
  if (horizontal) {
    const v = linear(ticks.min, ticks.max, left, width - right);
    const band = bands(n, top, bottom, opts.gap ?? 0.2);
    for (const [k, value] of ticks.ticks.entries()) {
      const x = v(value);
      nodes.push(svg("line", { class: value === 0 ? "ui-chart__zero" : "ui-chart__grid", x1: x, x2: x, y1: top, y2: bottom }));
      nodes.push(svg("text", { class: "ui-chart__tick", x, y: bottom + 16, "text-anchor": "middle" }, document.createTextNode(tickText[k]!)));
    }
    const step = labelStep(n, bottom - top, 10);
    labels.forEach((l, i) => {
      if (i % step) return;
      nodes.push(svg("text", { class: "ui-chart__tick", x: left - 6, y: band.at(i) + band.width / 2, "text-anchor": "end", "dominant-baseline": "middle" }, document.createTextNode(fit(l, left - 10))));
    });
    const slot = (bottom - top) / Math.max(1, n);
    return { nodes, v, band, horizontal, box: [left, top, width - right, bottom], pick: (px) => (px < top || px > bottom ? -1 : Math.min(n - 1, Math.floor((px - top) / slot))) };
  }
  const v = linear(ticks.min, ticks.max, bottom, top);
  const band = bands(n, left, width - right, opts.gap ?? 0.2);
  for (const [k, value] of ticks.ticks.entries()) {
    const y = v(value);
    nodes.push(svg("line", { class: value === 0 ? "ui-chart__zero" : "ui-chart__grid", x1: left, x2: width - right, y1: y, y2: y }));
    nodes.push(svg("text", { class: "ui-chart__tick", x: left - 6, y, "text-anchor": "end", "dominant-baseline": "middle" }, document.createTextNode(tickText[k]!)));
  }
  const slot = (width - right - left) / Math.max(1, n);
  const longest = Math.min(longestLabel, 120);
  const step = labelStep(n, width - right - left, longest);
  labels.forEach((l, i) => {
    if (i % step) return;
    nodes.push(svg("text", { class: "ui-chart__tick", x: left + slot * i + slot / 2, y: bottom + 16, "text-anchor": "middle" }, document.createTextNode(fit(l, slot * step - 6))));
  });
  return { nodes, v, band, horizontal, box: [left, top, width - right, bottom], pick: (px) => (px < left || px > width - right ? -1 : Math.min(n - 1, Math.floor((px - left) / slot))) };
}
