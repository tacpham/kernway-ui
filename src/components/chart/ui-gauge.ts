/**
 * <ui-gauge value="72" min="0" max="100" low="40" high="80" optimum="100" label="Stock level">: one
 * measurement on a half dial (components.md 11.5). `low`, `high` and `optimum` work as on HTML's
 * <meter>: the arc is green in the best region, amber next to it, red across; without them it takes
 * the primary colour. A `meter` to assistive tech (value, min, max, and the value as text with
 * `format`); the number is written in the middle, min and max at the ends (their size in the dial's
 * own units, so they scale with it). Sized by CSS (12rem wide).
 */
import { localeOf } from "../../dom/i18n.ts";
import { arcPath, meterState } from "./chart-model.ts";
import { svg } from "./chart-element.ts";

export class UiGauge extends HTMLElement {
  static readonly observedAttributes = ["value", "min", "max", "low", "high", "optimum", "label", "format", "lang"];

  get value(): number {
    return Number(this.getAttribute("value") ?? 0) || 0;
  }
  set value(v: number) {
    this.setAttribute("value", String(v));
  }

  connectedCallback(): void {
    this.classList.add("ui-gauge");
    this.setAttribute("role", "meter");
    this.#draw();
  }

  attributeChangedCallback(): void {
    if (this.isConnected) this.#draw();
  }

  #num(name: string): number | undefined {
    const v = this.getAttribute(name);
    return v === null || v.trim() === "" || !Number.isFinite(Number(v)) ? undefined : Number(v);
  }

  #draw(): void {
    const min = this.#num("min") ?? 0;
    const max = Math.max(min, this.#num("max") ?? 100);
    const value = Math.min(max, Math.max(min, this.value));
    const low = this.#num("low");
    const high = this.#num("high");
    const optimum = this.#num("optimum");
    let fmt: Intl.NumberFormat;
    try {
      fmt = new Intl.NumberFormat(localeOf(this), JSON.parse(this.getAttribute("format") ?? "{}") as Intl.NumberFormatOptions);
    } catch {
      fmt = new Intl.NumberFormat(localeOf(this));
    }
    const label = this.getAttribute("label");
    if (label) this.setAttribute("aria-label", label);
    this.setAttribute("aria-valuemin", String(min));
    this.setAttribute("aria-valuemax", String(max));
    this.setAttribute("aria-valuenow", String(value));
    this.setAttribute("aria-valuetext", fmt.format(value));
    const state = meterState(value, { min, max, ...(low !== undefined ? { low } : {}), ...(high !== undefined ? { high } : {}), ...(optimum !== undefined ? { optimum } : {}) });
    this.dataset["uiState"] = state;
    // The ends in the compact form ("$60K"): they sit under the arc's narrow feet.
    const ends = new Intl.NumberFormat(localeOf(this), { ...fmt.resolvedOptions(), notation: "compact", maximumFractionDigits: 1, minimumFractionDigits: 0 } as Intl.NumberFormatOptions);
    const share = max === min ? 0 : (value - min) / (max - min);
    const [cx, cy, outer, inner] = [100, 100, 90, 66];
    const a0 = -Math.PI / 2;
    const nodes: SVGElement[] = [svg("path", { class: "ui-gauge__track", d: arcPath(cx, cy, outer, inner, a0, Math.PI / 2) })];
    if (share > 0) nodes.push(svg("path", { class: "ui-gauge__value", d: arcPath(cx, cy, outer, inner, a0, a0 + share * Math.PI) }));
    nodes.push(
      svg("text", { class: "ui-gauge__number", x: cx, y: cy - 8, "text-anchor": "middle", "font-size": 28 }, document.createTextNode(fmt.format(value))),
      svg("text", { class: "ui-gauge__end", x: cx - (outer + inner) / 2, y: cy + 16, "text-anchor": "middle", "font-size": 12 }, document.createTextNode(ends.format(min))),
      svg("text", { class: "ui-gauge__end", x: cx + (outer + inner) / 2, y: cy + 16, "text-anchor": "middle", "font-size": 12 }, document.createTextNode(ends.format(max))),
    );
    const parts: Node[] = [svg("svg", { viewBox: "0 0 200 120", "aria-hidden": "true", focusable: "false" }, ...nodes)];
    if (label) {
      const caption = document.createElement("span");
      caption.className = "ui-gauge__label";
      caption.textContent = label;
      caption.setAttribute("aria-hidden", "true");
      parts.push(caption);
    }
    this.replaceChildren(...parts);
  }
}

if (!customElements.get("ui-gauge")) customElements.define("ui-gauge", UiGauge);
