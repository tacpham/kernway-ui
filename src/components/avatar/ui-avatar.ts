/**
 * <ui-avatar name="Ann Lee" src="/photos/ann.jpg" size="small|medium|large">: a person or account
 * (components.md 1.4). The picture when there is one and it loads; otherwise the initials on a colour
 * that stays the same for the same name. It is an image named by `name` (role="img"); add
 * `decorative` when the name is already written next to it, so it is not read twice.
 */
import { localeOf, t } from "../../dom/i18n.ts";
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

/**
 * <ui-avatar-group max="3" label="Assigned to">: avatars overlapped, the ones past `max` counted in a
 * last "+2" circle whose tooltip and label name them. One image for screen readers: "Assigned to: Ann
 * Lee, Ben Ito and 2 more" (the avatars inside are decorative). `size` is passed to the avatars.
 */
export class UiAvatarGroup extends HTMLElement {
  static readonly observedAttributes = ["max", "label", "size", "lang"];
  #observer = new MutationObserver(() => this.#draw());

  connectedCallback(): void {
    this.classList.add("ui-avatar-group");
    this.setAttribute("role", "img");
    this.#draw();
    this.#observer.observe(this, { childList: true });
  }

  disconnectedCallback(): void {
    this.#observer.disconnect();
  }

  attributeChangedCallback(): void {
    if (this.isConnected) this.#draw();
  }

  #draw(): void {
    this.#observer.disconnect();
    const locale = localeOf(this);
    const avatars = [...this.children].filter((c): c is UiAvatar => c instanceof UiAvatar);
    const max = Math.max(1, Number(this.getAttribute("max")) || 4);
    const size = this.getAttribute("size");
    const shown = avatars.length > max ? max - 1 : avatars.length;
    avatars.forEach((a, i) => {
      a.setAttribute("decorative", "");
      if (size) a.setAttribute("size", size);
      a.hidden = i >= shown;
    });
    this.querySelector(":scope > .ui-avatar-group__more")?.remove();
    const names = avatars.map((a) => a.getAttribute("name") ?? "");
    const rest = names.slice(shown);
    if (rest.length) {
      const more = document.createElement("span");
      more.className = "ui-avatar ui-avatar-group__more";
      more.dataset["uiSize"] = size === "small" || size === "large" ? size : "medium";
      more.dataset["uiTone"] = "neutral";
      more.textContent = `+${rest.length}`;
      more.title = new Intl.ListFormat(locale, { type: "conjunction" }).format(rest);
      more.setAttribute("aria-hidden", "true");
      this.append(more);
    }
    const list = rest.length ? t(locale, "ui.avatar.andMore", { names: names.slice(0, shown).join(", "), count: rest.length }) : new Intl.ListFormat(locale, { type: "conjunction" }).format(names);
    const label = this.getAttribute("label");
    this.setAttribute("aria-label", label ? `${label}: ${list}` : list);
    if (this.isConnected) this.#observer.observe(this, { childList: true });
  }
}

if (!customElements.get("ui-avatar")) customElements.define("ui-avatar", UiAvatar);
if (!customElements.get("ui-avatar-group")) customElements.define("ui-avatar-group", UiAvatarGroup);
