/**
 * <ui-accordion single>
 *   <details><summary>Shipping</summary>…</details>
 *   <details open><summary>Payment</summary>…</details>
 * </ui-accordion>
 * Sections that open and close (components.md 1.8), on native <details>/<summary>: keyboard,
 * screen reader state and find-in-page (which opens the section it finds text in) come from the
 * platform.
 * - `single`: opening one closes the others (the platform's `name` grouping).
 * - Sends `ui-toggle` { index, open } when a section opens or closes.
 */
import { uid } from "../../dom/field-element.ts";

export class UiAccordion extends HTMLElement {
  static readonly observedAttributes = ["single"];
  readonly #name = uid("ui-accordion");

  connectedCallback(): void {
    this.classList.add("ui-accordion");
    this.addEventListener("toggle", this.#toggled, true);
    this.attributeChangedCallback();
  }

  disconnectedCallback(): void {
    this.removeEventListener("toggle", this.#toggled, true);
  }

  attributeChangedCallback(): void {
    const single = this.hasAttribute("single");
    for (const d of this.#sections()) {
      d.classList.add("ui-accordion__section");
      d.querySelector(":scope > summary")?.classList.add("ui-accordion__summary");
      if (single) d.setAttribute("name", this.#name);
      else d.removeAttribute("name");
    }
  }

  #sections(): HTMLDetailsElement[] {
    return [...this.querySelectorAll<HTMLDetailsElement>(":scope > details")];
  }

  readonly #toggled = (e: Event): void => {
    const d = e.target as HTMLDetailsElement;
    if (d.parentElement !== this) return;
    this.dispatchEvent(new CustomEvent("ui-toggle", { bubbles: true, detail: { index: this.#sections().indexOf(d), open: d.open } }));
  };
}

if (!customElements.get("ui-accordion")) customElements.define("ui-accordion", UiAccordion);
