/**
 * <button id="filters-btn">Filters</button>
 * <ui-popover for="filters-btn" heading="Filters">…fields…</ui-popover>
 * Rich content that opens from a button and stays until dismissed (components.md 1.9): filters,
 * a quick edit, details of an item. Not modal: the page stays usable.
 * - The platform popover (`popover="auto"`, the button's `popovertarget`): top layer, a click outside
 *   or Escape closes it, aria-expanded on the button, focus back to it.
 * - Opens below the button (above when there is more room), inside the window; a bottom sheet on a
 *   narrow screen.
 * - Focus moves to its first field or button; it is a dialog named by `heading` (shown) or `label`.
 * - `show()`, `hide()`, `toggle()`; events `ui-open`, `ui-close`.
 */
import { el, uid } from "../../dom/field-element.ts";
import { placeBeside, wantsSheet } from "../../dom/popup.ts";

const FOCUSABLE = "[autofocus], input:not([type=hidden]):not([disabled]), select:not([disabled]), textarea:not([disabled]), button:not([disabled]), a[href], [tabindex]:not([tabindex='-1'])";

export class UiPopover extends HTMLElement {
  static readonly observedAttributes = ["for", "heading", "label"];
  #invoker: HTMLButtonElement | null = null;
  #heading: HTMLElement | null = null;

  connectedCallback(): void {
    this.classList.add("ui-popover", "ui-surface");
    this.setAttribute("popover", "auto");
    this.setAttribute("role", "dialog");
    if (!this.id) this.id = uid("ui-popover");
    if (!this.#heading) {
      this.#heading = el("h2", { class: "ui-popover__heading", id: `${this.id}-heading` });
      this.prepend(this.#heading);
      this.addEventListener("toggle", this.#toggled as EventListener);
    }
    this.attributeChangedCallback();
  }

  disconnectedCallback(): void {
    if (this.#invoker) this.#invoker.popoverTargetElement = null;
  }

  attributeChangedCallback(): void {
    if (!this.#heading || !this.isConnected) return;
    const heading = this.getAttribute("heading");
    this.#heading.textContent = heading ?? "";
    this.#heading.hidden = !heading;
    if (heading) {
      this.setAttribute("aria-labelledby", this.#heading.id);
      this.removeAttribute("aria-label");
    } else {
      this.removeAttribute("aria-labelledby");
      const label = this.getAttribute("label");
      if (label) this.setAttribute("aria-label", label);
    }
    if (this.#invoker) this.#invoker.popoverTargetElement = null;
    const root = this.getRootNode() as Document | ShadowRoot;
    const button = root.getElementById?.(this.getAttribute("for") ?? "") ?? null;
    this.#invoker = button instanceof HTMLButtonElement ? button : null;
    if (this.#invoker) {
      this.#invoker.popoverTargetElement = this;
      this.#invoker.setAttribute("aria-haspopup", "dialog");
    }
  }

  show(): void {
    if (!this.matches(":popover-open")) this.showPopover(this.#invoker ? { source: this.#invoker } as ShowPopoverOptions : undefined);
  }

  hide(): void {
    if (this.matches(":popover-open")) this.hidePopover();
  }

  toggle(): void {
    if (this.matches(":popover-open")) this.hide();
    else this.show();
  }

  readonly #toggled = (e: ToggleEvent): void => {
    if (e.newState !== "open") {
      this.dispatchEvent(new CustomEvent("ui-close", { bubbles: true }));
      return;
    }
    const sheet = wantsSheet(this);
    this.toggleAttribute("data-ui-sheet", sheet);
    if (!sheet && this.#invoker) placeBeside(this, this.#invoker);
    else {
      this.style.removeProperty("left");
      this.style.removeProperty("top");
    }
    this.querySelector<HTMLElement>(FOCUSABLE)?.focus();
    this.dispatchEvent(new CustomEvent("ui-open", { bubbles: true }));
  };
}

if (!customElements.get("ui-popover")) customElements.define("ui-popover", UiPopover);
