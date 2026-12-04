/**
 * <ui-nav-menu>: the app's navigation, several levels deep (components.md 1.8).
 *
 *   menu.items = [
 *     { label: "Dashboard", href: "/", icon: "⌂" },
 *     { label: "Sales", icon: "$", children: [
 *       { label: "Orders", href: "/orders", badge: "12" },
 *       { label: "Refunds", href: "/refunds", roles: ["manager"] },
 *     ] },
 *   ];
 *   menu.roles = ["clerk"];     // items with `roles` show only to one of them (null: show all)
 *
 * - Links in a nav landmark (the disclosure navigation pattern): Tab moves between them; a group is
 *   a button with aria-expanded that shows its items.
 * - The current item is aria-current="page": the item whose `href` is the `current` attribute, or
 *   else the longest that starts the page's path. Its groups open.
 * - A group whose items are all hidden by role is hidden too.
 * - Sends `ui-navigate` { item } when a link is followed (ui-shell closes its drawer on it).
 * - `rail` (set by ui-shell while it is an icon rail): groups show no items, so they all say
 *   aria-expanded="false", and pressing one opens it (never closes it) and sends `ui-nav-group`,
 *   on which ui-shell unfolds the sidebar.
 * Hiding by role is only for the person's convenience: the server must still refuse (403).
 */
import { el, uid } from "../../dom/field-element.ts";
import { localeOf, t } from "../../dom/i18n.ts";
import { tooltip } from "../tooltip/ui-tooltip.ts";
import { containsHref, currentHref, visibleItems, type UiNavItem } from "./nav-items.ts";
import { safeUrl } from "../../dom/safe-url.ts";

export type { UiNavItem } from "./nav-items.ts";

export class UiNavMenu extends HTMLElement {
  static readonly observedAttributes = ["current", "label", "rail"];
  #items: readonly UiNavItem[] = [];
  #roles: readonly string[] | null = null;

  get items(): readonly UiNavItem[] {
    return this.#items;
  }
  set items(v: readonly UiNavItem[]) {
    this.#items = v;
    this.#draw();
  }

  get roles(): readonly string[] | null {
    return this.#roles;
  }
  set roles(v: readonly string[] | null) {
    this.#roles = v;
    this.#draw();
  }

  connectedCallback(): void {
    this.classList.add("ui-nav-menu");
    this.#draw();
  }

  attributeChangedCallback(name: string): void {
    if (name === "rail") this.#syncGroups();
    else this.#draw();
  }

  /** Each group's aria-expanded: whether its items can be seen. */
  #syncGroups(): void {
    const rail = this.hasAttribute("rail");
    for (const button of this.querySelectorAll<HTMLElement>(".ui-nav-menu__group")) {
      const sub = document.getElementById(button.getAttribute("aria-controls") ?? "");
      button.setAttribute("aria-expanded", String(!rail && sub !== null && !sub.hidden));
    }
  }

  #draw(): void {
    if (!this.isConnected) return;
    const items = visibleItems(this.#items, this.#roles);
    const path = this.getAttribute("current") ?? `${location.pathname}${location.search}`;
    const current = currentHref(items, path);
    const nav = el("nav", { class: "ui-nav-menu__nav" }, this.#list(items, current, 0));
    nav.setAttribute("aria-label", this.getAttribute("label") ?? t(localeOf(this), "ui.nav.label"));
    this.replaceChildren(nav);
    this.#syncGroups();
  }

  #list(items: readonly UiNavItem[], current: string | null, depth: number): HTMLUListElement {
    const ul = el("ul", { class: "ui-nav-menu__list", "data-ui-depth": String(depth) });
    for (const item of items) {
      const li = el("li", { class: "ui-nav-menu__item" });
      const icon = el("span", { class: "ui-nav-menu__icon" });
      icon.setAttribute("aria-hidden", "true");
      if (item.icon instanceof HTMLElement) icon.append(item.icon);
      else icon.textContent = item.icon ?? (depth === 0 ? item.label.slice(0, 1).toUpperCase() : "");
      const label = el("span", { class: "ui-nav-menu__label" }, item.label);
      const parts: Node[] = [icon, label];
      // In an icon rail the label is hidden: the tooltip shows it to mouse and keyboard users then.
      const railTip = (link: HTMLElement): void => {
        if (depth === 0) tooltip(link, () => (label.offsetWidth <= 1 ? item.label : ""), { describe: false });
      };
      if (item.badge) parts.push(el("span", { class: "ui-nav-menu__badge" }, item.badge));
      if (item.children?.length) {
        const sub = this.#list(item.children, current, depth + 1);
        sub.id = uid("ui-nav-group");
        const open = current !== null && containsHref(item.children, current);
        const button = el("button", { type: "button", class: "ui-nav-menu__link ui-nav-menu__group" }, ...parts, el("span", { class: "ui-nav-menu__chevron" }));
        button.setAttribute("aria-expanded", String(open));
        button.setAttribute("aria-controls", sub.id);
        if (open) button.dataset["uiCurrent"] = "";
        sub.hidden = !open;
        button.addEventListener("click", () => {
          const show = this.hasAttribute("rail") || sub.hidden;
          sub.hidden = !show;
          this.#syncGroups();
          this.dispatchEvent(new CustomEvent("ui-nav-group", { bubbles: true, detail: { item, open: show } }));
        });
        li.append(button, sub);
        railTip(button);
      } else {
        const a = el("a", { class: "ui-nav-menu__link", href: (item.href && safeUrl(item.href)) || "#" }, ...parts);
        if (item.href !== undefined && item.href === current) a.setAttribute("aria-current", "page");
        a.addEventListener("click", () => this.dispatchEvent(new CustomEvent("ui-navigate", { bubbles: true, detail: { item } })));
        li.append(a);
        railTip(a);
      }
      ul.append(li);
    }
    return ul;
  }
}


if (!customElements.get("ui-nav-menu")) customElements.define("ui-nav-menu", UiNavMenu);
