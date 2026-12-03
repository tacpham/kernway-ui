/**
 * <ui-pagination page="3" total="248" size="20"></ui-pagination>: moves through pages of a list
 * that is not a ui-table (cards, search results) (components.md 1.8). ui-table's own footer is built
 * from the same parts and styles.
 * - "21–40 of 248", first / previous / numbers / next / last; on a narrow container only the
 *   current number stays between the arrows.
 * - `sizes` ("10 20 50") adds page size buttons.
 * - Sends `ui-page` { page, size }; the app loads that page and sets `page` (and `size`) back.
 */
import { localeOf, t } from "../../dom/i18n.ts";
import { pagerParts, sizeButtons } from "./pager.ts";

export class UiPagination extends HTMLElement {
  static readonly observedAttributes = ["page", "total", "size", "sizes"];

  #num(name: string, fallback: number): number {
    const n = Math.floor(Number(this.getAttribute(name)));
    return Number.isFinite(n) && n > 0 ? n : fallback;
  }

  connectedCallback(): void {
    this.classList.add("ui-pagination");
    this.setAttribute("role", "navigation");
    this.attributeChangedCallback();
  }

  attributeChangedCallback(): void {
    if (!this.isConnected) return;
    const locale = localeOf(this);
    const size = this.#num("size", 20);
    const total = Math.max(0, Math.floor(Number(this.getAttribute("total")) || 0));
    const pages = Math.max(1, Math.ceil(total / size));
    const page = Math.min(this.#num("page", 1), pages);
    const send = (p: number, s: number): void => {
      this.dispatchEvent(new CustomEvent("ui-page", { bubbles: true, detail: { page: p, size: s } }));
    };
    this.setAttribute("aria-label", t(locale, "ui.table.page", { page, pages }));
    const parts = pagerParts(locale, page, size, total, (p) => send(p, size));
    const sizes = (this.getAttribute("sizes") ?? "").split(/\s+/).map(Number).filter((n) => n > 0);
    if (sizes.length) parts.push(sizeButtons(locale, size, (s) => send(1, s), sizes));
    // Keep focus on the same control when the parts are redrawn after a move.
    const focused = this.contains(document.activeElement) ? (document.activeElement as HTMLElement).getAttribute("aria-label") : null;
    this.replaceChildren(...parts);
    if (focused) {
      const again = [...this.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.getAttribute("aria-label") === focused && !b.disabled);
      (again ?? this.querySelector<HTMLElement>("[aria-current]"))?.focus();
    }
  }
}

if (!customElements.get("ui-pagination")) customElements.define("ui-pagination", UiPagination);
