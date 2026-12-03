/**
 * <ui-avatar name="Ann Lee" src="/photos/ann.jpg" size="small|medium|large">: a person or account
 * (components.md 1.4). The picture when there is one and it loads; otherwise the initials on a colour
 * that stays the same for the same name. It is an image named by `name` (role="img"); add
 * `decorative` when the name is already written next to it, so it is not read twice.
 */
import { localeOf } from "../../dom/i18n.ts";
import { colourIndex, initials } from "./initials.ts";

const TONES = ["primary", "success", "warning", "neutral"] as const;

export class UiAvatar extends HTMLElement {
  static readonly observedAttributes = ["name", "src", "size", "decorative"];

  connectedCallback(): void {
    this.classList.add("ui-avatar");
    this.attributeChangedCallback();
  }

  attributeChangedCallback(): void {
    if (!this.isConnected) return;
    const name = this.getAttribute("name") ?? "";
    const src = this.getAttribute("src");
    const size = this.getAttribute("size");
    this.dataset["uiSize"] = size === "small" || size === "large" ? size : "medium";
    this.dataset["uiTone"] = TONES[colourIndex(name, TONES.length)];
    if (this.hasAttribute("decorative")) {
      this.removeAttribute("role");
      this.removeAttribute("aria-label");
      this.setAttribute("aria-hidden", "true");
    } else {
      this.setAttribute("role", "img");
      this.setAttribute("aria-label", name);
      this.removeAttribute("aria-hidden");
    }
    const text = document.createElement("span");
    text.className = "ui-avatar__initials";
    text.textContent = initials(name, localeOf(this));
    text.setAttribute("aria-hidden", "true");
    if (!src) return void this.replaceChildren(text);
    const img = document.createElement("img");
    img.className = "ui-avatar__img";
    img.alt = "";
    img.decoding = "async";
    img.loading = "lazy";
    img.addEventListener("error", () => img.replaceWith(text), { once: true });
    img.src = src;
    this.replaceChildren(img);
  }
}

if (!customElements.get("ui-avatar")) customElements.define("ui-avatar", UiAvatar);
