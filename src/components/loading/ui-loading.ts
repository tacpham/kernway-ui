/**
 * Waiting states (components.md 1.9):
 * - <ui-spinner label="Saving">: a small turning ring, read out as its label ("Loading…" by default).
 * - <ui-skeleton lines="3">, <ui-skeleton shape="circle|block">: grey placeholders in the shape of
 *   what is coming, so the page does not jump when it arrives. Hidden from screen readers; the
 *   container being filled should carry aria-busy.
 * - <ui-loading-overlay active>: covers its parent (which it makes position: relative) with a
 *   spinner, marks the parent aria-busy and makes it inert while active, for a panel that reloads
 *   in place. Remove `active` when done.
 */
import { el } from "../../dom/field-element.ts";
import { localeOf, t } from "../../dom/i18n.ts";

export class UiSpinner extends HTMLElement {
  static readonly observedAttributes = ["label"];

  connectedCallback(): void {
    this.classList.add("ui-spinner");
    this.setAttribute("role", "status");
    if (!this.firstElementChild) this.append(el("span", { class: "ui-spinner__ring" }), el("span", { class: "ui-visually-hidden" }));
    this.attributeChangedCallback();
  }

  attributeChangedCallback(): void {
    const text = this.querySelector(".ui-visually-hidden");
    if (text) text.textContent = this.getAttribute("label") ?? t(localeOf(this), "ui.loading");
  }
}

export class UiSkeleton extends HTMLElement {
  static readonly observedAttributes = ["lines", "shape"];

  connectedCallback(): void {
    this.classList.add("ui-skeleton");
    this.setAttribute("aria-hidden", "true");
    this.attributeChangedCallback();
  }

  attributeChangedCallback(): void {
    if (!this.isConnected) return;
    const shape = this.getAttribute("shape");
    this.dataset["uiShape"] = shape === "circle" || shape === "block" ? shape : "text";
    const lines = shape ? 1 : Math.max(1, Math.min(20, Number(this.getAttribute("lines")) || 1));
    this.replaceChildren(...Array.from({ length: lines }, () => el("span", { class: "ui-skeleton__bone" })));
  }
}

export class UiLoadingOverlay extends HTMLElement {
  static readonly observedAttributes = ["active", "label"];
  #spinner: UiSpinner | null = null;

  connectedCallback(): void {
    this.classList.add("ui-loading-overlay");
    if (!this.#spinner) {
      this.#spinner = new UiSpinner();
      this.append(this.#spinner);
    }
    this.attributeChangedCallback();
  }

  disconnectedCallback(): void {
    this.#busy(this.parentElement, false);
  }

  attributeChangedCallback(): void {
    if (!this.#spinner) return;
    const label = this.getAttribute("label");
    if (label) this.#spinner.setAttribute("label", label);
    const on = this.hasAttribute("active");
    this.hidden = !on;
    this.#busy(this.parentElement, on);
  }

  #busy(parent: HTMLElement | null, on: boolean): void {
    if (!parent) return;
    // The overlay is placed over its parent: a static parent becomes the box it covers.
    if (on && getComputedStyle(parent).position === "static") parent.style.position = "relative";
    parent.toggleAttribute("aria-busy", on);
    if (on) parent.setAttribute("aria-busy", "true");
    // The content under the overlay cannot be used while it reloads; the overlay itself stays live.
    for (const child of parent.children) if (child !== this) (child as HTMLElement).inert = on;
  }
}

if (!customElements.get("ui-spinner")) customElements.define("ui-spinner", UiSpinner);
if (!customElements.get("ui-skeleton")) customElements.define("ui-skeleton", UiSkeleton);
if (!customElements.get("ui-loading-overlay")) customElements.define("ui-loading-overlay", UiLoadingOverlay);
