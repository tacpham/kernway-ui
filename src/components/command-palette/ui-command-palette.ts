/**
 * <ui-command-palette> (components.md 10.4): Ctrl+K (⌘K on a Mac) opens a box to find a screen,
 * find a record or run a command by typing a few letters.
 *   palette.commands = [{ label: "New order", keywords: ["sale"], shortcut: "Alt+N", run: () => … }];
 *   palette.nav = shell's navigation items;                 // listed as screens, by their path
 *   palette.roles = ["clerk"];                              // screens for other roles left out
 *   palette.sources = [{ resource: "customers", labelField: "name", group: "Customers",
 *                        href: (o) => `/customers/${o.id}` }];   // records, through the data client
 * - Every word typed must be found (label, path or keywords); results come in groups, best first;
 *   records are asked for from 2 letters on, after a pause, the earlier request cancelled.
 * - WAI-ARIA combobox in a modal dialog: focus stays in the box, arrows (Home / End) move through the
 *   results, Enter picks, Escape closes and gives the focus back. The number of results is said.
 * - Picking fires `ui-command` { item } (cancelable); unless cancelled the item runs, or the page
 *   goes to its `href`.
 * - `hotkey`: the letter with Ctrl / ⌘ (default "k"), "none" for no key; the commands `--open` and
 *   `--close` (a toolbar button on a phone) and `open(q)` / `close()` from code.
 */
import type { UiCleanup } from "../../core/signal.ts";
import type { UiDataClient, UiOption } from "../../data/client.ts";
import { uiCommands } from "../../dom/command.ts";
import { consume } from "../../dom/context.ts";
import { el, uid } from "../../dom/field-element.ts";
import { localeOf, t } from "../../dom/i18n.ts";
import { splitMatch } from "../autocomplete/suggest.ts";
import { visibleItems, type UiNavItem } from "../shell/nav-items.ts";
import { navCommands, paletteMatches, type UiPaletteItem } from "./palette-model.ts";
import { safeUrl } from "../../dom/safe-url.ts";

export type { UiPaletteItem } from "./palette-model.ts";

export interface UiPaletteSource {
  resource: string;
  labelField?: string;
  /** The heading of its results (default: the resource). */
  group?: string;
  href?: (option: UiOption) => string;
  run?: (option: UiOption) => unknown;
}

const PER_GROUP = 8;

export class UiCommandPalette extends HTMLElement {
  static readonly commands = ["open", "close"];
  #box!: HTMLDialogElement;
  #input!: HTMLInputElement;
  #list!: HTMLElement;
  #status!: HTMLElement;
  #commands: UiPaletteItem[] = [];
  #nav: readonly UiNavItem[] = [];
  #roles: readonly string[] | null = null;
  #sources: UiPaletteSource[] = [];
  #records: UiPaletteItem[] = [];
  #shown: UiPaletteItem[] = [];
  #active = 0;
  #client: UiDataClient | null = null;
  #cleanups: UiCleanup[] = [];
  #timer: ReturnType<typeof setTimeout> | undefined;
  #load: AbortController | null = null;
  #back: HTMLElement | null = null;
  readonly #id = uid("ui-palette");
  readonly #onKey = (e: KeyboardEvent): void => {
    const key = (this.getAttribute("hotkey") ?? "k").toLowerCase();
    if (key === "none" || e.key.toLowerCase() !== key || !(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
    e.preventDefault();
    if (this.#box.open) this.close();
    else this.open();
  };

  /** Commands to run (each with `run` or `href`). */
  get commands(): UiPaletteItem[] {
    return this.#commands;
  }
  set commands(c: UiPaletteItem[]) {
    this.#commands = c;
    this.#refresh();
  }

  /** The app's navigation: its links are listed as screens. */
  get nav(): readonly UiNavItem[] {
    return this.#nav;
  }
  set nav(n: readonly UiNavItem[]) {
    this.#nav = n;
    this.#refresh();
  }

  /** The person's roles: screens with `roles` show only to one of them, as in ui-nav-menu (null: all). */
  get roles(): readonly string[] | null {
    return this.#roles;
  }
  set roles(r: readonly string[] | null) {
    this.#roles = r;
    this.#refresh();
  }

  /** Where records are found. */
  get sources(): UiPaletteSource[] {
    return this.#sources;
  }
  set sources(s: UiPaletteSource[]) {
    this.#sources = s;
  }

  /** The data client for records (else the one an ancestor provides). */
  set data(c: UiDataClient | null) {
    this.#client = c;
  }

  get isOpen(): boolean {
    return this.#box?.open ?? false;
  }

  connectedCallback(): void {
    if (!this.#box) this.#build();
    document.addEventListener("keydown", this.#onKey);
    this.#cleanups.push(
      uiCommands(this, { open: () => this.open(), close: () => this.close() }),
      consume<UiDataClient>(this, "data", (d) => (this.#client ??= d.peek())),
    );
  }

  disconnectedCallback(): void {
    document.removeEventListener("keydown", this.#onKey);
    this.#cleanups.splice(0).forEach((c) => c());
    clearTimeout(this.#timer);
    this.#load?.abort();
  }

  #build(): void {
    const locale = localeOf(this);
    this.classList.add("ui-command-palette");
    const listId = `${this.#id}-list`;
    this.#input = el("input", { type: "text", class: "ui-control ui-palette__input", id: `${this.#id}-input`, autocomplete: "off", spellcheck: false, placeholder: t(locale, "ui.palette.placeholder") });
    this.#input.setAttribute("role", "combobox");
    this.#input.setAttribute("aria-autocomplete", "list");
    this.#input.setAttribute("aria-expanded", "true");
    this.#input.setAttribute("aria-controls", listId);
    this.#input.setAttribute("aria-label", t(locale, "ui.palette.label"));
    this.#list = el("div", { class: "ui-palette__list", id: listId });
    this.#list.setAttribute("role", "listbox");
    this.#list.setAttribute("aria-label", t(locale, "ui.palette.results"));
    this.#status = el("p", { class: "ui-visually-hidden" });
    this.#status.setAttribute("aria-live", "polite");
    this.#box = el("dialog", { class: "ui-surface ui-palette" }, this.#input, this.#list, this.#status);
    this.#box.setAttribute("aria-label", t(locale, "ui.palette.label"));
    this.#input.addEventListener("input", () => {
      this.#records = [];
      this.#refresh();
      this.#ask();
    });
    this.#input.addEventListener("keydown", (e) => this.#key(e));
    this.#list.addEventListener("pointerdown", (e) => e.preventDefault());
    this.#list.addEventListener("click", (e) => {
      const o = (e.target as Element).closest<HTMLElement>("[role=option]");
      if (o) this.#pick(Number(o.dataset["index"]));
    });
    this.#box.addEventListener("click", (e) => {
      if (e.target === this.#box) {
        const r = this.#box.getBoundingClientRect();
        if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) this.close();
      }
    });
    this.#box.addEventListener("close", () => {
      // The event comes after the close; the box may be open again by then.
      if (this.#box.open) return;
      clearTimeout(this.#timer);
      this.#load?.abort();
      this.#back?.focus();
      this.#back = null;
    });
    this.append(this.#box);
  }

  /** Opens the box, with `q` typed. */
  open(q = ""): void {
    if (!this.#box) this.#build();
    if (!this.#box.open) {
      this.#back = document.activeElement as HTMLElement | null;
      this.#box.showModal();
    }
    this.#input.value = q;
    this.#records = [];
    this.#refresh();
    this.#ask();
    this.#input.focus();
  }

  close(): void {
    if (this.#box?.open) this.#box.close();
  }

  /** Draws the results for the text typed now. */
  #refresh(): void {
    if (!this.#box?.open) return;
    const locale = localeOf(this);
    const q = this.#input.value;
    const all = [...this.#commands.map((c) => ({ group: t(locale, "ui.palette.commands"), ...c })), ...navCommands(visibleItems(this.#nav, this.#roles), t(locale, "ui.palette.screens"))];
    const groups = new Map<string, UiPaletteItem[]>();
    for (const item of [...paletteMatches(all, q), ...this.#records]) {
      const list = groups.get(item.group ?? "") ?? [];
      if (list.length < PER_GROUP) list.push(item);
      groups.set(item.group ?? "", list);
    }
    this.#shown = [...groups.values()].flat();
    const parts: HTMLElement[] = [];
    let i = 0;
    for (const [name, items] of groups) {
      const head = el("div", { class: "ui-palette__group-name", id: `${this.#id}-g${parts.length}` }, name);
      head.setAttribute("role", "presentation");
      const box = el("div", { class: "ui-palette__group" }, head);
      box.setAttribute("role", "group");
      box.setAttribute("aria-labelledby", head.id);
      for (const item of items) {
        const label = el("span", { class: "ui-palette__label" });
        for (const part of splitMatch(item.label, q)) label.append(part.match ? el("mark", { class: "ui-suggest__match" }, part.text) : part.text);
        const option = el("div", { class: "ui-list-item ui-palette__option", id: `${this.#id}-o${i}` }, label);
        if (item.hint) option.append(el("span", { class: "ui-palette__hint" }, item.hint));
        if (item.shortcut) option.append(el("kbd", { class: "ui-palette__key" }, item.shortcut));
        option.setAttribute("role", "option");
        option.dataset["index"] = String(i++);
        box.append(option);
      }
      parts.push(box);
    }
    if (!parts.length) parts.push(el("p", { class: "ui-palette__empty" }, t(locale, q.trim() ? "ui.palette.none" : "ui.palette.nothing")));
    this.#list.replaceChildren(...parts);
    this.#status.textContent = q.trim() ? t(locale, "ui.palette.count", { count: this.#shown.length }) : "";
    this.#activate(0);
  }

  /** Asks the record sources, after a pause, from 2 letters on. */
  #ask(): void {
    clearTimeout(this.#timer);
    this.#load?.abort();
    const q = this.#input.value.trim();
    const client = this.#client;
    if (q.length < 2 || !client || !this.#sources.length) return;
    this.#timer = setTimeout(() => {
      const load = (this.#load = new AbortController());
      const list = this.#list;
      list.setAttribute("aria-busy", "true");
      void Promise.all(
        this.#sources.map((s) =>
          client.options(s.resource, { q, limit: 5, signal: load.signal, ...(s.labelField ? { labelField: s.labelField } : {}) }).then(
            (got) => got.map((o): UiPaletteItem => ({ label: o.label, group: s.group ?? s.resource, ...(s.href ? { href: s.href(o) } : {}), ...(s.run ? { run: () => s.run!(o) } : {}) })),
            () => [] as UiPaletteItem[],
          ),
        ),
      ).then((found) => {
        list.removeAttribute("aria-busy");
        if (load.signal.aborted) return;
        this.#records = found.flat();
        const at = this.#active;
        this.#refresh();
        this.#activate(at);
      });
    }, 200);
  }

  #activate(i: number): void {
    const options = this.#list.querySelectorAll<HTMLElement>("[role=option]");
    this.#active = Math.max(0, Math.min(i, options.length - 1));
    options.forEach((o, j) => {
      o.toggleAttribute("data-ui-active", j === this.#active);
      o.setAttribute("aria-selected", String(j === this.#active));
    });
    const o = options[this.#active];
    if (o) {
      this.#input.setAttribute("aria-activedescendant", o.id);
      o.scrollIntoView({ block: "nearest" });
    } else this.#input.removeAttribute("aria-activedescendant");
  }

  #key(e: KeyboardEvent): void {
    const n = this.#shown.length;
    const to: Record<string, number> = { ArrowDown: (this.#active + 1) % Math.max(1, n), ArrowUp: (this.#active - 1 + n) % Math.max(1, n), PageDown: this.#active + 5, PageUp: this.#active - 5 };
    if (e.key in to) {
      e.preventDefault();
      this.#activate(to[e.key]!);
    } else if ((e.key === "Home" || e.key === "End") && e.ctrlKey) {
      e.preventDefault();
      this.#activate(e.key === "Home" ? 0 : n - 1);
    } else if (e.key === "Enter") {
      e.preventDefault();
      this.#pick(this.#active);
    }
  }

  #pick(i: number): void {
    const item = this.#shown[i];
    if (!item) return;
    const go = this.dispatchEvent(new CustomEvent("ui-command", { bubbles: true, cancelable: true, detail: { item } }));
    this.#back = null;
    this.close();
    if (!go) return;
    if (item.run) void item.run();
    else if (item.href) {
      const url = safeUrl(item.href);
      if (url) location.assign(url);
    }
  }
}

if (!customElements.get("ui-command-palette")) customElements.define("ui-command-palette", UiCommandPalette);
