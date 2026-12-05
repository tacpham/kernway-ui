/**
 * <ui-menu>: a list of actions in a popover (WAI-ARIA menu pattern), opened from a `⋯` button, a
 * toolbar button or a right click (components.md 1.9, 2.6).
 *
 *   openMenu({ anchor: button, items, onPick: (item) => run(item.name) });
 *   openMenu({ at: { x, y }, anchor: row, items, onPick });   // right click: at the pointer
 *
 * - Top layer (`popover="auto"`): no overflow clips it; a click outside or Escape closes it, and focus
 *   goes back to `anchor`.
 * - Arrows / Home / End move, Enter or Space picks, a letter jumps to the next item starting with it,
 *   Tab closes.
 * - `checked` items are `menuitemcheckbox`: picking one keeps the menu open when `onPick` returns
 *   "keep" (a column list), so several can be toggled in a row.
 * - Below `anchor` (above when there is no room), its inline-start edge on the anchor's; on a narrow
 *   screen a bottom sheet.
 */
import { wantsSheet } from "../../dom/popup.ts";
import { el, uid } from "../../dom/field-element.ts";

export interface UiMenuItem {
  name?: string;
  label?: string;
  type?: "separator";
  danger?: boolean;
  disabled?: boolean;
  /** A toggle (menuitemcheckbox) when set; with `radio`, one of a group (menuitemradio). */
  checked?: boolean;
  radio?: boolean;
}

export interface UiMenuOptions {
  /** Where focus returns on close; the menu is placed by it unless `at` is given. */
  anchor: HTMLElement;
  at?: { x: number; y: number };
  items: readonly UiMenuItem[];
  /** The menu's accessible name. */
  label?: string;
  /** "keep" leaves the menu open (toggles); anything else closes it. */
  onPick: (item: UiMenuItem, index: number) => void | "keep";
  onClose?: () => void;
}

export class UiMenu extends HTMLElement {
  readonly #id = uid("ui-menu");
  #opts: UiMenuOptions | null = null;
  #typed = "";
  #typedAt = 0;

  connectedCallback(): void {
    this.classList.add("ui-surface", "ui-menu");
    this.setAttribute("popover", "auto");
    this.setAttribute("role", "menu");
    this.id ||= this.#id;
    this.addEventListener("keydown", (e) => this.#key(e));
    this.addEventListener("click", (e) => {
      const item = (e.target as HTMLElement).closest<HTMLElement>("[data-index]");
      if (item) this.#pick(Number(item.dataset["index"]));
    });
    this.addEventListener("toggle", (e) => {
      if ((e as ToggleEvent).newState === "closed") this.#closed();
    });
  }

  /** Opens with `opts`; the first enabled item (or the checked one) takes focus. */
  show(opts: UiMenuOptions): void {
    this.#opts = opts;
    if (opts.label) this.setAttribute("aria-label", opts.label);
    this.#draw();
    if (!this.matches(":popover-open")) this.showPopover();
    opts.anchor.setAttribute("aria-expanded", "true");
    this.#place();
    this.#items()[0]?.focus();
  }

  close(): void {
    if (this.matches(":popover-open")) this.hidePopover();
  }

  /** Redraws the items (a toggle changed) and keeps focus on the same one. */
  update(items: readonly UiMenuItem[]): void {
    if (!this.#opts) return;
    const at = this.#items().indexOf(document.activeElement as HTMLElement);
    this.#opts = { ...this.#opts, items };
    this.#draw();
    this.#items()[Math.max(0, at)]?.focus();
  }

  #draw(): void {
    const items = this.#opts?.items ?? [];
    this.replaceChildren(
      ...items.map((item, i) => {
        if (item.type === "separator") {
          const hr = el("div", { class: "ui-menu__separator" });
          hr.setAttribute("role", "separator");
          return hr;
        }
        const b = el("button", { type: "button", class: "ui-list-item ui-menu__item" });
        b.tabIndex = -1;
        b.dataset["index"] = String(i);
        b.setAttribute("role", item.checked === undefined ? "menuitem" : item.radio ? "menuitemradio" : "menuitemcheckbox");
        if (item.checked !== undefined) b.setAttribute("aria-checked", String(item.checked));
        if (item.disabled) b.setAttribute("aria-disabled", "true");
        if (item.danger) b.dataset["uiDanger"] = "";
        const mark = el("span", { class: "ui-menu__mark" });
        mark.setAttribute("aria-hidden", "true");
        b.append(mark, el("span", {}, item.label ?? item.name ?? ""));
        return b;
      }),
    );
  }

  #items(): HTMLElement[] {
    return [...this.querySelectorAll<HTMLElement>(".ui-menu__item:not([aria-disabled='true'])")];
  }

  #pick(index: number): void {
    const opts = this.#opts;
    const item = opts?.items[index];
    if (!opts || !item || item.disabled || item.type === "separator") return;
    const keep = opts.onPick(item, index) === "keep";
    if (!keep) this.close();
  }

  /** The anchor of the menu just closed, and when: a click on it then must not open it again. */
  lastClosed: { anchor: HTMLElement; at: number } | null = null;

  #closed(): void {
    const opts = this.#opts;
    this.#opts = null;
    if (!opts) return;
    this.lastClosed = { anchor: opts.anchor, at: performance.now() };
    opts.anchor.setAttribute("aria-expanded", "false");
    // Back to where the person was, unless they clicked elsewhere on purpose.
    if (!document.activeElement || document.activeElement === document.body || this.contains(document.activeElement)) opts.anchor.focus();
    opts.onClose?.();
  }

  #key(e: KeyboardEvent): void {
    const items = this.#items();
    const at = items.indexOf(document.activeElement as HTMLElement);
    const go = (i: number): void => items[(i + items.length) % items.length]?.focus();
    switch (e.key) {
      case "ArrowDown": go(at + 1); break;
      case "ArrowUp": go(at - 1); break;
      case "Home": go(0); break;
      case "End": go(items.length - 1); break;
      case "Tab": this.close(); return;
      case "Enter":
      case " ": {
        const b = items[at];
        if (b) this.#pick(Number(b.dataset["index"]));
        break;
      }
      default: {
        if (e.key.length !== 1 || e.ctrlKey || e.metaKey || e.altKey) return;
        // Type-ahead: letters typed within 0.6 s add up to a prefix.
        const now = Date.now();
        this.#typed = (now - this.#typedAt < 600 ? this.#typed : "") + e.key.toLowerCase();
        this.#typedAt = now;
        const order = [...items.slice(at + 1), ...items.slice(0, at + 1)];
        const hit = order.find((b) => (b.textContent ?? "").trim().toLowerCase().startsWith(this.#typed)) ?? order.find((b) => (b.textContent ?? "").trim().toLowerCase().startsWith(e.key.toLowerCase()));
        hit?.focus();
      }
    }
    e.preventDefault();
  }

  /** By the anchor (or the pointer), inside the screen; a bottom sheet when narrow. */
  #place(): void {
    const opts = this.#opts;
    if (!opts) return;
    const sheet = wantsSheet(this);
    this.toggleAttribute("data-ui-sheet", sheet);
    const s = this.style;
    // data-ui-popup-width="anchor" (on the button or above it): at least as wide as the button.
    const wide = !sheet && !opts.at && !!opts.anchor.closest('[data-ui-popup-width="anchor"]');
    s.minInlineSize = wide ? `${opts.anchor.getBoundingClientRect().width}px` : "";
    s.boxSizing = wide ? "border-box" : "";
    if (sheet) {
      s.insetBlockStart = s.insetInlineStart = "";
      return;
    }
    const rtl = getComputedStyle(opts.anchor).direction === "rtl";
    const r = opts.at ? new DOMRect(opts.at.x, opts.at.y, 0, 0) : opts.anchor.getBoundingClientRect();
    const w = this.offsetWidth;
    const h = this.offsetHeight;
    const gap = 4;
    // inline: start at the anchor's start edge; when that runs off the screen, end at its end edge
    // (a `⋯` at the end of a row), then kept inside the screen
    let start = rtl ? innerWidth - r.right : r.left;
    if (start + w > innerWidth - gap) start = (rtl ? innerWidth - r.left : r.right) - w;
    s.insetInlineStart = `${Math.max(gap, Math.min(start, innerWidth - w - gap))}px`;
    const below = innerHeight - r.bottom;
    s.insetBlockStart = below < h + gap && r.top > below ? `${Math.max(gap, r.top - h - gap)}px` : `${Math.min(r.bottom + gap, innerHeight - h - gap)}px`;
  }
}

if (!customElements.get("ui-menu")) customElements.define("ui-menu", UiMenu);

let shared: UiMenu | null = null;

/**
 * Opens the page's one menu (only one is open at a time). A click on the anchor of the menu that
 * the same press just closed (light dismiss) only closes it: the button toggles. Null then.
 */
export function openMenu(opts: UiMenuOptions): UiMenu | null {
  if (!shared || !shared.isConnected) {
    shared = new UiMenu();
    document.body.append(shared);
  }
  const last = shared.lastClosed;
  if (!opts.at && last && last.anchor === opts.anchor && performance.now() - last.at < 300) {
    shared.lastClosed = null;
    return null;
  }
  shared.close();
  shared.show(opts);
  return shared;
}
