/**
 * <ui-locale-switch locales="en,vi">: the page's language, picked from a row of buttons (components.md
 * 1.9), for a shell's actions slot. Each button shows the language's code ("EN", "VI") and is named
 * in its own language, as the browser writes it ("English", "Deutsch"). Pressing one sets `lang` on
 * `<html>` (every component writes its texts again, keeping its state), keeps the choice in
 * localStorage (`storage-key`, default "ui-locale") and sends `ui-change` { locale }. On connect a
 * kept choice that is one of `locales` is applied.
 *
 * The texts of each language are the app's (`addMessages`, `loadLocale`): the framework ships English.
 */
import { el } from "../../dom/field-element.ts";
import { localeOf, localize } from "../../dom/i18n.ts";

export class UiLocaleSwitch extends HTMLElement {
  static readonly observedAttributes = ["locales"];
  #built = false;

  /** The languages offered, in order. */
  get locales(): string[] {
    return (this.getAttribute("locales") ?? "en").split(",").map((l) => l.trim()).filter(Boolean);
  }
  set locales(v: string[]) {
    this.setAttribute("locales", v.join(","));
  }

  get #key(): string {
    return this.getAttribute("storage-key") ?? "ui-locale";
  }

  connectedCallback(): void {
    if (!this.#built) {
      this.#built = true;
      this.classList.add("ui-locale-switch");
      this.setAttribute("role", "group");
      localize(this, "ui.locale.label", "aria-label");
      this.addEventListener("click", (e) => {
        const b = (e.target as Element).closest<HTMLButtonElement>("button[data-ui-locale]");
        if (b) this.pick(b.dataset["uiLocale"]!);
      });
    }
    let kept: string | null = null;
    try {
      kept = localStorage.getItem(this.#key);
    } catch {
      kept = null;
    }
    if (kept && this.locales.includes(kept) && kept !== document.documentElement.lang) document.documentElement.lang = kept;
    this.#draw();
  }

  attributeChangedCallback(): void {
    if (this.#built) this.#draw();
  }

  /** Makes `locale` the page's language (and keeps it). */
  pick(locale: string): void {
    if (document.documentElement.lang !== locale) document.documentElement.lang = locale;
    try {
      localStorage.setItem(this.#key, locale);
    } catch {
      // private mode: for this page only
    }
    this.#draw();
    this.dispatchEvent(new CustomEvent("ui-change", { bubbles: true, detail: { locale } }));
  }

  #draw(): void {
    const now = localeOf(this);
    const base = (l: string): string => l.toLowerCase().split("-")[0] ?? l;
    this.replaceChildren(
      ...this.locales.map((l) => {
        const b = el("button", { type: "button", class: "ui-button ui-locale-switch__button", "data-ui-locale": l, "data-ui-quiet": "" }, base(l).toUpperCase());
        b.lang = l;
        let name = l;
        try {
          name = new Intl.DisplayNames([l], { type: "language" }).of(l) ?? l;
        } catch {
          // an unknown tag: the code
        }
        b.setAttribute("aria-label", name);
        b.setAttribute("aria-pressed", String(base(now) === base(l) || now === l));
        return b;
      }),
    );
  }
}

if (!customElements.get("ui-locale-switch")) customElements.define("ui-locale-switch", UiLocaleSwitch);
