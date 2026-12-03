/**
 * Layout helpers (components.md 1.8), plain CSS behind small elements so templates read well:
 * - <ui-stack gap="3" direction="row" align="center" wrap>: children in a column (or row) with a
 *   space token between them.
 * - <ui-grid min="16rem" gap="4">: as many equal columns as fit, each at least `min` wide (one
 *   column on a phone); a child with `data-ui-span="2"` or `"full"` takes more.
 * - <ui-divider label="or" vertical>: a line between content; with `label`, text in the middle.
 *   A separator to screen readers only when it is not just decoration (`role` stays off by default).
 * - <ui-anchor>: an "on this page" list of links to the headings (h2) of `for` (an id), marking the
 *   one being read as aria-current while scrolling.
 * Attributes map to custom properties, so a theme can still restyle them.
 */
import { el } from "../../dom/field-element.ts";
import { localeOf, t } from "../../dom/i18n.ts";

const SPACE = /^[0-8]$/;

abstract class UiLayout extends HTMLElement {
  static readonly observedAttributes = ["gap", "min", "direction", "align", "justify", "wrap"];
  protected abstract readonly kind: string;

  connectedCallback(): void {
    this.classList.add(`ui-${this.kind}`);
    this.attributeChangedCallback();
  }

  attributeChangedCallback(): void {
    const gap = this.getAttribute("gap");
    if (gap && SPACE.test(gap)) this.style.setProperty("--_gap", `var(--ui-space-${gap})`);
    else this.style.removeProperty("--_gap");
    const min = this.getAttribute("min");
    // Only a length: anything else would let an attribute inject other CSS.
    if (min && /^\d+(\.\d+)?(rem|em|ch|px|%)$/.test(min)) this.style.setProperty("--_min", min);
    else this.style.removeProperty("--_min");
  }
}

export class UiStack extends UiLayout {
  protected readonly kind = "stack";
}

export class UiGrid extends UiLayout {
  protected readonly kind = "grid";
}

export class UiDivider extends HTMLElement {
  static readonly observedAttributes = ["label"];

  connectedCallback(): void {
    this.classList.add("ui-divider");
    this.attributeChangedCallback();
  }

  attributeChangedCallback(): void {
    const label = this.getAttribute("label");
    this.textContent = label ?? "";
    if (this.hasAttribute("role")) this.setAttribute("aria-orientation", this.hasAttribute("vertical") ? "vertical" : "horizontal");
  }
}

export class UiAnchor extends HTMLElement {
  #watch: IntersectionObserver | null = null;

  connectedCallback(): void {
    this.classList.add("ui-anchor");
    queueMicrotask(() => this.refresh());
  }

  disconnectedCallback(): void {
    this.#watch?.disconnect();
  }

  /** Rebuilds the list from the headings now in the target. */
  refresh(): void {
    this.#watch?.disconnect();
    // Found in the same tree even before it is in the document (a screen still being built).
    const id = this.getAttribute("for") ?? "";
    const root = this.getRootNode() as Document | ShadowRoot | Element;
    const target = id ? (root instanceof Element && root.id === id ? root : root.querySelector<HTMLElement>(`#${CSS.escape(id)}`)) : null;
    if (!(target instanceof HTMLElement)) return;
    const headings = [...target.querySelectorAll<HTMLElement>("h2")];
    const list = el("ul", { class: "ui-anchor__list" });
    const links = new Map<Element, HTMLAnchorElement>();
    headings.forEach((h, i) => {
      if (!h.id) h.id = `${target.id}-h${i + 1}`;
      const a = el("a", { class: "ui-anchor__link", href: `#${h.id}` }, h.textContent ?? "");
      links.set(h, a);
      list.append(el("li", {}, a));
    });
    const nav = el("nav", {}, list);
    nav.setAttribute("aria-label", this.getAttribute("label") ?? t(localeOf(this), "ui.anchor.label"));
    this.replaceChildren(nav);
    // The heading nearest the top of the window is the one being read.
    const seen = new Set<Element>();
    this.#watch = new IntersectionObserver(
      (entries) => {
        for (const e of entries) (e.isIntersecting ? seen.add(e.target) : seen.delete(e.target));
        const first = headings.find((h) => seen.has(h));
        if (!first) return;
        for (const [h, a] of links) {
          if (h === first) a.setAttribute("aria-current", "location");
          else a.removeAttribute("aria-current");
        }
      },
      { rootMargin: "0px 0px -60% 0px" },
    );
    headings.forEach((h) => this.#watch?.observe(h));
  }
}

for (const [name, kind] of [["ui-stack", UiStack], ["ui-grid", UiGrid], ["ui-divider", UiDivider], ["ui-anchor", UiAnchor]] as const) {
  if (!customElements.get(name)) customElements.define(name, kind);
}
