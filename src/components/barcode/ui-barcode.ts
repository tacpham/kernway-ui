/**
 * <ui-barcode> (components.md 8.4): a linear barcode of `value`, drawn as SVG, dark on light in
 * every theme, with its quiet zones and the text under the bars.
 *   <ui-barcode value="ORD-0042" format="code128"></ui-barcode>
 *   <ui-barcode value="400638133393" format="ean13"></ui-barcode>
 * - `format`: `code128` (any printable ASCII, the default) or `ean13` (12 digits get their check
 *   digit; 13 are checked). A value the format cannot take says why instead.
 * - `hide-text` leaves out the text under the bars. It is an image named by `label` (default
 *   "Barcode: <value>"). `svg` gives the drawing as text. Height: `--ui-barcode-height`.
 */
import { localeOf, t } from "../../dom/i18n.ts";
import { code128, ean13Digits, ean13Modules, runs } from "./barcode-encode.ts";

const NS = "http://www.w3.org/2000/svg";
const HEIGHT = 50;
const TEXT = 12;

export class UiBarcode extends HTMLElement {
  static readonly observedAttributes = ["value", "format", "label", "hide-text", "lang"];

  connectedCallback(): void {
    this.classList.add("ui-barcode");
    this.#draw();
  }

  attributeChangedCallback(): void {
    if (this.isConnected) this.#draw();
  }

  get value(): string {
    return this.getAttribute("value") ?? "";
  }
  set value(v: string) {
    this.setAttribute("value", v);
  }

  /** The drawing as SVG text (empty when there is none). */
  get svg(): string {
    const s = this.querySelector("svg");
    return s ? new XMLSerializer().serializeToString(s) : "";
  }

  #draw(): void {
    const locale = localeOf(this);
    const value = this.value;
    this.replaceChildren();
    if (!value) return;
    const ean = this.getAttribute("format") === "ean13";
    let widths: number[];
    let shown = value;
    try {
      if (ean) {
        shown = ean13Digits(value);
        widths = runs(ean13Modules(value));
      } else widths = code128(value);
    } catch {
      const p = document.createElement("p");
      p.className = "ui-barcode__error";
      p.setAttribute("role", "status");
      p.textContent = t(locale, ean ? "ui.barcode.badEan" : "ui.barcode.badText");
      return void this.append(p);
    }
    const [left, right] = ean ? [11, 7] : [10, 10];
    const bars = widths.reduce((a, b) => a + b, 0);
    const width = left + bars + right;
    const text = !this.hasAttribute("hide-text");
    const height = HEIGHT + (text ? TEXT + 2 : 0);
    const svg = document.createElementNS(NS, "svg");
    svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
    svg.setAttribute("preserveAspectRatio", "none");
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", this.getAttribute("label") ?? t(locale, "ui.barcode.label", { value: shown }));
    svg.setAttribute("shape-rendering", "crispEdges");
    const paper = document.createElementNS(NS, "rect");
    paper.setAttribute("class", "ui-barcode__paper");
    paper.setAttribute("width", String(width));
    paper.setAttribute("height", String(height));
    let d = "";
    let x = left;
    widths.forEach((w, i) => {
      if (i % 2 === 0) d += `M${x} 0h${w}v${HEIGHT}h-${w}z`;
      x += w;
    });
    const ink = document.createElementNS(NS, "path");
    ink.setAttribute("class", "ui-barcode__ink");
    ink.setAttribute("d", d);
    svg.append(paper, ink);
    if (text) {
      const label = document.createElementNS(NS, "text");
      label.setAttribute("class", "ui-barcode__text");
      label.setAttribute("x", String(width / 2));
      label.setAttribute("y", String(HEIGHT + TEXT));
      label.setAttribute("text-anchor", "middle");
      label.setAttribute("font-size", String(TEXT));
      label.setAttribute("aria-hidden", "true");
      label.textContent = shown;
      svg.append(label);
    }
    this.append(svg);
  }
}

if (!customElements.get("ui-barcode")) customElements.define("ui-barcode", UiBarcode);
