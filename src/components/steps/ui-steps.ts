/**
 * <ui-steps current="2" steps="Customer,Items,Delivery,Review"></ui-steps>: where a person is in a
 * flow of several steps, such as a wizard (components.md 1.8, 5).
 * - An ordered list: done steps show a tick, the current one is aria-current="step", later ones
 *   are plain. Each step's state is in its text for screen readers ("done", "current").
 * - `steps` is a comma list, or set the `steps` property to [{ label, hint?, error? }]; a step
 *   with `error` shows the error mark (a wizard step that failed validation).
 * - `clickable`: done steps become buttons that send `ui-step` { index } (go back, losing nothing).
 * - Across the top; on a narrow container a column.
 * `current` counts from 1; 0 means not started, steps + 1 means all done.
 */
import { el } from "../../dom/field-element.ts";
import { localeOf, t } from "../../dom/i18n.ts";

export interface UiStep {
  label: string;
  hint?: string;
  error?: boolean;
}

export class UiSteps extends HTMLElement {
  static readonly observedAttributes = ["current", "steps", "clickable"];
  #steps: UiStep[] | null = null;

  get steps(): UiStep[] {
    return this.#steps ?? (this.getAttribute("steps") ?? "").split(",").map((s) => s.trim()).filter(Boolean).map((label) => ({ label }));
  }
  set steps(v: UiStep[]) {
    this.#steps = v;
    this.attributeChangedCallback();
  }

  connectedCallback(): void {
    this.classList.add("ui-steps");
    this.attributeChangedCallback();
  }

  attributeChangedCallback(): void {
    if (!this.isConnected) return;
    const locale = localeOf(this);
    const current = Math.max(0, Math.floor(Number(this.getAttribute("current")) || 0));
    const clickable = this.hasAttribute("clickable");
    const list = el("ol", { class: "ui-steps__list" });
    this.steps.forEach((step, i) => {
      const n = i + 1;
      const state = step.error ? "error" : n < current ? "done" : n === current ? "current" : "todo";
      const mark = el("span", { class: "ui-steps__mark" }, state === "done" ? "✓" : state === "error" ? "!" : String(n));
      mark.setAttribute("aria-hidden", "true");
      const said = state === "todo" ? "" : t(locale, `ui.steps.${state}`);
      const text = el("span", { class: "ui-steps__text" }, el("span", { class: "ui-steps__label" }, step.label), said ? el("span", { class: "ui-visually-hidden" }, `(${said})`) : "");
      if (step.hint) text.append(el("span", { class: "ui-steps__hint" }, step.hint));
      const body = clickable && n < current ? el("button", { type: "button", class: "ui-steps__go" }, mark, text) : el("span", { class: "ui-steps__go" }, mark, text);
      body.addEventListener("click", () => {
        if (body.localName === "button") this.dispatchEvent(new CustomEvent("ui-step", { bubbles: true, detail: { index: n } }));
      });
      const li = el("li", { class: "ui-steps__step", "data-ui-state": state }, body);
      // The step a person is on stays "current" for assistive tech even when it shows an error.
      if (n === current) li.setAttribute("aria-current", "step");
      list.append(li);
    });
    this.replaceChildren(list);
  }
}

if (!customElements.get("ui-steps")) customElements.define("ui-steps", UiSteps);
