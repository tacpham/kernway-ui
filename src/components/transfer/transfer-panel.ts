/**
 * One side of a `ui-transfer` (components.md 1.2): a title with its counts, a search box, and a
 * multi-select listbox drawn as a virtual list (only the rows in view are in the page, the keyboard
 * row always). One tab stop with `aria-activedescendant`; arrows, Home/End and letters move, Space
 * ticks (Shift+arrows tick while moving, Ctrl/Cmd+A ticks all shown), Enter or a double click moves
 * the row to the other side. Reaching the end asks for more (`more`).
 */
import type { UiOption } from "../../data/client.ts";
import { el } from "../../dom/field-element.ts";
import { t } from "../../dom/i18n.ts";

const EXTRA = 6;
const k = (o: UiOption): string => String(o.id);

export interface UiTransferPanelEvents {
  /** Move these to the other side. */
  move(ids: UiOption[]): void;
  /** The search changed. */
  query(q: string): void;
  /** The list was scrolled near its end. */
  more(): void;
  /** The ticks changed (to enable the move buttons). */
  ticks(): void;
}

export class UiTransferPanel {
  readonly root: HTMLElement;
  readonly list: HTMLElement;
  readonly search: HTMLInputElement;
  readonly ticked = new Map<string, UiOption>();
  readonly #head: HTMLElement;
  readonly #space: HTMLElement;
  readonly #note: HTMLElement;
  readonly #id: string;
  readonly #on: UiTransferPanelEvents;
  readonly #locale: () => string;
  #title = "";
  #items: UiOption[] = [];
  #total: number | null = null;
  #state: "idle" | "loading" | "failed" = "idle";
  #active = 0;
  #h = 0;
  #typed = "";
  #typedAt = 0;
  locked = false;

  constructor(id: string, locale: () => string, on: UiTransferPanelEvents) {
    this.#id = id;
    this.#on = on;
    this.#locale = locale;
    this.#head = el("span", { class: "ui-transfer__title", id: `${id}-title` });
    this.search = el("input", { class: "ui-control ui-transfer__search", type: "search", autocomplete: "off" });
    this.search.addEventListener("input", () => on.query(this.search.value.trim()));
    this.search.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        this.list.focus();
      }
    });
    this.#space = el("div", { class: "ui-transfer__space" });
    this.list = el("div", { class: "ui-control ui-transfer__list", id, tabIndex: 0 }, this.#space);
    this.list.setAttribute("role", "listbox");
    this.list.setAttribute("aria-multiselectable", "true");
    this.list.setAttribute("aria-labelledby", this.#head.id);
    this.list.addEventListener("keydown", (e) => this.#key(e));
    this.list.addEventListener("scroll", () => this.draw(), { passive: true });
    this.list.addEventListener("click", (e) => {
      const i = this.#index(e.target);
      if (i < 0) return;
      this.#active = i;
      // A double click moves the row (the rows are drawn again between the clicks).
      if (e.detail === 2 && !this.locked) on.move([this.#items[i]!]);
      else if (e.shiftKey) this.#range(i);
      else this.#tick(i);
      this.list.focus();
    });
    this.#note = el("p", { class: "ui-transfer__note" });
    this.#note.setAttribute("role", "status");
    this.root = el("section", { class: "ui-transfer__panel" }, el("div", { class: "ui-transfer__head" }, this.#head), this.search, this.list, this.#note);
    this.root.setAttribute("aria-labelledby", this.#head.id);
  }

  /** The rows, how many there are on the server (null: all are here), and whether they are loading. */
  set(title: string, items: UiOption[], total: number | null, state: "idle" | "loading" | "failed"): void {
    this.#title = title;
    this.#items = items;
    this.#total = total;
    this.#state = state;
    const here = new Set(items.map(k));
    for (const id of [...this.ticked.keys()]) if (!here.has(id)) this.ticked.delete(id);
    this.draw();
  }

  get items(): readonly UiOption[] {
    return this.#items;
  }

  #index(target: EventTarget | null): number {
    const row = (target as Element | null)?.closest<HTMLElement>("[role=option]");
    return row ? Number(row.dataset["index"]) : -1;
  }

  #tick(i: number, on?: boolean): void {
    const o = this.#items[i];
    if (!o || this.locked) return;
    if (on ?? !this.ticked.has(k(o))) this.ticked.set(k(o), o);
    else this.ticked.delete(k(o));
    this.draw();
    this.#on.ticks();
  }

  #range(i: number): void {
    const from = Math.min(i, this.#last ?? i);
    const to = Math.max(i, this.#last ?? i);
    for (let j = from; j <= to; j++) this.ticked.set(k(this.#items[j]!), this.#items[j]!);
    this.draw();
    this.#on.ticks();
  }

  #last: number | null = null;

  #go(i: number, shift = false): void {
    const n = this.#items.length;
    if (!n) return;
    const from = this.#active;
    this.#active = Math.max(0, Math.min(n - 1, i));
    if (shift) {
      this.#last = from;
      this.#range(this.#active);
    }
    const h = this.#h || 1;
    const top = this.#active * h;
    const l = this.list;
    if (top < l.scrollTop) l.scrollTop = top;
    else if (top + h > l.scrollTop + l.clientHeight) l.scrollTop = top + h - l.clientHeight;
    this.draw();
  }

  #key(e: KeyboardEvent): void {
    const i = this.#active;
    const page = Math.max(1, Math.floor(this.list.clientHeight / (this.#h || 1)) - 1);
    switch (e.key) {
      case "ArrowDown":
      case "ArrowUp":
        this.#go(i + (e.key === "ArrowDown" ? 1 : -1), e.shiftKey);
        break;
      case "PageDown":
      case "PageUp":
        this.#go(i + (e.key === "PageDown" ? page : -page));
        break;
      case "Home":
      case "End":
        this.#go(e.key === "Home" ? 0 : this.#items.length - 1);
        break;
      case " ":
        this.#last = i;
        this.#tick(i);
        break;
      case "Enter":
        if (this.#items[i] && !this.locked) this.#on.move([this.#items[i]!]);
        break;
      default:
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "a") {
          const all = this.#items.every((o) => this.ticked.has(k(o)));
          for (const o of this.#items) if (all) this.ticked.delete(k(o));
          else this.ticked.set(k(o), o);
          this.draw();
          this.#on.ticks();
          break;
        }
        if (e.key.length !== 1 || e.ctrlKey || e.metaKey || e.altKey) return;
        this.#typeAhead(e.key);
    }
    e.preventDefault();
  }

  #typeAhead(ch: string): void {
    const now = Date.now();
    this.#typed = (now - this.#typedAt < 700 ? this.#typed : "") + ch.toLowerCase();
    this.#typedAt = now;
    const n = this.#items.length;
    const from = this.#typed.length === 1 ? this.#active + 1 : this.#active;
    for (let j = 0; j < n; j++) {
      const at = (from + j) % n;
      if (this.#items[at]!.label.toLowerCase().startsWith(this.#typed)) return this.#go(at);
    }
  }

  /** Draws the rows in view; asks for more near the end. */
  draw(): void {
    const locale = this.#locale();
    const all = this.#items;
    const count = new Intl.NumberFormat(locale);
    const total = this.#total ?? all.length;
    this.#head.textContent = `${this.#title} (${this.ticked.size ? `${count.format(this.ticked.size)} / ` : ""}${count.format(total)})`;
    this.search.setAttribute("aria-label", `${t(locale, "ui.transfer.search")} ${this.#title}`);
    this.search.placeholder = `${t(locale, "ui.transfer.search")}…`;
    this.#note.textContent = this.#state === "loading" ? t(locale, "ui.select.loading") : this.#state === "failed" ? t(locale, "ui.select.failed") : all.length ? "" : t(locale, "ui.select.empty");
    this.#note.hidden = !this.#note.textContent;
    this.list.setAttribute("aria-busy", String(this.#state === "loading"));
    this.list.toggleAttribute("aria-readonly", this.locked);
    this.#active = Math.min(this.#active, Math.max(0, all.length - 1));
    const h = this.#h || 40;
    const l = this.list;
    this.#space.style.blockSize = `${all.length * h}px`;
    const from = Math.max(0, Math.floor(l.scrollTop / h) - EXTRA);
    const to = Math.min(all.length, Math.ceil((l.scrollTop + (l.clientHeight || h * 10)) / h) + EXTRA);
    const rows: HTMLElement[] = [];
    const row = (i: number): HTMLElement => {
      const o = all[i]!;
      const r = el("div", { class: "ui-list-item ui-transfer__option", id: `${this.#id}-${i}`, title: o.label }, el("span", { class: "ui-transfer__label" }, o.label));
      r.setAttribute("role", "option");
      r.setAttribute("aria-selected", String(this.ticked.has(k(o))));
      r.setAttribute("aria-setsize", String(total));
      r.setAttribute("aria-posinset", String(i + 1));
      r.dataset["index"] = String(i);
      r.style.insetBlockStart = `${i * h}px`;
      r.toggleAttribute("data-ui-active", i === this.#active);
      return r;
    };
    for (let i = from; i < to; i++) rows.push(row(i));
    if (all.length && (this.#active < from || this.#active >= to)) rows.push(row(this.#active));
    this.#space.replaceChildren(...rows);
    if (!this.#h && rows[0]?.offsetHeight) {
      this.#h = rows[0].offsetHeight;
      return this.draw();
    }
    if (all.length) l.setAttribute("aria-activedescendant", `${this.#id}-${this.#active}`);
    else l.removeAttribute("aria-activedescendant");
    if (this.#state === "idle" && this.#total !== null && all.length < this.#total && to >= all.length - EXTRA) this.#on.more();
  }
}
