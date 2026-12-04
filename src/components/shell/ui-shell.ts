/**
 * <ui-shell>: the app frame (components.md 1.8, architecture.md 8.4): a header across the top, the
 * navigation at the side, the screen in the middle.
 *
 *   <ui-shell>
 *     <span data-ui-slot="brand">Northwind</span>
 *     <ui-nav-menu data-ui-slot="nav"></ui-nav-menu>
 *     <div data-ui-slot="actions">…search, account…</div>
 *     <ui-bottom-nav data-ui-slot="bottom"></ui-bottom-nav>   <!-- optional: shown on narrow screens -->
 *     …the screen (every other child)…
 *   </ui-shell>
 *
 * It follows the window, not a container (it is the page):
 * - lg and up (≥ 1024 px): the full sidebar; the menu button folds it to an icon rail, remembered
 *   on this device.
 * - md (768–1023): the icon rail; the menu button opens the full sidebar over the screen.
 * - xs, sm (< 768): no sidebar; the menu button slides it in as a drawer.
 * `nav="drawer"` (or "rail", "full") keeps one of these at every width, for screens that always give
 * the content the whole width (a till, a kiosk); "auto", the default, follows the window.
 * Over the screen (rail opened, drawer) Escape, the backdrop or following a link closes it, and focus
 * goes back to the menu button. A "Skip to content" link comes first for keyboard users; the
 * header is the banner landmark, the screen is `main`.
 */
import { el, uid } from "../../dom/field-element.ts";
import { localeOf, t } from "../../dom/i18n.ts";
import { uiCommands } from "../../dom/command.ts";

type Mode = "full" | "rail" | "drawer";
const SMALL = "(max-width: 47.99rem)";
const MEDIUM = "(max-width: 63.99rem)";
const KEY = "ui-shell:folded";

export class UiShell extends HTMLElement {
  /** Commands it answers to (`command="--toggle-nav"`, architecture.md 4.5). */
  static readonly commands = ["toggle-nav", "close-nav"];
  static readonly observedAttributes = ["nav"];
  #nav: HTMLElement | null = null;
  #toggle: HTMLButtonElement | null = null;
  #main: HTMLElement | null = null;
  #queries: MediaQueryList[] = [];
  #folded = false;

  get mode(): Mode {
    return (this.dataset["uiMode"] as Mode | undefined) ?? "full";
  }

  /** Whether the sidebar is shown over the screen (rail opened, or the drawer). */
  get open(): boolean {
    return this.hasAttribute("data-ui-open");
  }

  /** The mode asked for by `nav`, or null to follow the window. */
  get #forced(): Mode | null {
    const n = this.getAttribute("nav");
    return n === "drawer" || n === "rail" || n === "full" ? n : null;
  }

  attributeChangedCallback(): void {
    if (this.#nav && this.isConnected) this.#layout();
  }

  connectedCallback(): void {
    if (!this.#nav) this.#build();
    this.#queries = [matchMedia(SMALL), matchMedia(MEDIUM)];
    for (const q of this.#queries) q.addEventListener("change", this.#layout);
    document.addEventListener("keydown", this.#escape);
    this.#layout();
  }

  disconnectedCallback(): void {
    for (const q of this.#queries) q.removeEventListener("change", this.#layout);
    document.removeEventListener("keydown", this.#escape);
  }

  #build(): void {
    this.classList.add("ui-shell");
    uiCommands(this, { "toggle-nav": () => this.#flip(), "close-nav": () => this.close() });
    const locale = localeOf(this);
    const slot = (name: string): HTMLElement[] => [...this.children].filter((c): c is HTMLElement => c instanceof HTMLElement && c.dataset["uiSlot"] === name);
    const brand = slot("brand");
    const navContent = slot("nav");
    const actions = slot("actions");
    const bottom = slot("bottom");
    const rest = [...this.childNodes].filter((n) => !(n instanceof HTMLElement && n.dataset["uiSlot"]));

    this.#main = el("main", { class: "ui-shell__main", id: uid("ui-shell-main"), tabIndex: -1 }, ...rest);
    this.#nav = el("div", { class: "ui-shell__nav", id: uid("ui-shell-nav") }, ...navContent);
    this.#toggle = el("button", { type: "button", class: "ui-button ui-shell__toggle", "data-ui-quiet": "" }, el("span", { class: "ui-shell__burger" }));
    this.#toggle.setAttribute("aria-label", t(locale, "ui.shell.menu"));
    this.#toggle.setAttribute("aria-controls", this.#nav.id);
    this.#toggle.addEventListener("click", () => this.#flip());
    const skip = el("a", { class: "ui-shell__skip", href: `#${this.#main.id}` }, t(locale, "ui.shell.skip"));
    skip.addEventListener("click", (e) => {
      e.preventDefault();
      this.#main?.focus();
    });
    const header = el("header", { class: "ui-shell__header" }, this.#toggle, el("div", { class: "ui-shell__brand" }, ...brand), el("div", { class: "ui-shell__actions" }, ...actions));
    const backdrop = el("div", { class: "ui-shell__backdrop" });
    backdrop.addEventListener("click", () => this.close());
    this.addEventListener("ui-navigate", () => this.close());
    // A group opened in the rail needs the room of the full sidebar.
    this.addEventListener("ui-nav-group", () => {
      if (this.mode === "rail" && !this.open) this.#show(true);
    });
    this.replaceChildren(skip, header, this.#nav, backdrop, this.#main, ...bottom);
    try {
      this.#folded = localStorage.getItem(KEY) === "1";
    } catch {
      this.#folded = false;
    }
  }

  readonly #layout = (): void => {
    const small = matchMedia(SMALL).matches;
    const medium = matchMedia(MEDIUM).matches;
    const mode: Mode = this.#forced ?? (small ? "drawer" : medium || this.#folded ? "rail" : "full");
    this.dataset["uiMode"] = mode;
    this.#show(false, false);
  };

  #flip(): void {
    if (this.#forced || this.mode === "drawer" || matchMedia(MEDIUM).matches) {
      this.#show(!this.open);
      return;
    }
    // Wide: fold to a rail or unfold, and remember it.
    this.#folded = !this.#folded;
    try {
      localStorage.setItem(KEY, this.#folded ? "1" : "0");
    } catch {
      // Storage may be off; the choice then lasts for this page only.
    }
    this.#layout();
  }

  /** Closes the sidebar shown over the screen. */
  close(): void {
    if (this.open) this.#show(false);
  }

  #show(open: boolean, moveFocus = true): void {
    const nav = this.#nav as HTMLElement;
    const toggle = this.#toggle as HTMLButtonElement;
    const was = this.open;
    this.toggleAttribute("data-ui-open", open);
    const mode = this.mode;
    // The drawer is out of reach (and out of the tab order) while closed.
    nav.inert = mode === "drawer" && !open;
    toggle.setAttribute("aria-expanded", String(mode === "full" || open));
    for (const menu of nav.querySelectorAll("ui-nav-menu")) menu.toggleAttribute("rail", mode === "rail" && !open);
    if (!moveFocus || open === was) return;
    if (open) nav.querySelector<HTMLElement>("[aria-current], a, button")?.focus();
    else if (nav.contains(document.activeElement)) toggle.focus();
  }

  readonly #escape = (e: KeyboardEvent): void => {
    if (e.key === "Escape" && this.open) {
      e.preventDefault();
      this.close();
    }
  };
}

if (!customElements.get("ui-shell")) customElements.define("ui-shell", UiShell);
