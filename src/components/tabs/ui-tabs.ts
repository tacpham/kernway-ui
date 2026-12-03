/**
 * <ui-tabs>: panels shown one at a time (WAI-ARIA tabs pattern, automatic activation).
 *
 *   <ui-tabs>
 *     <section data-ui-tab="General">…</section>
 *     <section data-ui-tab="Address">…</section>
 *   </ui-tabs>
 *
 * - Arrows / Home / End move between tabs; the tab strip scrolls sideways when it does not fit.
 * - A tab whose panel holds an invalid control (`aria-invalid="true"`) shows how many, so an error
 *   on a hidden tab is not lost; `reveal(node)` opens the panel holding `node` (the form calls it
 *   before focusing the first error).
 * - `selected` (index) reads and sets the open tab; `ui-change` { index } when the person changes it.
 */
import { uid } from "../../dom/field-element.ts";
import { localeOf, t } from "../../dom/i18n.ts";

export class UiTabs extends HTMLElement {
  readonly #id = uid("ui-tabs");
  #list: HTMLElement | null = null;
  #tabs: HTMLButtonElement[] = [];
  #panels: HTMLElement[] = [];
  #selected = 0;
  #observer: MutationObserver | null = null;

  get selected(): number {
    return this.#selected;
  }
  set selected(i: number) {
    this.#select(i, false);
  }

  connectedCallback(): void {
    this.classList.add("ui-tabs");
    if (!this.#list) this.#build();
    this.#observer = new MutationObserver(() => this.#marks());
    this.#observer.observe(this, { subtree: true, attributes: true, attributeFilter: ["aria-invalid", "hidden"] });
    this.#marks();
  }

  disconnectedCallback(): void {
    this.#observer?.disconnect();
  }

  /** Opens the panel that holds `node`; true when one does. */
  reveal(node: Node): boolean {
    const i = this.#panels.findIndex((p) => p.contains(node));
    if (i >= 0) this.#select(i, false);
    return i >= 0;
  }

  #build(): void {
    this.#panels = [...this.children].filter((c): c is HTMLElement => c instanceof HTMLElement && c.dataset["uiTab"] !== undefined);
    const list = (this.#list = document.createElement("div"));
    list.className = "ui-tabs__list";
    list.setAttribute("role", "tablist");
    this.#tabs = this.#panels.map((panel, i) => {
      const tab = document.createElement("button");
      tab.type = "button";
      tab.className = "ui-tabs__tab";
      tab.id = `${this.#id}-tab-${i}`;
      tab.setAttribute("role", "tab");
      const label = document.createElement("span");
      label.textContent = panel.dataset["uiTab"] ?? "";
      const mark = document.createElement("span");
      mark.className = "ui-tabs__mark";
      mark.hidden = true;
      mark.setAttribute("aria-hidden", "true"); // read through aria-description instead
      tab.append(label, mark);
      panel.id ||= `${this.#id}-panel-${i}`;
      panel.classList.add("ui-tabs__panel");
      panel.setAttribute("role", "tabpanel");
      panel.setAttribute("aria-labelledby", tab.id);
      tab.setAttribute("aria-controls", panel.id);
      tab.addEventListener("click", () => this.#select(i, true));
      return tab;
    });
    list.append(...this.#tabs);
    list.addEventListener("keydown", (e) => {
      const n = this.#tabs.length;
      const next = { ArrowRight: this.#selected + 1, ArrowLeft: this.#selected - 1, Home: 0, End: n - 1 }[e.key];
      if (next === undefined) return;
      e.preventDefault();
      const rtl = getComputedStyle(this).direction === "rtl" && (e.key === "ArrowRight" || e.key === "ArrowLeft");
      const i = rtl ? 2 * this.#selected - next : next;
      this.#select((i + n) % n, true);
      this.#tabs[this.#selected]?.focus();
    });
    this.prepend(list);
    this.#select(this.#selected, false);
  }

  #select(i: number, byPerson: boolean): void {
    if (!this.#tabs.length) {
      this.#selected = i;
      return;
    }
    const at = Math.max(0, Math.min(i, this.#tabs.length - 1));
    const changed = at !== this.#selected;
    this.#selected = at;
    this.#tabs.forEach((t, k) => {
      t.setAttribute("aria-selected", String(k === at));
      t.tabIndex = k === at ? 0 : -1;
    });
    this.#panels.forEach((p, k) => (p.hidden = k !== at));
    this.#tabs[at]?.scrollIntoView({ block: "nearest", inline: "nearest" });
    if (byPerson && changed) this.dispatchEvent(new CustomEvent("ui-change", { bubbles: true, detail: { index: at } }));
  }

  /** Error counts on the tabs: fields shown and invalid inside each panel. */
  #marks(): void {
    this.#panels.forEach((panel, i) => {
      const n = [...panel.querySelectorAll('[aria-invalid="true"]')].filter((x) => !x.closest("[hidden]:not(.ui-tabs__panel)")).length;
      const tab = this.#tabs[i];
      const mark = tab?.querySelector<HTMLElement>(".ui-tabs__mark");
      if (!tab || !mark) return;
      // Write only on change: the observer watches `hidden`, so a same-value write would loop.
      const text = n ? String(n) : "";
      if (mark.textContent === text) return;
      mark.hidden = n === 0;
      mark.textContent = text;
      if (n) tab.setAttribute("aria-description", t(localeOf(this), "ui.tabs.errors", { count: n }));
      else tab.removeAttribute("aria-description");
      tab.toggleAttribute("data-ui-invalid", n > 0);
    });
  }
}

if (!customElements.get("ui-tabs")) customElements.define("ui-tabs", UiTabs);
