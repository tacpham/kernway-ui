/**
 * <ui-sparkline values="3,5,2,8" label="Sales, last 4 weeks">: a word-sized trend for table cells
 * and key figures (components.md 11.5): a line (or `kind="bar"`, `kind="area"`), the last value
 * marked. It is one image to assistive tech, named with what it shows ("Sales, last 4 weeks: 4
 * values, from 3 to 8, lowest 2, highest 8"). Sized by CSS (6rem × 1.5rem by default); the line keeps
 * its width at any size. `values` takes numbers from code too; empty values are gaps.
 */
import { localeOf, t } from "../../dom/i18n.ts";
import { linePath, areaPath } from "./chart-model.ts";
import { svg } from "./chart-element.ts";

const W = 100;
const H = 30;

export class UiSparkline extends HTMLElement {
  static readonly observedAttributes = ["values", "kind", "label", "lang", "format"];
  #values: (number | null)[] | null = null;

  get values(): (number | null)[] {
    return this.#values ?? (this.getAttribute("values") ?? "").split(",").map((v) => (v.trim() === "" || !Number.isFinite(Number(v)) ? null : Number(v)));
  }
  set values(v: (number | null)[]) {
    this.#values = [...v];
    this.#draw();
  }

  connectedCallback(): void {
    this.classList.add("ui-sparkline");
    this.setAttribute("role", "img");
    this.#draw();
  }

  attributeChangedCallback(): void {
    if (this.isConnected) this.#draw();
  }

  #draw(): void {
    const values = this.values;
    const nums = values.filter((v): v is number => v !== null);
    const locale = localeOf(this);
    let fmt: Intl.NumberFormat;
    try {
      fmt = new Intl.NumberFormat(locale, JSON.parse(this.getAttribute("format") ?? "{}") as Intl.NumberFormatOptions);
    } catch {
      fmt = new Intl.NumberFormat(locale);
    }
    const label = this.getAttribute("label") ?? "";
    if (!nums.length) {
      this.setAttribute("aria-label", t(locale, "ui.chart.empty"));
      this.replaceChildren();
      return;
    }
    const first = nums[0]!;
    const last = nums.at(-1)!;
    const lo = Math.min(...nums);
    const hi = Math.max(...nums);
    const said = t(locale, "ui.sparkline.summary", { n: values.length, first: fmt.format(first), last: fmt.format(last), low: fmt.format(lo), high: fmt.format(hi) });
    this.setAttribute("aria-label", label ? `${label}: ${said}` : said);
    const kind = this.getAttribute("kind") ?? "line";
    const bottom = Math.min(0, lo);
    const top = hi === bottom ? bottom + 1 : hi;
    const pad = 3;
    const y = (v: number): number => H - pad - ((v - bottom) / (top - bottom)) * (H - pad * 2);
    const n = values.length;
    const nodes: SVGElement[] = [];
    if (kind === "bar") {
      const slot = W / n;
      values.forEach((v, i) => {
        if (v === null) return;
        const [a, b] = [y(Math.max(0, v)), y(Math.min(0, v))];
        nodes.push(svg("rect", { class: i === n - 1 ? "ui-sparkline__bar ui-sparkline__bar--last" : "ui-sparkline__bar", x: i * slot + slot * 0.1, width: slot * 0.8, y: a, height: Math.max(0.5, b - a) }));
      });
    } else {
      const x = (i: number): number => (n === 1 ? W / 2 : (i / (n - 1)) * W);
      const points = values.map((v, i): [number, number] | null => (v === null ? null : [x(i), y(v)]));
      if (kind === "area") {
        const run = points.filter((p): p is [number, number] => p !== null);
        nodes.push(svg("path", { class: "ui-sparkline__area", d: areaPath(run, run.map(([px]) => [px, y(Math.max(bottom, 0))])) }));
      }
      nodes.push(svg("path", { class: "ui-sparkline__line", d: linePath(points), "vector-effect": "non-scaling-stroke" }));
      const end = points.findLast((p) => p !== null);
      if (end) nodes.push(svg("line", { class: "ui-sparkline__end", x1: end[0], y1: end[1], x2: end[0], y2: end[1], "vector-effect": "non-scaling-stroke" }));
    }
    this.replaceChildren(svg("svg", { viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: "none", "aria-hidden": "true", focusable: "false" }, ...nodes));
  }
}

if (!customElements.get("ui-sparkline")) customElements.define("ui-sparkline", UiSparkline);
