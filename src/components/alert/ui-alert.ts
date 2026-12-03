/**
 * <ui-alert tone="warning" heading="Payment overdue">…</ui-alert>: a message inside the page that
 * stays until it is dealt with (components.md 1.9); <ui-banner> is the same across the top of the
 * app (maintenance, a lost connection).
 * - Tones: info (default), success, warning, danger. The heading and text carry the meaning; the
 *   coloured edge and mark only repeat it.
 * - `live`: it was added because of something that just happened, so it is read out at once
 *   (role="alert" for danger and warning, "status" otherwise). Without it, it is part of the page.
 * - `dismissible`: a × hides it and sends `ui-dismiss`; the app decides whether it comes back.
 * - Children are the text and any actions (links, buttons).
 */
import { el } from "../../dom/field-element.ts";
import { localeOf, t } from "../../dom/i18n.ts";

const MARK: Record<string, string> = { info: "i", success: "✓", warning: "!", danger: "!" };

export class UiAlert extends HTMLElement {
  static readonly observedAttributes = ["tone", "heading", "live", "dismissible"];
  #mark: HTMLElement | null = null;
  #heading: HTMLElement | null = null;
  #close: HTMLButtonElement | null = null;

  connectedCallback(): void {
    if (!this.#mark) {
      this.classList.add("ui-alert");
      this.#mark = el("span", { class: "ui-alert__mark" });
      this.#mark.setAttribute("aria-hidden", "true");
      this.#heading = el("p", { class: "ui-alert__heading" });
      const body = el("div", { class: "ui-alert__body" }, this.#heading, el("div", { class: "ui-alert__text" }, ...this.childNodes));
      this.#close = el("button", { type: "button", class: "ui-button ui-alert__close", "data-ui-quiet": "", "data-ui-size": "small" }, "×");
      this.#close.addEventListener("click", () => {
        this.hidden = true;
        this.dispatchEvent(new CustomEvent("ui-dismiss", { bubbles: true }));
      });
      this.append(this.#mark, body, this.#close);
    }
    this.attributeChangedCallback();
  }

  attributeChangedCallback(): void {
    if (!this.#mark || !this.#heading || !this.#close) return;
    const tone = ["success", "warning", "danger"].includes(this.getAttribute("tone") ?? "") ? (this.getAttribute("tone") as string) : "info";
    this.dataset["uiTone"] = tone;
    this.#mark.textContent = MARK[tone] ?? "i";
    const heading = this.getAttribute("heading");
    this.#heading.textContent = heading ?? "";
    this.#heading.hidden = !heading;
    this.#close.hidden = !this.hasAttribute("dismissible");
    this.#close.setAttribute("aria-label", t(localeOf(this), "ui.alert.dismiss"));
    if (this.hasAttribute("live")) this.setAttribute("role", tone === "danger" || tone === "warning" ? "alert" : "status");
    else this.removeAttribute("role");
  }
}

export class UiBanner extends UiAlert {
  override connectedCallback(): void {
    super.connectedCallback();
    this.classList.add("ui-banner");
  }
}

if (!customElements.get("ui-alert")) customElements.define("ui-alert", UiAlert);
if (!customElements.get("ui-banner")) customElements.define("ui-banner", UiBanner);
