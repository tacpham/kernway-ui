/**
 * <ui-funnel query="deals" x="stage" y="id:count" order="lead,qualified,proposal,won">: how many
 * reach each step (components.md 11.6). One bar per step, centred, its width the step's share of the
 * largest; each says how many of the first step and of the one before got there. `order` lists the
 * steps in their order (the others follow); without it, the largest first.
 */
import type { UiChartData } from "./chart-model.ts";
import { colorOf, svg, UiChartElement, type UiChartFrame } from "./chart-element.ts";
import { localeOf, t } from "../../dom/i18n.ts";

export class UiFunnel extends UiChartElement {
  static override readonly observedAttributes = [...UiChartElement.observedAttributes, "order"];
  protected readonly kind = "funnel";

  /** The steps in their order: `order` first, then the rest by size. */
  #ordered(data: UiChartData): number[] {
    const first = data.series[0]?.values ?? [];
    const order = (this.getAttribute("order") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
    const rank = (i: number): number => {
      const k = order.indexOf(data.categories[i]!);
      return k < 0 ? order.length : k;
    };
    return data.categories.map((_, i) => i).sort((a, b) => rank(a) - rank(b) || (first[b] ?? 0) - (first[a] ?? 0));
  }

  protected override sequence(data: UiChartData): number[] {
    return this.#ordered(data);
  }

  #shares(data: UiChartData, i: number): { ofFirst: number; ofPrevious: number } {
    const steps = this.#ordered(data);
    const v = data.series[0]?.values ?? [];
    const at = steps.indexOf(i);
    const of = (k: number | undefined): number => (k === undefined ? 0 : v[k] ?? 0);
    const here = of(i);
    return { ofFirst: of(steps[0]) ? here / of(steps[0]) : 0, ofPrevious: at > 0 && of(steps[at - 1]) ? here / of(steps[at - 1]) : 1 };
  }

  protected override describe(i: number, data: UiChartData): ReturnType<UiChartElement["describe"]> {
    const pct = new Intl.NumberFormat(localeOf(this), { style: "percent", maximumFractionDigits: 1 });
    const { ofFirst, ofPrevious } = this.#shares(data, i);
    const v = data.series[0]?.values[i] ?? null;
    return {
      title: this.categoryLabel(data, i),
      rows: [{ name: data.series[0]?.name ?? "", text: `${v === null ? "–" : this.formatter().format(v)} (${t(localeOf(this), "ui.funnel.shares", { first: pct.format(ofFirst), previous: pct.format(ofPrevious) })})`, color: 0 }],
    };
  }

  protected override table(data: UiChartData, labels: string[], value: (v: number | null) => string): { head: string[]; rows: string[][] } {
    const pct = new Intl.NumberFormat(localeOf(this), { style: "percent", maximumFractionDigits: 1 });
    const locale = localeOf(this);
    return {
      head: [this.getAttribute("x")?.split(":")[0] ?? "", data.series[0]?.name ?? "", t(locale, "ui.funnel.ofFirst"), t(locale, "ui.funnel.ofPrevious")],
      rows: this.#ordered(data).map((i) => {
        const s = this.#shares(data, i);
        return [labels[i]!, value(data.series[0]?.values[i] ?? null), pct.format(s.ofFirst), pct.format(s.ofPrevious)];
      }),
    };
  }

  protected draw(frame: UiChartFrame): ReturnType<UiChartElement["draw"]> {
    const { width, height, data, labels } = frame;
    const steps = this.#ordered(data);
    const v = data.series[0]?.values ?? [];
    const most = Math.max(1e-9, ...steps.map((i) => v[i] ?? 0));
    const row = height / Math.max(1, steps.length);
    const nodes: SVGElement[] = [];
    const where = new Map<number, [number, number]>();
    const pct = new Intl.NumberFormat(localeOf(this), { style: "percent", maximumFractionDigits: 0 });
    const compact = this.formatter(true);
    steps.forEach((i, k) => {
      const w = Math.max(2, (width * Math.max(0, v[i] ?? 0)) / most);
      const y = row * k + 2;
      const bar = svg("rect", { class: "ui-chart__bar", x: (width - w) / 2, y, width: w, height: Math.max(1, row - 4), rx: 3, "data-ui-i": i });
      bar.style.setProperty("--_c", colorOf(0));
      nodes.push(bar);
      const share = k === 0 ? "" : ` · ${pct.format(this.#shares(data, i).ofFirst)}`;
      nodes.push(svg("text", { class: "ui-chart__slice-label", x: width / 2, y: y + row / 2 - 2, "text-anchor": "middle", "dominant-baseline": "middle" }, document.createTextNode(`${labels[i]}: ${compact.format(v[i] ?? 0)}${share}`)));
      where.set(i, [width / 2, y]);
    });
    return {
      nodes,
      hit: (_x, y) => steps[Math.floor(y / row)] ?? -1,
      at: (i) => where.get(i) ?? null,
    };
  }
}

if (!customElements.get("ui-funnel")) customElements.define("ui-funnel", UiFunnel);
