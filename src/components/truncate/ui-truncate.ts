/**
 * <ui-truncate lines="2">A long text…</ui-truncate>: text cut to one line (or `lines`) with "…"
 * (components.md 1.5). Only when it is actually cut does it become focusable and show the whole text
 * in a tooltip on hover or focus, so keyboard and screen reader users can reach it too; the full
 * text stays in the DOM, so search in the page and copying still get all of it.
 */
import { tooltip } from "../tooltip/ui-tooltip.ts";

export class UiTruncate extends HTMLElement {
  static readonly observedAttributes = ["lines"];
  #observer: ResizeObserver | null = null;
  #remove: (() => void) | null = null;

  connectedCallback(): void {
    this.classList.add("ui-truncate");
    this.attributeChangedCallback();
    this.#observer = new ResizeObserver(() => this.#check());
    this.#observer.observe(this);
  }

  disconnectedCallback(): void {
    this.#observer?.disconnect();
    this.#remove?.();
    this.#remove = null;
  }

  attributeChangedCallback(): void {
    const n = Number(this.getAttribute("lines"));
    this.style.setProperty("--_lines", String(Number.isInteger(n) && n > 0 ? n : 1));
  }

  /** True when the text does not fit. */
  get cut(): boolean {
    return this.scrollWidth > this.clientWidth + 1 || this.scrollHeight > this.clientHeight + 1;
  }

  #check(): void {
    const cut = this.cut;
    if (cut && !this.#remove) {
      this.tabIndex = 0;
      this.#remove = tooltip(this, () => this.textContent?.trim() ?? "");
    } else if (!cut && this.#remove) {
      this.removeAttribute("tabindex");
      this.#remove();
      this.#remove = null;
    }
  }
}

if (!customElements.get("ui-truncate")) customElements.define("ui-truncate", UiTruncate);
