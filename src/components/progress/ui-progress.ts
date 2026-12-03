/**
 * <ui-progress value="40" label="Uploading"></ui-progress>: how far a task has got
 * (components.md 1.5). A bar by default, a ring with `shape="ring"`; without `value` it is
 * indeterminate (moving, or still when the person asked for reduced motion).
 * - `value` and `max` (100) set the share; the percentage shows next to the bar and is read out
 *   (`aria-valuetext`), as is `label`, the task's name.
 * - `tone="success" | "warning" | "danger"` colours it (a failed upload); the text should say so too.
 */
import { uid } from "../../dom/field-element.ts";
import { localeOf } from "../../dom/i18n.ts";

export class UiProgress extends HTMLElement {
  static readonly observedAttributes = ["value", "max", "label", "shape", "tone"];
  #track: HTMLElement | null = null;
  #text: HTMLElement | null = null;
  #name: HTMLElement | null = null;

  get value(): number | null {
    const v = this.getAttribute("value");
    return v === null || v === "" || Number.isNaN(Number(v)) ? null : Number(v);
  }
  set value(v: number | null) {
    if (v === null) this.removeAttribute("value");
    else this.setAttribute("value", String(v));
  }

  connectedCallback(): void {
    if (!this.#track) {
      this.classList.add("ui-progress");
      this.setAttribute("role", "progressbar");
      this.#name = document.createElement("span");
      this.#name.className = "ui-progress__label";
      this.#name.id = uid("ui-progress");
      this.#track = document.createElement("span");
      this.#track.className = "ui-progress__track";
      this.#track.append(document.createElement("span"));
      this.#track.firstElementChild!.className = "ui-progress__fill";
      this.#text = document.createElement("span");
      this.#text.className = "ui-progress__value";
      this.#text.setAttribute("aria-hidden", "true");
      this.append(this.#name, this.#track, this.#text);
      this.setAttribute("aria-labelledby", this.#name.id);
    }
    this.attributeChangedCallback();
  }

  attributeChangedCallback(): void {
    if (!this.#track || !this.#text || !this.#name) return;
    const max = Number(this.getAttribute("max")) > 0 ? Number(this.getAttribute("max")) : 100;
    const value = this.value;
    const share = value === null ? null : Math.min(1, Math.max(0, value / max));
    this.#name.textContent = this.getAttribute("label") ?? "";
    this.#name.hidden = !this.#name.textContent;
    this.dataset["uiShape"] = this.getAttribute("shape") === "ring" ? "ring" : "bar";
    const tone = this.getAttribute("tone");
    if (tone === "success" || tone === "warning" || tone === "danger") this.dataset["uiTone"] = tone;
    else delete this.dataset["uiTone"];
    if (share === null) {
      this.removeAttribute("aria-valuenow");
      this.removeAttribute("aria-valuetext");
      this.#text.textContent = "";
      this.style.removeProperty("--_share");
      return;
    }
    const percent = new Intl.NumberFormat(localeOf(this), { style: "percent", maximumFractionDigits: 0 }).format(share);
    this.setAttribute("aria-valuemin", "0");
    this.setAttribute("aria-valuemax", String(max));
    this.setAttribute("aria-valuenow", String(value));
    this.setAttribute("aria-valuetext", percent);
    this.#text.textContent = percent;
    this.style.setProperty("--_share", String(share));
  }
}

if (!customElements.get("ui-progress")) customElements.define("ui-progress", UiProgress);
