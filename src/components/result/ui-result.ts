/**
 * <ui-empty>, <ui-result>: a message in place of content (components.md 1.5).
 *
 *   <ui-empty heading="No orders yet" description="Orders you create show up here.">
 *     <button class="ui-button" data-ui-primary>New order</button>
 *   </ui-empty>
 *   <ui-result status="404"></ui-result>
 *
 * - ui-empty: a list or page with nothing in it yet; its children are the next steps (buttons, links).
 * - ui-result: the outcome of an action or a page that cannot be shown: `status` success, info,
 *   warning, error, 403, 404 or 500, each with a default heading and text the app may replace.
 * - The heading is an h2 (`level` changes it) so it sits in the page's outline; the mark beside it is
 *   decoration, the words carry the meaning.
 */
import { el } from "../../dom/field-element.ts";
import { localeOf, t } from "../../dom/i18n.ts";

export const UI_RESULT_STATUSES = ["success", "info", "warning", "error", "403", "404", "500"] as const;
type UiResultStatus = (typeof UI_RESULT_STATUSES)[number];

const MARK: Record<UiResultStatus | "empty", string> = { success: "✓", info: "i", warning: "!", error: "×", "403": "403", "404": "404", "500": "500", empty: "∅" };
const TONE: Record<UiResultStatus | "empty", string> = { success: "success", info: "primary", warning: "warning", error: "danger", "403": "warning", "404": "neutral", "500": "danger", empty: "neutral" };

class UiMessageElement extends HTMLElement {
  static readonly observedAttributes = ["heading", "description", "status", "level"];
  #heading: HTMLElement | null = null;
  #text: HTMLElement | null = null;
  #mark: HTMLElement | null = null;
  #actions: HTMLElement | null = null;

  protected get kind(): UiResultStatus | "empty" {
    return "empty";
  }

  connectedCallback(): void {
    if (!this.#actions) {
      this.classList.add("ui-result");
      this.#mark = el("span", { class: "ui-result__mark" });
      this.#mark.setAttribute("aria-hidden", "true");
      this.#text = el("p", { class: "ui-result__text" });
      this.#actions = el("div", { class: "ui-result__actions" }, ...this.childNodes);
      this.#actions.hidden = this.#actions.childElementCount === 0;
      this.append(this.#mark, el("h2"), this.#text, this.#actions);
    }
    this.attributeChangedCallback();
  }

  attributeChangedCallback(): void {
    if (!this.#mark || !this.#text) return;
    const locale = localeOf(this);
    const kind = this.kind;
    const level = Math.min(6, Math.max(1, Number(this.getAttribute("level")) || 2));
    const heading = el(`h${level}` as "h2", { class: "ui-result__heading" }, this.getAttribute("heading") ?? t(locale, `ui.result.${kind}`));
    (this.#heading ?? this.#mark.nextElementSibling)?.replaceWith(heading);
    this.#heading = heading;
    const text = this.getAttribute("description") ?? t(locale, `ui.result.${kind}.text`);
    this.#text.textContent = text === `ui.result.${kind}.text` ? "" : text;
    this.#text.hidden = this.#text.textContent === "";
    this.#mark.textContent = MARK[kind];
    this.dataset["uiTone"] = TONE[kind];
    this.dataset["uiStatus"] = kind;
  }
}

export class UiEmpty extends UiMessageElement {}

export class UiResult extends UiMessageElement {
  protected override get kind(): UiResultStatus {
    const s = this.getAttribute("status") ?? "info";
    return (UI_RESULT_STATUSES as readonly string[]).includes(s) ? (s as UiResultStatus) : "info";
  }
}

if (!customElements.get("ui-empty")) customElements.define("ui-empty", UiEmpty);
if (!customElements.get("ui-result")) customElements.define("ui-result", UiResult);
