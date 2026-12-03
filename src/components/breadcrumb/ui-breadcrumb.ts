/**
 * <ui-breadcrumb><a href="/">Home</a><a href="/orders">Orders</a><span>ORD-0042</span></ui-breadcrumb>:
 * where this screen sits (components.md 1.8).
 * - A nav landmark ("Breadcrumb") holding an ordered list; the last child is the current page
 *   (aria-current="page", not a link). Separators are drawn by CSS, so they are not read out.
 * - When there are more than four levels, the middle ones fold into a "…" button that shows them.
 */
import { el } from "../../dom/field-element.ts";
import { localeOf, t } from "../../dom/i18n.ts";

export class UiBreadcrumb extends HTMLElement {
  #list: HTMLOListElement | null = null;

  connectedCallback(): void {
    if (this.#list) return;
    this.classList.add("ui-breadcrumb");
    const locale = localeOf(this);
    const items = [...this.children] as HTMLElement[];
    this.#list = el("ol", { class: "ui-breadcrumb__list" });
    items.forEach((item, i) => {
      const last = i === items.length - 1;
      if (last) {
        item.setAttribute("aria-current", "page");
        if (item.localName === "a") item.removeAttribute("href");
      }
      this.#list?.append(el("li", { class: "ui-breadcrumb__item" }, item));
    });
    if (items.length > 4) {
      const middle = [...this.#list.children].slice(1, -2) as HTMLElement[];
      middle.forEach((li) => (li.hidden = true));
      const more = el("button", { type: "button", class: "ui-button ui-breadcrumb__more", "data-ui-quiet": "", "data-ui-size": "small" }, "…");
      more.setAttribute("aria-label", t(locale, "ui.breadcrumb.more", { count: middle.length }));
      const li = el("li", { class: "ui-breadcrumb__item" }, more);
      more.addEventListener("click", () => {
        middle.forEach((m) => (m.hidden = false));
        li.remove();
        middle[0]?.querySelector<HTMLElement>("a, span")?.focus();
      });
      this.#list.children[1]?.before(li);
    }
    const nav = el("nav", { class: "ui-breadcrumb__nav" }, this.#list);
    nav.setAttribute("aria-label", t(locale, "ui.breadcrumb.label"));
    this.replaceChildren(nav);
  }
}

if (!customElements.get("ui-breadcrumb")) customElements.define("ui-breadcrumb", UiBreadcrumb);
