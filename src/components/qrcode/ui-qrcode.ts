/**
 * <ui-qrcode> (components.md 8.4): a QR code of `value`, drawn as SVG, dark on light in every theme
 * (scanners read it that way), with the quiet zone around it.
 *   <ui-qrcode value="https://example.com/orders/42" level="M" label="Order 42"></ui-qrcode>
 * - `level`: error correction, L (7%), M (15%, the default), Q (25%) or H (30%: a logo may cover part).
 * - It is an image named by `label` (default "QR code: <value>"); too long a value says so instead.
 * - `svg` gives the drawing as text (to download or print). Size: `--ui-qrcode-size`.
 */
import { t, localeOf } from "../../dom/i18n.ts";
import { encodeQr, type UiQrLevel } from "./qr-encode.ts";

const NS = "http://www.w3.org/2000/svg";
const QUIET = 4;

export class UiQrcode extends HTMLElement {
  static readonly observedAttributes = ["value", "level", "label", "lang"];

  connectedCallback(): void {
    this.classList.add("ui-qrcode");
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
    const level = (["L", "M", "Q", "H"].includes(this.getAttribute("level") ?? "") ? this.getAttribute("level") : "M") as UiQrLevel;
    let code;
    try {
      code = encodeQr(value, level);
    } catch {
      const p = document.createElement("p");
      p.className = "ui-qrcode__error";
      p.setAttribute("role", "status");
      p.textContent = t(locale, "ui.qrcode.tooLong");
      return void this.append(p);
    }
    const full = code.size + QUIET * 2;
    const svg = document.createElementNS(NS, "svg");
    svg.setAttribute("viewBox", `0 0 ${full} ${full}`);
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", this.getAttribute("label") ?? t(locale, "ui.qrcode.label", { value }));
    svg.setAttribute("shape-rendering", "crispEdges");
    const paper = document.createElementNS(NS, "rect");
    paper.setAttribute("class", "ui-qrcode__paper");
    paper.setAttribute("width", String(full));
    paper.setAttribute("height", String(full));
    // Dark modules as one path, a run of them per row as one rectangle.
    let d = "";
    code.modules.forEach((row, y) => {
      for (let x = 0; x < code.size; x++) {
        if (!row[x]) continue;
        let w = 1;
        while (row[x + w]) w++;
        d += `M${x + QUIET} ${y + QUIET}h${w}v1h-${w}z`;
        x += w - 1;
      }
    });
    const ink = document.createElementNS(NS, "path");
    ink.setAttribute("class", "ui-qrcode__ink");
    ink.setAttribute("d", d);
    svg.append(paper, ink);
    this.append(svg);
  }
}

if (!customElements.get("ui-qrcode")) customElements.define("ui-qrcode", UiQrcode);
