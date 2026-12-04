/**
 * <ui-toolbar label="Text"> (components.md 1.8, coverage.md): a row of controls that is one tab stop
 * (WAI-ARIA toolbar): Left/Right (Up/Down with `orientation="vertical"`), Home and End move between
 * them; Tab leaves. Text fields inside keep their arrow keys.
 *
 *   <ui-toolbar label="Text">
 *     <button class="ui-button" data-ui-toggle aria-pressed="false">Bold</button>
 *     <span class="ui-split-button" role="group" aria-label="Save">
 *       <button class="ui-button">Save</button>
 *       <button class="ui-button" data-ui-menu="save" aria-label="More ways to save">▾</button>
 *     </span>
 *     <button class="ui-button" data-ui-menu="view">View</button>
 *   </ui-toolbar>
 *   toolbar.menus = { save: [{ name: "copy", label: "Save a copy" }], view: [...] };
 *
 * - `data-ui-toggle`: a toggle button (`aria-pressed` flips on click; `ui-change` { button, pressed }).
 * - `data-ui-menu="name"`: opens the `ui-menu` of `menus[name]` (click, Enter, Space, Down arrow);
 *   the pick comes as `ui-pick` { menu, item }. A row of such buttons is a menu bar; a button and its
 *   menu button in `.ui-split-button` is a split button.
 * - Disabled controls are skipped (a native disabled control cannot take focus).
 * - Wraps on a narrow box; every control stays a touch target.
 */
import { openMenu, type UiMenuItem } from "../menu/ui-menu.ts";

const ITEMS = "button, a[href], input, select, textarea, [role='button'], [tabindex]";
const TYPING = new Set(["text", "search", "email", "url", "tel", "number", "password"]);

export class UiToolbar extends HTMLElement {
  static readonly observedAttributes = ["label", "orientation"];
  /** Menus by name, for buttons with `data-ui-menu`. */
  menus: Record<string, readonly UiMenuItem[]> = {};
  #wired = false;

  connectedCallback(): void {
    this.classList.add("ui-toolbar");
    this.setAttribute("role", "toolbar");
    this.attributeChangedCallback();
    if (!this.#wired) {
      this.#wired = true;
      this.addEventListener("keydown", (e) => this.#key(e));
      this.addEventListener("click", (e) => this.#click(e));
      this.addEventListener("focusin", (e) => this.#roam(e.target as HTMLElement));
    }
    queueMicrotask(() => this.#settle());
  }

  attributeChangedCallback(): void {
    const label = this.getAttribute("label");
    if (label) this.setAttribute("aria-label", label);
    this.setAttribute("aria-orientation", this.getAttribute("orientation") === "vertical" ? "vertical" : "horizontal");
  }

  /** The controls, in order, that can be reached (shown, not inside a closed part). */
  #items(): HTMLElement[] {
    return [...this.querySelectorAll<HTMLElement>(ITEMS)].filter((x) => !(x as HTMLButtonElement).disabled && !x.closest("[hidden], [inert]") && x.offsetParent !== null);
  }

  /** One tab stop: the first enabled control, unless one already is. */
  #settle(): void {
    const items = this.#items();
    for (const b of this.querySelectorAll<HTMLElement>("[data-ui-menu]")) b.setAttribute("aria-haspopup", "menu");
    const current = items.find((x) => x.tabIndex === 0 && x.dataset["uiRoving"] === "on");
    this.#roam(current ?? items[0]);
  }

  #roam(to: HTMLElement | undefined): void {
    if (!to || !this.contains(to)) return;
    for (const x of this.querySelectorAll<HTMLElement>(ITEMS)) {
      x.tabIndex = x === to ? 0 : -1;
      x.dataset["uiRoving"] = x === to ? "on" : "";
    }
  }

  #key(e: KeyboardEvent): void {
    const target = e.target as HTMLElement;
    const items = this.#items();
    const i = items.indexOf(target);
    if (i < 0) return;
    const vertical = this.getAttribute("aria-orientation") === "vertical";
    const typing = (target instanceof HTMLInputElement && TYPING.has(target.type)) || target instanceof HTMLTextAreaElement;
    if (target.dataset["uiMenu"] !== undefined && e.key === (vertical ? "ArrowRight" : "ArrowDown")) {
      e.preventDefault();
      this.#open(target);
      return;
    }
    const rtl = getComputedStyle(this).direction === "rtl";
    const next = vertical ? "ArrowDown" : rtl ? "ArrowLeft" : "ArrowRight";
    const prev = vertical ? "ArrowUp" : rtl ? "ArrowRight" : "ArrowLeft";
    let to = -1;
    if (e.key === next && !typing) to = (i + 1) % items.length;
    else if (e.key === prev && !typing) to = (i - 1 + items.length) % items.length;
    else if (e.key === "Home" && !typing) to = 0;
    else if (e.key === "End" && !typing) to = items.length - 1;
    if (to < 0) return;
    e.preventDefault();
    this.#roam(items[to]);
    items[to]!.focus();
  }

  #click(e: Event): void {
    const b = (e.target as HTMLElement).closest<HTMLElement>("button, [role='button']");
    if (!b || !this.contains(b) || (b as HTMLButtonElement).disabled) return;
    this.#roam(b);
    if (b.dataset["uiToggle"] !== undefined) {
      const pressed = b.getAttribute("aria-pressed") !== "true";
      b.setAttribute("aria-pressed", String(pressed));
      this.dispatchEvent(new CustomEvent("ui-change", { detail: { button: b, pressed }, bubbles: true }));
    }
    if (b.dataset["uiMenu"] !== undefined) this.#open(b);
  }

  #open(b: HTMLElement): void {
    const name = b.dataset["uiMenu"]!;
    const items = this.menus[name];
    if (!items?.length) return;
    openMenu({
      anchor: b,
      items,
      label: b.getAttribute("aria-label") ?? b.textContent?.trim() ?? name,
      onPick: (item) => void this.dispatchEvent(new CustomEvent("ui-pick", { detail: { menu: name, item }, bubbles: true })),
      onClose: () => b.setAttribute("aria-expanded", "false"),
    });
  }
}

if (!customElements.get("ui-toolbar")) customElements.define("ui-toolbar", UiToolbar);
