/**
 * <ui-bottom-nav data-ui-slot="bottom" current="#orders" label="Main"> (coverage.md): the few main
 * places of an app as a bar along the bottom of a phone screen, each an icon over its label.
 * `ui-shell` shows it only while its sidebar is a drawer (narrow windows), where the thumb reaches it.
 *
 *   bar.items = [{ label: "Home", href: "#home", icon: "⌂" }, …];   // UiNavItem, the first five kept
 * - A navigation landmark of links; the current one is `aria-current="page"` (the `current`
 *   attribute, else the location, matched as ui-nav-menu does); `roles` hides items as there.
 * - A `badge` shows a count over the icon, read with the label.
 */
import { el } from "../../dom/field-element.ts";
import { localeOf, t } from "../../dom/i18n.ts";
import { currentHref, visibleItems, type UiNavItem } from "./nav-items.ts";
import { safeUrl } from "../../dom/safe-url.ts";

export class UiBottomNav extends HTMLElement {
  static readonly observedAttributes = ["current", "label", "lang"];
  #items: UiNavItem[] = [];
  #roles: string[] | null = null;
  readonly #moved = (): void => {
    if (!this.hasAttribute("current")) this.#draw();
  };

  get items(): UiNavItem[] {
    return this.#items;
  }
  set items(list: UiNavItem[]) {
    this.#items = [...list];
    this.#draw();
  }

  get roles(): string[] | null {
    return this.#roles;
  }
  set roles(r: string[] | null) {
    this.#roles = r;
    this.#draw();
  }

  connectedCallback(): void {
    this.classList.add("ui-bottom-nav");
    addEventListener("hashchange", this.#moved);
    addEventListener("popstate", this.#moved);
    this.#draw();
  }

  disconnectedCallback(): void {
    removeEventListener("hashchange", this.#moved);
    removeEventListener("popstate", this.#moved);
  }

  attributeChangedCallback(): void {
    this.#draw();
  }

  #draw(): void {
    if (!this.isConnected) return;
    const locale = localeOf(this);
    const items = visibleItems(this.#items, this.#roles).filter((i) => i.href !== undefined).slice(0, 5);
    const here = this.getAttribute("current") ?? (location.hash || location.pathname);
    const current = currentHref(items, here);
    const nav = el("nav", { class: "ui-bottom-nav__bar" });
    nav.setAttribute("aria-label", this.getAttribute("label") || t(locale, "ui.shell.bottom"));
    nav.style.setProperty("--_count", String(Math.max(1, items.length)));
    for (const item of items) {
      const a = el("a", { class: "ui-bottom-nav__item", href: safeUrl(item.href!) ?? "#" });
      if (item.href === current) a.setAttribute("aria-current", "page");
      const icon = el("span", { class: "ui-bottom-nav__icon", ariaHidden: "true" });
      if (item.icon instanceof HTMLElement) icon.append(item.icon.cloneNode(true));
      else icon.textContent = item.icon ?? "•";
      if (item.badge) icon.append(el("span", { class: "ui-bottom-nav__badge" }, item.badge));
      a.append(icon, el("span", { class: "ui-bottom-nav__label" }, item.label));
      if (item.badge) a.setAttribute("aria-label", `${item.label}, ${item.badge}`);
      nav.append(a);
    }
    this.replaceChildren(nav);
  }
}

if (!customElements.get("ui-bottom-nav")) customElements.define("ui-bottom-nav", UiBottomNav);
