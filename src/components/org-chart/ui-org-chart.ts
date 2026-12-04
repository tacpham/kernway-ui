/**
 * <ui-org-chart label="Company"> (coverage.md): a hierarchy drawn top-down as boxes joined by lines,
 * each box a person or unit with a line under the name. A WAI-ARIA tree underneath, so it reads and
 * moves like ui-tree: Up/Down go through the boxes shown in reading order, Right opens a closed box
 * or goes to its first child, Left closes an open one or goes to its parent, Home/End, Enter opens
 * the record (`ui-node-open` { node }). A box's toggle shows or hides what is under it.
 *
 *   chart.nodes = [{ id: "ceo", title: "Ann Lee", subtitle: "Chief executive", children: [...] }];
 *
 * In a box narrower than the chart (a phone) the same tree is drawn as an indented list.
 */
import { el } from "../../dom/field-element.ts";
import { localeOf, t } from "../../dom/i18n.ts";

export interface UiOrgNode {
  id: string;
  title: string;
  subtitle?: string;
  children?: UiOrgNode[];
  /** Starts closed. */
  collapsed?: boolean;
}

export class UiOrgChart extends HTMLElement {
  static readonly observedAttributes = ["label", "lang"];
  #nodes: UiOrgNode[] = [];
  #closed = new Set<string>();
  #active: string | null = null;
  #tree!: HTMLElement;

  get nodes(): UiOrgNode[] {
    return this.#nodes;
  }
  set nodes(list: UiOrgNode[]) {
    this.#nodes = list;
    this.#closed.clear();
    const walk = (n: UiOrgNode): void => {
      if (n.collapsed) this.#closed.add(n.id);
      n.children?.forEach(walk);
    };
    list.forEach(walk);
    this.#draw();
  }

  connectedCallback(): void {
    if (!this.#tree) {
      this.classList.add("ui-org-chart");
      this.#tree = el("ul", { class: "ui-org-chart__tree" });
      this.#tree.setAttribute("role", "tree");
      this.#tree.addEventListener("keydown", (e) => this.#key(e));
      this.#tree.addEventListener("click", (e) => this.#click(e));
      this.append(el("div", { class: "ui-org-chart__scroll" }, this.#tree));
    }
    this.#draw();
  }

  attributeChangedCallback(): void {
    if (this.#tree) this.#draw();
  }

  /** Opens or closes a box's branch. */
  toggle(id: string, open = this.#closed.has(id)): void {
    if (open) this.#closed.delete(id);
    else this.#closed.add(id);
    this.#draw();
  }

  #find(id: string, list = this.#nodes, parent: UiOrgNode | null = null): { node: UiOrgNode; parent: UiOrgNode | null } | null {
    for (const n of list) {
      if (n.id === id) return { node: n, parent };
      const inner = n.children && this.#find(id, n.children, n);
      if (inner) return inner;
    }
    return null;
  }

  /** The boxes shown, in reading order. */
  #shown(): string[] {
    const out: string[] = [];
    const walk = (n: UiOrgNode): void => {
      out.push(n.id);
      if (!this.#closed.has(n.id)) n.children?.forEach(walk);
    };
    this.#nodes.forEach(walk);
    return out;
  }

  #draw(): void {
    if (!this.#tree) return;
    const locale = localeOf(this);
    this.#tree.setAttribute("aria-label", this.getAttribute("label") || t(locale, "ui.org.label"));
    const shown = this.#shown();
    if (!this.#active || !shown.includes(this.#active)) this.#active = shown[0] ?? null;
    const item = (n: UiOrgNode, level: number, i: number, size: number): HTMLElement => {
      const kids = n.children ?? [];
      const open = !this.#closed.has(n.id);
      const li = el("li", { class: "ui-org-chart__item", "data-ui-id": n.id });
      li.setAttribute("role", "treeitem");
      li.setAttribute("aria-level", String(level));
      li.setAttribute("aria-setsize", String(size));
      li.setAttribute("aria-posinset", String(i + 1));
      li.setAttribute("aria-label", n.subtitle ? `${n.title}, ${n.subtitle}` : n.title);
      li.tabIndex = n.id === this.#active ? 0 : -1;
      if (kids.length) li.setAttribute("aria-expanded", String(open));
      const box = el("div", { class: "ui-org-chart__box" }, el("strong", {}, n.title));
      if (n.subtitle) box.append(el("span", { class: "ui-org-chart__sub" }, n.subtitle));
      if (kids.length) {
        // Not a tab stop and hidden from the tree's reading: the keys do the same.
        const b = el("button", { type: "button", class: "ui-org-chart__toggle", tabIndex: -1, ariaHidden: "true", title: t(locale, open ? "ui.org.collapse" : "ui.org.expand", { title: n.title }) }, open ? "−" : `+${kids.length}`);
        box.append(b);
      }
      li.append(box);
      if (kids.length && open) {
        const ul = el("ul", { class: "ui-org-chart__group" });
        ul.setAttribute("role", "group");
        kids.forEach((k, j) => ul.append(item(k, level + 1, j, kids.length)));
        li.append(ul);
      }
      return li;
    };
    const focused = this.#tree.contains(document.activeElement);
    this.#tree.replaceChildren(...this.#nodes.map((n, i) => item(n, 1, i, this.#nodes.length)));
    if (focused) this.#focus(this.#active);
  }

  #focus(id: string | null): void {
    if (!id) return;
    for (const li of this.#tree.querySelectorAll<HTMLElement>("[role=treeitem]")) li.tabIndex = li.dataset["uiId"] === id ? 0 : -1;
    this.#active = id;
    this.#tree.querySelector<HTMLElement>(`[data-ui-id="${CSS.escape(id)}"]`)?.focus();
  }

  #open(id: string): void {
    const node = this.#find(id)?.node;
    if (node) this.dispatchEvent(new CustomEvent("ui-node-open", { detail: { node }, bubbles: true }));
  }

  #click(e: Event): void {
    const li = (e.target as HTMLElement).closest<HTMLElement>("[role=treeitem]");
    const id = li?.dataset["uiId"];
    if (!id) return;
    if ((e.target as HTMLElement).closest(".ui-org-chart__toggle")) {
      this.#active = id;
      this.toggle(id);
      this.#focus(id);
      return;
    }
    this.#focus(id);
    this.#open(id);
  }

  #key(e: KeyboardEvent): void {
    const id = (e.target as HTMLElement).closest<HTMLElement>("[role=treeitem]")?.dataset["uiId"];
    if (!id) return;
    const shown = this.#shown();
    const i = shown.indexOf(id);
    const found = this.#find(id)!;
    const kids = found.node.children ?? [];
    const open = kids.length > 0 && !this.#closed.has(id);
    const rtl = getComputedStyle(this).direction === "rtl";
    const key = rtl && e.key === "ArrowLeft" ? "ArrowRight" : rtl && e.key === "ArrowRight" ? "ArrowLeft" : e.key;
    let to: string | undefined;
    if (key === "ArrowDown") to = shown[i + 1];
    else if (key === "ArrowUp") to = shown[i - 1];
    else if (key === "Home") to = shown[0];
    else if (key === "End") to = shown.at(-1);
    else if (key === "ArrowRight") {
      if (kids.length && !open) {
        this.#active = id;
        this.toggle(id, true);
        this.#focus(id);
      } else to = kids[0]?.id;
    } else if (key === "ArrowLeft") {
      if (open) {
        this.#active = id;
        this.toggle(id, false);
        this.#focus(id);
      } else to = found.parent?.id;
    } else if (key === "Enter") this.#open(id);
    else return;
    e.preventDefault();
    if (to) this.#focus(to);
  }
}

if (!customElements.get("ui-org-chart")) customElements.define("ui-org-chart", UiOrgChart);
