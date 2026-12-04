/**
 * <ui-dashboard columns="12" editable storage-key="home" label="Overview"> (components.md 17): tiles
 * on a grid, arranged by each person.
 *   <section data-ui-tile="sales" data-ui-span="8" data-ui-rows="2"><h2>Sales</h2><ui-chart …></section>
 * - Tiles are the children with `data-ui-tile` (an id); `data-ui-span` columns wide (of `columns`,
 *   default 12), `data-ui-rows` rows high (1–6). The title is `data-ui-title`, else the tile's first
 *   heading, else its id.
 * - The grid follows its box: under 40rem one column, under 64rem two (tiles of half the grid or more
 *   take both), in the layout's order.
 * - `editable`: a Customize button; while customizing, each tile has a toolbar: a handle to drag it
 *   (or, focused, arrow keys to move it a place), Narrower/Wider, Shorter/Taller, Hide; hidden tiles
 *   are listed to show again; Reset goes back to the declared layout. Moves are read out.
 * - The layout (`layout`: ids, sizes, hidden) is the DOM order, so reading and tab order follow it.
 *   Each change fires `ui-layout-change` { layout } (save it per person on the server) and, with
 *   `storage-key`, is kept on this device too. A saved layout set as `layout` is merged with the
 *   tiles there are (new tiles after, gone ones dropped).
 */
import { el } from "../../dom/field-element.ts";
import { localeOf, t } from "../../dom/i18n.ts";
import { swallowClick } from "../../dom/transfer.ts";
import { merge, move, saved, step, update, type UiTileLayout } from "./dashboard-model.ts";

export class UiDashboard extends HTMLElement {
  static readonly observedAttributes = ["columns", "editing", "label", "lang"];
  #layout: UiTileLayout[] = [];
  #declared: UiTileLayout[] = [];
  #bar!: HTMLElement;
  #hiddenList!: HTMLElement;
  #grid!: HTMLElement;
  #live!: HTMLElement;
  #built = false;

  get #columns(): number {
    const n = Number(this.getAttribute("columns"));
    return Number.isInteger(n) && n > 0 && n <= 24 ? n : 12;
  }

  /** The arrangement now: tiles in order with their sizes. */
  get layout(): UiTileLayout[] {
    return saved(this.#layout);
  }
  set layout(list: Partial<UiTileLayout>[] | null) {
    if (!this.#built) this.#build();
    this.#layout = merge(this.#declared, list, this.#columns);
    this.#apply();
  }

  connectedCallback(): void {
    if (!this.#built) {
      this.#build();
      this.layout = this.#stored();
    }
  }

  attributeChangedCallback(name: string, old: string | null, now: string | null): void {
    if (!this.#built || old === now) return;
    if (name === "columns") this.#layout = merge(this.#declared, this.#layout, this.#columns);
    this.#apply();
  }

  /** Back to the declared layout. */
  reset(): void {
    this.#layout = merge(this.#declared, null, this.#columns);
    this.#changed();
  }

  #tiles(): HTMLElement[] {
    return [...this.#grid.children].filter((c): c is HTMLElement => c instanceof HTMLElement && !!c.dataset["uiTile"]);
  }

  #build(): void {
    this.#built = true;
    this.classList.add("ui-dashboard");
    const tiles = [...this.children].filter((c): c is HTMLElement => c instanceof HTMLElement && !!c.dataset["uiTile"]);
    this.#declared = tiles.map((tile) => ({ id: tile.dataset["uiTile"]!, span: Number(tile.dataset["uiSpan"]) || 4, rows: Number(tile.dataset["uiRows"]) || 1 }));
    this.#bar = el("div", { class: "ui-dashboard__toolbar" });
    this.#hiddenList = el("div", { class: "ui-dashboard__hidden" });
    this.#grid = el("div", { class: "ui-dashboard__grid" }, ...tiles);
    this.#live = el("p", { class: "ui-visually-hidden" });
    this.#live.setAttribute("aria-live", "polite");
    this.append(this.#bar, this.#hiddenList, this.#grid, this.#live);
    this.#grid.addEventListener("click", (e) => this.#click(e));
    this.#grid.addEventListener("keydown", (e) => this.#key(e));
    this.#grid.addEventListener("pointerdown", (e) => this.#drag(e));
  }

  #stored(): UiTileLayout[] | null {
    const key = this.getAttribute("storage-key");
    try {
      return key ? (JSON.parse(localStorage.getItem(`ui-dashboard:${key}`) ?? "null") as UiTileLayout[] | null) : null;
    } catch {
      return null;
    }
  }

  #title(tile: HTMLElement): string {
    return tile.dataset["uiTitle"] || tile.querySelector("h1, h2, h3, h4, h5, h6")?.textContent?.trim() || tile.dataset["uiTile"] || "";
  }

  #tile(id: string): HTMLElement | undefined {
    return this.#tiles().find((x) => x.dataset["uiTile"] === id);
  }

  /** Puts the tiles in the layout's order and sizes, and draws the tools. */
  #apply(): void {
    const locale = localeOf(this);
    const editing = this.hasAttribute("editing");
    this.setAttribute("role", "region");
    this.setAttribute("aria-label", this.getAttribute("label") || t(locale, "ui.dashboard.label"));
    this.#grid.style.setProperty("--_cols", String(this.#columns));
    const byId = new Map(this.#tiles().map((x) => [x.dataset["uiTile"]!, x] as const));
    const order: HTMLElement[] = [];
    for (const l of this.#layout) {
      const tile = byId.get(l.id);
      if (!tile) continue;
      tile.style.setProperty("--_span", String(l.span));
      tile.style.setProperty("--_rows", String(l.rows));
      // Half the grid or more: both columns of the two-column layout.
      tile.toggleAttribute("data-ui-wide", l.span * 2 >= this.#columns);
      tile.hidden = !!l.hidden;
      tile.classList.add("ui-dashboard__tile");
      tile.querySelector(":scope > .ui-dashboard__tools")?.remove();
      if (editing && !l.hidden) tile.prepend(this.#tools(tile, l));
      order.push(tile);
    }
    // DOM order is the layout's: reading and tab order follow it. Moving keeps the focused element.
    const focused = document.activeElement;
    order.forEach((tile, i) => {
      if (this.#grid.children[i] !== tile) this.#grid.insertBefore(tile, this.#grid.children[i] ?? null);
    });
    if (focused instanceof HTMLElement && focused !== document.activeElement && this.contains(focused)) focused.focus();
    this.toggleAttribute("data-ui-editing", editing);
    // Toolbar.
    if (!this.hasAttribute("editable")) {
      this.#bar.replaceChildren();
      this.#hiddenList.replaceChildren();
      return;
    }
    const custom = el("button", { type: "button", class: "ui-button", ariaPressed: String(editing) }, t(locale, "ui.dashboard.customize"));
    custom.addEventListener("click", () => this.toggleAttribute("editing"));
    const parts: HTMLElement[] = [custom];
    if (editing) {
      const reset = el("button", { type: "button", class: "ui-button", "data-ui-quiet": "" }, t(locale, "ui.dashboard.reset"));
      reset.addEventListener("click", () => this.reset());
      parts.push(reset);
    }
    const hadFocus = this.#bar.contains(document.activeElement);
    this.#bar.replaceChildren(...parts);
    if (hadFocus) custom.focus();
    const hidden = this.#layout.filter((l) => l.hidden && byId.has(l.id));
    this.#hiddenList.replaceChildren(
      ...(editing && hidden.length
        ? [
            el("span", {}, t(locale, "ui.dashboard.hiddenTiles")),
            ...hidden.map((l) => {
              const b = el("button", { type: "button", class: "ui-button", "data-ui-quiet": "" }, t(locale, "ui.dashboard.show", { title: this.#title(byId.get(l.id)!) }));
              b.addEventListener("click", () => {
                this.#layout = update(this.#layout, l.id, { hidden: false }, this.#columns);
                this.#changed();
                this.#tile(l.id)?.querySelector<HTMLElement>(".ui-dashboard__handle")?.focus();
              });
              return b;
            }),
          ]
        : []),
    );
  }

  #tools(tile: HTMLElement, l: UiTileLayout): HTMLElement {
    const locale = localeOf(this);
    const title = this.#title(tile);
    const b = (action: string, text: string, label: string, disabled = false): HTMLButtonElement => {
      const button = el("button", { type: "button", class: "ui-button", "data-ui-quiet": "", "data-ui-action": action, disabled }, text);
      button.setAttribute("aria-label", label);
      return button;
    };
    const handle = b("move", "⠿", t(locale, "ui.dashboard.move", { title }));
    handle.classList.add("ui-dashboard__handle");
    handle.setAttribute("aria-keyshortcuts", "ArrowLeft ArrowRight ArrowUp ArrowDown");
    const cols = this.#columns;
    const tools = el(
      "div",
      { class: "ui-dashboard__tools" },
      handle,
      b("narrower", "−↔", t(locale, "ui.dashboard.narrower", { title }), l.span <= 1),
      b("wider", "+↔", t(locale, "ui.dashboard.wider", { title }), l.span >= cols),
      b("shorter", "−↕", t(locale, "ui.dashboard.shorter", { title }), l.rows <= 1),
      b("taller", "+↕", t(locale, "ui.dashboard.taller", { title }), l.rows >= 6),
      b("hide", "×", t(locale, "ui.dashboard.hide", { title })),
    );
    tools.setAttribute("role", "toolbar");
    tools.setAttribute("aria-label", t(locale, "ui.dashboard.tools", { title }));
    return tools;
  }

  #changed(focus?: { id: string; action: string }): void {
    this.#apply();
    if (focus) {
      const tile = this.#tile(focus.id);
      const target = tile?.querySelector<HTMLButtonElement>(`[data-ui-action="${focus.action}"]:not(:disabled)`) ?? tile?.querySelector<HTMLElement>(".ui-dashboard__handle");
      target?.focus();
    }
    const layout = this.layout;
    const key = this.getAttribute("storage-key");
    try {
      if (key) localStorage.setItem(`ui-dashboard:${key}`, JSON.stringify(layout));
    } catch {
      // Storage off: the layout lasts for this page (the event still lets the app save it).
    }
    this.dispatchEvent(new CustomEvent("ui-layout-change", { detail: { layout }, bubbles: true }));
  }

  #say(id: string): void {
    const shown = this.#layout.filter((l) => !l.hidden);
    const tile = this.#tile(id);
    if (!tile) return;
    this.#live.textContent = t(localeOf(this), "ui.dashboard.moved", { title: this.#title(tile), n: shown.findIndex((l) => l.id === id) + 1, count: shown.length });
  }

  #click(e: Event): void {
    const button = (e.target as HTMLElement).closest<HTMLButtonElement>(".ui-dashboard__tools [data-ui-action]");
    const id = button?.closest<HTMLElement>("[data-ui-tile]")?.dataset["uiTile"];
    if (!button || !id) return;
    const l = this.#layout.find((x) => x.id === id)!;
    const action = button.dataset["uiAction"]!;
    const change: Partial<UiTileLayout> | null =
      action === "narrower" ? { span: l.span - 1 } : action === "wider" ? { span: l.span + 1 } : action === "shorter" ? { rows: l.rows - 1 } : action === "taller" ? { rows: l.rows + 1 } : action === "hide" ? { hidden: true } : null;
    if (!change) return;
    this.#layout = update(this.#layout, id, change, this.#columns);
    if (action === "hide") {
      this.#changed();
      this.#hiddenList.querySelector<HTMLElement>("button")?.focus();
      this.#live.textContent = t(localeOf(this), "ui.dashboard.hidden", { title: this.#title(this.#tile(id)!) });
    } else this.#changed({ id, action });
  }

  #key(e: KeyboardEvent): void {
    const handle = (e.target as HTMLElement).closest<HTMLElement>(".ui-dashboard__handle");
    const id = handle?.closest<HTMLElement>("[data-ui-tile]")?.dataset["uiTile"];
    if (!handle || !id) return;
    const rtl = getComputedStyle(this).direction === "rtl";
    const by = { ArrowUp: -1, ArrowDown: 1, ArrowLeft: rtl ? 1 : -1, ArrowRight: rtl ? -1 : 1 }[e.key] as -1 | 1 | undefined;
    if (!by) return;
    e.preventDefault();
    const next = step(this.#layout, id, by);
    if (next.every((l, i) => l.id === this.#layout[i]!.id)) return;
    this.#layout = next;
    this.#changed({ id, action: "move" });
    this.#say(id);
  }

  #drag(e: PointerEvent): void {
    const handle = (e.target as HTMLElement).closest<HTMLElement>(".ui-dashboard__handle");
    const tile = handle?.closest<HTMLElement>("[data-ui-tile]");
    if (!handle || !tile || e.button !== 0) return;
    e.preventDefault();
    const id = tile.dataset["uiTile"]!;
    const x0 = e.clientX;
    const y0 = e.clientY;
    let dragging = false;
    let target: { id: string; after: boolean } | null = null;
    const marker = el("div", { class: "ui-dashboard__marker" });
    const rtl = getComputedStyle(this).direction === "rtl";
    const moveTo = (m: PointerEvent): void => {
      if (!dragging) {
        if (Math.hypot(m.clientX - x0, m.clientY - y0) < 6) return;
        dragging = true;
        tile.setAttribute("data-ui-dragging", "");
      }
      tile.style.translate = `${m.clientX - x0}px ${m.clientY - y0}px`;
      const over = this.#tiles().find((x) => {
        if (x === tile || x.hidden) return false;
        const r = x.getBoundingClientRect();
        return m.clientX >= r.left && m.clientX <= r.right && m.clientY >= r.top && m.clientY <= r.bottom;
      });
      if (!over) return;
      const r = over.getBoundingClientRect();
      const after = rtl ? m.clientX < r.left + r.width / 2 : m.clientX > r.left + r.width / 2;
      target = { id: over.dataset["uiTile"]!, after };
      marker.remove();
      over.toggleAttribute("data-ui-drop-after", after);
      over.append(marker);
    };
    const finish = (commit: boolean): void => {
      removeEventListener("pointermove", moveTo);
      removeEventListener("pointerup", up);
      removeEventListener("pointercancel", cancel);
      removeEventListener("keydown", escape, true);
      marker.parentElement?.removeAttribute("data-ui-drop-after");
      marker.remove();
      tile.style.removeProperty("translate");
      tile.removeAttribute("data-ui-dragging");
      if (!dragging) return;
      swallowClick();
      if (!commit || !target) return;
      const without = this.#layout.filter((l) => l.id !== id);
      const at = without.findIndex((l) => l.id === target!.id) + (target.after ? 1 : 0);
      this.#layout = move(this.#layout, id, at);
      this.#changed({ id, action: "move" });
      this.#say(id);
    };
    const up = (): void => finish(true);
    const cancel = (): void => finish(false);
    const escape = (k: KeyboardEvent): void => {
      if (k.key !== "Escape") return;
      k.stopPropagation();
      finish(false);
    };
    addEventListener("pointermove", moveTo);
    addEventListener("pointerup", up);
    addEventListener("pointercancel", cancel);
    addEventListener("keydown", escape, true);
  }
}

if (!customElements.get("ui-dashboard")) customElements.define("ui-dashboard", UiDashboard);
