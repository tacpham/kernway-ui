/**
 * <ui-speed-dial label="New" icon="+"> (coverage.md): a floating action button at the end corner of
 * the window (or `placement="inline"` where it stands). Alone it is one action (`ui-click`); with
 * `actions` it opens them in a column above it (a menu button: `aria-expanded`, the actions are
 * buttons with their names; Escape or a click outside closes, focus goes back), and the pick comes as
 * `ui-pick` { action }.
 *
 *   dial.actions = [{ name: "order", label: "New order", icon: "🧾" }, { name: "customer", label: "New customer", icon: "👤" }];
 *
 * <ui-back-to-top>: a button that appears once the page (or the nearest scrolling box, `for` an id)
 * has scrolled a window's height down, and goes back to the top (smoothly unless reduced motion),
 * moving focus to the top of the content.
 */
import { el } from "../../dom/field-element.ts";
import { localeOf, t } from "../../dom/i18n.ts";

export interface UiDialAction {
  name: string;
  label: string;
  icon?: string;
}

export class UiSpeedDial extends HTMLElement {
  static readonly observedAttributes = ["label", "icon", "lang"];
  #actions: UiDialAction[] = [];
  #main!: HTMLButtonElement;
  #list!: HTMLElement;
  readonly #outside = (e: Event): void => {
    if (!this.contains(e.target as Node)) this.close();
  };
  readonly #escape = (e: KeyboardEvent): void => {
    if (e.key === "Escape" && this.open) {
      e.preventDefault();
      this.close();
      this.#main.focus();
    }
  };

  get actions(): UiDialAction[] {
    return this.#actions;
  }
  set actions(list: UiDialAction[]) {
    this.#actions = [...list];
    if (this.#main) this.#draw();
  }

  get open(): boolean {
    return this.hasAttribute("data-ui-open");
  }

  connectedCallback(): void {
    if (!this.#main) {
      this.classList.add("ui-speed-dial");
      this.#main = el("button", { type: "button", class: "ui-button ui-speed-dial__main", "data-ui-primary": "" });
      this.#list = el("ul", { class: "ui-speed-dial__actions" });
      this.#main.addEventListener("click", () => {
        if (!this.#actions.length) return void this.dispatchEvent(new CustomEvent("ui-click", { bubbles: true }));
        if (this.open) this.close();
        else this.show();
      });
      this.#list.addEventListener("click", (e) => {
        const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button[data-ui-action]");
        const action = this.#actions.find((a) => a.name === b?.dataset["uiAction"]);
        if (!action) return;
        this.close();
        this.#main.focus();
        this.dispatchEvent(new CustomEvent("ui-pick", { detail: { action }, bubbles: true }));
      });
      this.#list.addEventListener("keydown", (e) => {
        const items = [...this.#list.querySelectorAll<HTMLButtonElement>("button")];
        const i = items.indexOf(e.target as HTMLButtonElement);
        const to = { ArrowUp: i + 1, ArrowDown: i - 1 }[e.key];
        if (to === undefined) return;
        e.preventDefault();
        if (to < 0) this.#main.focus();
        else items[Math.min(to, items.length - 1)]?.focus();
      });
      this.#main.addEventListener("keydown", (e) => {
        if (e.key === "ArrowUp" && this.#actions.length) {
          e.preventDefault();
          this.show();
        }
      });
      this.append(this.#list, this.#main);
    }
    this.#draw();
    document.addEventListener("keydown", this.#escape);
  }

  disconnectedCallback(): void {
    document.removeEventListener("keydown", this.#escape);
    document.removeEventListener("pointerdown", this.#outside, true);
  }

  attributeChangedCallback(): void {
    if (this.#main) this.#draw();
  }

  show(): void {
    if (!this.#actions.length) return;
    this.setAttribute("data-ui-open", "");
    this.#main.setAttribute("aria-expanded", "true");
    this.#list.hidden = false;
    this.#list.querySelector<HTMLButtonElement>("button")?.focus();
    document.addEventListener("pointerdown", this.#outside, true);
  }

  close(): void {
    this.removeAttribute("data-ui-open");
    this.#main.setAttribute("aria-expanded", "false");
    this.#list.hidden = true;
    document.removeEventListener("pointerdown", this.#outside, true);
  }

  #draw(): void {
    const label = this.getAttribute("label") || t(localeOf(this), "ui.dial.label");
    this.#main.replaceChildren(el("span", { class: "ui-speed-dial__icon" }, this.getAttribute("icon") || "+"));
    this.#main.setAttribute("aria-label", label);
    this.#main.title = label;
    if (this.#actions.length) {
      this.#main.setAttribute("aria-haspopup", "true");
      this.#main.setAttribute("aria-controls", (this.#list.id ||= `ui-dial-${Math.random().toString(36).slice(2, 8)}`));
      this.#main.setAttribute("aria-expanded", String(this.open));
    } else for (const a of ["aria-haspopup", "aria-controls", "aria-expanded"]) this.#main.removeAttribute(a);
    // Nearest the button first: the list is drawn bottom-up.
    this.#list.replaceChildren(
      ...this.#actions.map((a) => el("li", {}, el("span", { class: "ui-speed-dial__label", ariaHidden: "true" }, a.label), el("button", { type: "button", class: "ui-button ui-speed-dial__action", "data-ui-action": a.name, title: a.label, ariaLabel: a.label }, a.icon ?? a.label.slice(0, 1)))),
    );
    this.#list.hidden = !this.open;
  }
}

export class UiBackToTop extends HTMLElement {
  static readonly observedAttributes = ["for", "lang"];
  #button!: HTMLButtonElement;
  #box: HTMLElement | Window = window;
  readonly #check = (): void => {
    const y = this.#box instanceof Window ? scrollY : this.#box.scrollTop;
    const h = this.#box instanceof Window ? innerHeight : this.#box.clientHeight;
    this.hidden = y < h;
  };

  connectedCallback(): void {
    if (!this.#button) {
      this.classList.add("ui-back-to-top");
      this.#button = el("button", { type: "button", class: "ui-button" }, "↑");
      this.#button.addEventListener("click", () => this.#top());
      this.append(this.#button);
    }
    this.attributeChangedCallback();
  }

  disconnectedCallback(): void {
    this.#box.removeEventListener("scroll", this.#check);
  }

  attributeChangedCallback(): void {
    if (!this.#button) return;
    const label = t(localeOf(this), "ui.dial.top");
    this.#button.setAttribute("aria-label", label);
    this.#button.title = label;
    this.#box.removeEventListener("scroll", this.#check);
    const id = this.getAttribute("for");
    this.#box = (id && document.getElementById(id)) || window;
    this.#box.addEventListener("scroll", this.#check, { passive: true });
    this.#check();
  }

  #top(): void {
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.#box.scrollTo({ top: 0, behavior: still ? "instant" : "smooth" });
    // Focus to the start of the content, so the keyboard is where the eyes are.
    const start = (this.#box instanceof Window ? document.querySelector<HTMLElement>("main, [role=main]") ?? document.body : this.#box) as HTMLElement;
    if (!start.hasAttribute("tabindex")) start.setAttribute("tabindex", "-1");
    start.focus({ preventScroll: true });
  }
}

if (!customElements.get("ui-speed-dial")) customElements.define("ui-speed-dial", UiSpeedDial);
if (!customElements.get("ui-back-to-top")) customElements.define("ui-back-to-top", UiBackToTop);
