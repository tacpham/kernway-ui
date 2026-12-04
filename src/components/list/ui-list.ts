/**
 * <ui-list>: a list of records shown as rows with a title, a line of description and a figure at the
 * end (components.md 1.6), e.g. recent orders on a dashboard.
 *
 *   list.items = [{ title: "ORD-0042", description: "Cara Park", meta: "$120.00", href: "#/orders/42" }];
 *
 * - `item.leading` (an element) goes first: an avatar, an icon, a checkbox.
 * - `render(item, i)` replaces the default row when the shape is different.
 * - Past `virtual-from` rows (200 by default) it draws only the rows in view, through
 *   ui-virtual-list; give the element a height then.
 * - `label` names the list for screen readers.
 * - With no items it says so (`ui.select.empty`), or shows the `empty` text.
 */
import { el } from "../../dom/field-element.ts";
import { localeOf, t } from "../../dom/i18n.ts";
import { UiVirtualList } from "./ui-virtual-list.ts";
import { safeUrl } from "../../dom/safe-url.ts";

export interface UiListItem {
  id?: string | number;
  title: string;
  description?: string;
  meta?: string;
  href?: string;
  leading?: HTMLElement;
}

export function listRow(item: UiListItem): HTMLElement {
  const href = item.href ? safeUrl(item.href) : null;
  const title = href ? el("a", { class: "ui-list__title", href }, item.title) : el("span", { class: "ui-list__title" }, item.title);
  const main = el("span", { class: "ui-list__main" }, title);
  if (item.description) main.append(el("span", { class: "ui-list__description" }, item.description));
  const row = el("div", { class: "ui-list__item" });
  if (item.leading) row.append(item.leading);
  row.append(main);
  if (item.meta) row.append(el("span", { class: "ui-list__meta" }, item.meta));
  return row;
}

export class UiList extends HTMLElement {
  #items: readonly UiListItem[] = [];
  render: (item: UiListItem, index: number) => HTMLElement = listRow;

  get items(): readonly UiListItem[] {
    return this.#items;
  }
  set items(v: readonly UiListItem[]) {
    this.#items = v;
    this.#draw();
  }

  connectedCallback(): void {
    this.classList.add("ui-list");
    this.#draw();
  }

  #draw(): void {
    if (!this.isConnected) return;
    const items = this.#items;
    if (items.length === 0) {
      this.replaceChildren(el("p", { class: "ui-list__empty" }, this.getAttribute("empty") ?? t(localeOf(this), "ui.select.empty")));
      return;
    }
    const from = Number(this.getAttribute("virtual-from")) || 200;
    if (items.length >= from) {
      let v = this.querySelector<UiVirtualList<UiListItem>>(":scope > ui-virtual-list");
      if (!v) {
        v = new UiVirtualList<UiListItem>();
        v.estimate = 56;
        this.replaceChildren(v);
      }
      this.#name(v);
      v.render = this.render;
      v.key = (item, i) => item.id ?? i;
      v.items = items;
      return;
    }
    const ul = el("ul", { class: "ui-list__items" });
    items.forEach((item, i) => {
      const li = el("li", {}, this.render(item, i));
      ul.append(li);
    });
    this.#name(ul);
    this.replaceChildren(ul);
  }

  #name(list: HTMLElement): void {
    const label = this.getAttribute("label");
    if (label) list.setAttribute("aria-label", label);
  }
}

if (!customElements.get("ui-list")) customElements.define("ui-list", UiList);
