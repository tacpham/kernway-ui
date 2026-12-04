/**
 * <ui-tree>: a tree (components.md 6), on its own (folders, categories) or inside `ui-tree-select`.
 *
 * Nodes: `items` (a tree written out), `resource="categories"` (a tree resource read level by level
 * through the data client in context, backend-contract.md 2), or a `source` (UiTreeSource).
 * Branches load when opened; rows are drawn as a virtual list, so a tree of 100,000 open nodes
 * scrolls like a short one. `searchable`: a search box that keeps the matches and their ancestors.
 *
 * `selection="single"` (default): one node, `value` its id; `selection="multi"`: tick boxes,
 * `value` the ticked ids, a whole branch as one id (tree-model.ts); `check="independent"` ticks
 * each node on its own. `ui-change` ({ value }) when the person changes it; `ui-activate` ({ id })
 * on Enter or a double click.
 *
 * WAI-ARIA tree: one tab stop (the tree, `aria-activedescendant` on the row); arrows move, Right
 * opens or goes in, Left closes or goes up, Home/End, `*` opens the siblings, letters jump; Enter and
 * Space choose (Space ticks in a multi tree).
 */
import type { UiCleanup, UiReadonlySignal } from "../../core/signal.ts";
import type { UiDataClient } from "../../data/client.ts";
import { treeKey, UiTreeSource, type UiTreeItem } from "../../data/tree.ts";
import type { UiId } from "../../data/types.ts";
import { consume } from "../../dom/context.ts";
import { el, uid } from "../../dom/field-element.ts";
import { localeOf, t } from "../../dom/i18n.ts";
import { UiTreeChecks, visibleRows, type UiTreeRow } from "./tree-model.ts";
import { inlineKey } from "../../dom/direction.ts";

/** Rows drawn above and below the visible ones. */
const EXTRA = 8;

export class UiTree extends HTMLElement {
  static observedAttributes = ["resource", "selection", "check", "label"];
  readonly #id = uid("ui-tree");
  readonly #list = el("div", { class: "ui-tree__list", tabIndex: 0 });
  readonly #space = el("div", { class: "ui-tree__space" });
  readonly #status = el("p", { class: "ui-tree__status" });
  #search: HTMLInputElement | null = null;
  #source: UiTreeSource | null = null;
  #own = false;
  #data: UiReadonlySignal<UiDataClient> | null = null;
  #stop: UiCleanup = () => {};
  #checks: UiTreeChecks | null = null;
  #value: UiId | null = null;
  #rows: UiTreeRow[] = [];
  #open = new Set<string>();
  #closed = new Set<string>();
  #shown: Set<string> | null = null;
  #hits = new Set<string>();
  #loading = new Set<string>();
  #active = 0;
  #h = 0;
  #typed = "";
  #typedAt = 0;
  #query = 0;
  #state: "idle" | "loading" | "failed" = "idle";
  /** A tree whose list grows with its rows (no height of its own) draws what the window shows. */
  #onPageScroll = (): void => {
    if (this.#list.scrollHeight <= this.#list.clientHeight + 1) this.#draw();
  };

  constructor() {
    super();
    this.#list.setAttribute("role", "tree");
    this.#list.id = this.#id;
    this.#list.append(this.#space);
    this.#status.setAttribute("role", "status");
    this.#list.addEventListener("keydown", (e) => this.#key(e));
    this.#list.addEventListener("scroll", () => this.#draw(), { passive: true });
    this.#list.addEventListener("click", (e) => this.#click(e as MouseEvent));
    this.#list.addEventListener("dblclick", (e) => {
      const row = this.#rowAt(e.target);
      if (row) this.#emit("ui-activate", { id: row.node.id });
    });
  }

  connectedCallback(): void {
    this.classList.add("ui-tree");
    if (!this.#list.isConnected) {
      if (this.hasAttribute("searchable")) {
        const s = (this.#search = el("input", { class: "ui-control ui-tree__search", type: "search", autocomplete: "off" }));
        s.addEventListener("input", () => this.#find());
        s.addEventListener("keydown", (e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            this.#list.focus();
          }
        });
        this.append(s);
      }
      this.append(this.#list, this.#status);
    }
    this.#stop = consume<UiDataClient>(this, "data", (d) => {
      this.#data = d;
      if (this.#own || !this.#source) this.#fromAttributes();
    });
    this.#label();
    document.addEventListener("scroll", this.#onPageScroll, { capture: true, passive: true });
    void this.#top();
  }

  disconnectedCallback(): void {
    this.#stop();
    document.removeEventListener("scroll", this.#onPageScroll, { capture: true });
  }

  attributeChangedCallback(name: string): void {
    if (name === "resource") this.#fromAttributes();
    else if (name === "label") this.#label();
    else if (this.#source) {
      this.#checks = this.multi ? new UiTreeChecks(this.#source, this.getAttribute("check") === "independent" ? "independent" : "branch") : null;
      this.#draw(true);
    }
  }

  /** The id of the element with role tree (for `aria-controls`). */
  get treeId(): string {
    return this.#id;
  }

  get multi(): boolean {
    return this.getAttribute("selection") === "multi";
  }

  #label(): void {
    const label = this.getAttribute("label");
    if (label) this.#list.setAttribute("aria-label", label);
    this.#search?.setAttribute("aria-label", t(localeOf(this), "ui.tree.search"));
    this.#search?.setAttribute("placeholder", `${t(localeOf(this), "ui.tree.search")}…`);
    if (this.multi) this.#list.setAttribute("aria-multiselectable", "true");
    else this.#list.removeAttribute("aria-multiselectable");
  }

  #fromAttributes(): void {
    const resource = this.getAttribute("resource");
    const data = this.#data?.peek();
    if (resource && data) {
      this.#use(new UiTreeSource({ resource }, data));
      this.#own = true;
    }
  }

  get source(): UiTreeSource | null {
    return this.#source;
  }

  set source(s: UiTreeSource) {
    this.#own = false;
    this.#use(s);
  }

  /** A tree written out. */
  set items(items: UiTreeItem[]) {
    this.source = new UiTreeSource({ tree: items });
  }

  #use(s: UiTreeSource): void {
    const value = this.value;
    this.#source = s;
    this.#open.clear();
    this.#shown = null;
    this.#checks = this.multi ? new UiTreeChecks(s, this.getAttribute("check") === "independent" ? "independent" : "branch") : null;
    this.value = value;
    if (this.isConnected) void this.#top();
  }

  get value(): UiId | UiId[] | null {
    return this.#checks ? this.#checks.value : this.#value;
  }

  /** The chosen id (or ids); their branches are opened so they show. */
  set value(v: UiId | UiId[] | null) {
    const ids = v === null || v === undefined ? [] : Array.isArray(v) ? v : [v];
    if (this.#checks) this.#checks.value = ids;
    else this.#value = ids[0] ?? null;
    if (this.#source && ids.length) void Promise.all(ids.map((id) => this.reveal(id, !this.#checks))).then(() => this.#draw(true));
    else this.#draw(true);
  }

  /** Opens the branches above `id` (reading them first); `go` moves the keyboard row there. */
  async reveal(id: UiId, go = true): Promise<void> {
    const s = this.#source;
    if (!s) return;
    const path = await s.path(id).catch(() => []);
    // The levels on the way are read side by side.
    const up = path.slice(0, -1);
    for (const n of up) this.#open.add(treeKey(n.id));
    await Promise.all(up.map((n) => s.children(n.id).catch(() => [])));
    this.#draw(true);
    const at = this.#rows.findIndex((r) => treeKey(r.node.id) === treeKey(id));
    if (go && at >= 0) this.#go(at);
  }

  async #top(): Promise<void> {
    const s = this.#source;
    if (!s || s.known(null)) return this.#draw(true);
    this.#state = "loading";
    this.#draw(true);
    try {
      await s.children(null);
      this.#state = "idle";
    } catch {
      this.#state = "failed";
    }
    if (this.#source === s) this.#draw(true);
  }

  async #find(): Promise<void> {
    const q = this.#search?.value.trim() ?? "";
    const n = ++this.#query;
    if (!q) {
      this.#shown = null;
      return this.#draw(true);
    }
    if (this.#source?.remote) await new Promise((r) => setTimeout(r, 250));
    if (n !== this.#query || !this.#source) return;
    try {
      const { hits, shown } = await this.#source.search(q);
      if (n !== this.#query) return;
      [this.#hits, this.#shown] = [hits, shown];
      this.#closed.clear();
      this.#active = 0;
      this.#draw(true);
    } catch {
      this.#state = "failed";
      this.#draw(true);
    }
  }

  /** Opens or closes a branch, reading its children first. */
  async #toggle(row: UiTreeRow, open = !row.expanded): Promise<void> {
    if (row.expanded === null || row.expanded === open) return;
    const k = treeKey(row.node.id);
    if (this.#shown) {
      if (open) this.#closed.delete(k);
      else this.#closed.add(k);
      return this.#draw(true);
    }
    if (!open) {
      this.#open.delete(k);
      return this.#draw(true);
    }
    this.#open.add(k);
    const s = this.#source!;
    if (!s.known(row.node.id)) {
      this.#loading.add(k);
      this.#draw(true);
      try {
        await s.children(row.node.id);
      } catch {
        this.#open.delete(k);
        this.#status.textContent = t(localeOf(this), "ui.tree.failed");
      }
      this.#loading.delete(k);
    }
    this.#draw(true);
  }

  #choose(row: UiTreeRow): void {
    if (row.node.disabled) return;
    if (this.#checks) {
      if (!this.#checks.toggle(row.node.id)) return;
    } else {
      if (treeKey(this.#value) === treeKey(row.node.id)) return this.#emit("ui-activate", { id: row.node.id });
      this.#value = row.node.id;
    }
    this.#draw(true);
    this.#emit("ui-change", { value: this.value });
  }

  #emit(type: string, detail: unknown): void {
    this.dispatchEvent(new CustomEvent(type, { detail, bubbles: true, composed: true }));
  }

  #rowAt(target: EventTarget | null): UiTreeRow | undefined {
    const item = (target as Element | null)?.closest<HTMLElement>("[role=treeitem]");
    return item ? this.#rows[Number(item.dataset["index"])] : undefined;
  }

  #click(e: MouseEvent): void {
    const row = this.#rowAt(e.target);
    if (!row) return;
    this.#active = this.#rows.indexOf(row);
    if ((e.target as Element).closest(".ui-tree__twisty")) void this.#toggle(row);
    else this.#choose(row);
    this.#list.focus();
  }

  /** Moves the keyboard row to `i`, scrolling it into view. */
  #go(i: number): void {
    if (!this.#rows.length) return;
    this.#active = Math.max(0, Math.min(this.#rows.length - 1, i));
    const h = this.#h || 1;
    const top = this.#active * h;
    const l = this.#list;
    if (top < l.scrollTop) l.scrollTop = top;
    else if (top + h > l.scrollTop + l.clientHeight) l.scrollTop = top + h - l.clientHeight;
    this.#draw();
  }

  #key(e: KeyboardEvent): void {
    const row = this.#rows[this.#active];
    const i = this.#active;
    let done = true;
    switch (inlineKey(e.key, this)) {
      case "ArrowDown":
        this.#go(i + 1);
        break;
      case "ArrowUp":
        this.#go(i - 1);
        break;
      case "Home":
        this.#go(0);
        break;
      case "End":
        this.#go(this.#rows.length - 1);
        break;
      case "ArrowRight":
        if (row?.expanded === false) void this.#toggle(row, true);
        else if (row?.expanded && this.#rows[i + 1]?.level === row.level + 1) this.#go(i + 1);
        break;
      case "ArrowLeft":
        if (row?.expanded) void this.#toggle(row, false);
        else if (row && row.level > 1) this.#go(this.#rows.findLastIndex((r, j) => j < i && r.level === row.level - 1));
        break;
      case "*":
        if (row) for (const r of this.#rows.filter((r) => r.level === row.level && treeKey(r.node.parent) === treeKey(row.node.parent))) void this.#toggle(r, true);
        break;
      case "Enter":
        if (row && this.#checks) this.#emit("ui-activate", { id: row.node.id });
        else if (row) this.#choose(row);
        break;
      case " ":
        if (row) this.#choose(row);
        break;
      default:
        done = this.#typeAhead(e);
    }
    if (done) e.preventDefault();
  }

  #typeAhead(e: KeyboardEvent): boolean {
    if (e.key.length !== 1 || e.ctrlKey || e.metaKey || e.altKey) return false;
    const now = Date.now();
    this.#typed = (now - this.#typedAt < 700 ? this.#typed : "") + e.key.toLowerCase();
    this.#typedAt = now;
    const n = this.#rows.length;
    const from = this.#typed.length === 1 ? this.#active + 1 : this.#active;
    for (let k = 0; k < n; k++) {
      const j = (from + k) % n;
      if (this.#rows[j]!.node.label.toLowerCase().startsWith(this.#typed)) {
        this.#go(j);
        break;
      }
    }
    return true;
  }

  /** Draws the rows in view (all of them again when `rows` is true: the tree changed). */
  #draw(rows = false): void {
    const s = this.#source;
    const locale = localeOf(this);
    if (rows && s) this.#rows = visibleRows(s, this.#shown ? this.#closed : this.#open, this.#shown);
    if (!s) this.#rows = [];
    const all = this.#rows;
    this.#active = Math.min(this.#active, Math.max(0, all.length - 1));
    const st = this.#status;
    st.textContent =
      this.#state === "loading" ? t(locale, "ui.tree.loading")
      : this.#state === "failed" ? t(locale, "ui.tree.failed")
      : s && !all.length ? t(locale, this.#shown ? "ui.tree.noMatch" : "ui.tree.empty")
      : s?.cut(null) ? t(locale, "ui.tree.cut", { count: s.known(null)?.length ?? 0 })
      : "";
    st.hidden = !st.textContent;
    const h = this.#h || 40;
    this.#space.style.blockSize = `${all.length * h}px`;
    const l = this.#list;
    // What shows: the list's own scroll box, cut to the window (when the list grows with its rows).
    const box = l.getBoundingClientRect();
    const top = Math.max(l.scrollTop, l.scrollTop - box.top);
    const bottom = Math.min(l.scrollTop + (l.clientHeight || innerHeight), l.scrollTop - box.top + innerHeight);
    const from = Math.max(0, Math.min(Math.floor(top / h), all.length - 1) - EXTRA);
    const to = Math.min(all.length, Math.max(Math.ceil(bottom / h), from + 1) + EXTRA);
    // Rows keep their element (by place), so a click or double click lands on the row it began on.
    const pool = new Map([...this.#space.children].map((c) => [(c as HTMLElement).dataset["index"], c as HTMLElement]));
    const drawn: HTMLElement[] = [];
    for (let i = from; i < to; i++) drawn.push(this.#item(all[i]!, i, h, pool.get(String(i))));
    // The keyboard row is always in the page, for aria-activedescendant.
    if (all.length && (this.#active < from || this.#active >= to)) drawn.push(this.#item(all[this.#active]!, this.#active, h, pool.get(String(this.#active))));
    this.#space.replaceChildren(...drawn);
    const first = drawn[0];
    if (!this.#h && first?.offsetHeight) {
      this.#h = first.offsetHeight;
      return this.#draw();
    }
    if (all.length) l.setAttribute("aria-activedescendant", `${this.#id}-${this.#active}`);
    else l.removeAttribute("aria-activedescendant");
  }

  #item(row: UiTreeRow, i: number, h: number, reuse?: HTMLElement): HTMLElement {
    const n = row.node;
    const k = treeKey(n.id);
    const twisty = el("span", { class: "ui-tree__twisty" });
    twisty.setAttribute("aria-hidden", "true");
    const label = el("span", { class: "ui-tree__label", title: n.label });
    const q = this.#search?.value.trim().toLowerCase() ?? "";
    const at = this.#hits.has(k) && q ? n.label.toLowerCase().indexOf(q) : -1;
    if (at >= 0) label.append(n.label.slice(0, at), el("mark", {}, n.label.slice(at, at + q.length)), n.label.slice(at + q.length));
    else label.textContent = n.label;
    const item = reuse ?? el("div", { class: "ui-list-item ui-tree__item", id: `${this.#id}-${i}` });
    item.replaceChildren(twisty);
    if (this.#checks) {
      const box = el("span", { class: "ui-tree__check" });
      box.setAttribute("aria-hidden", "true");
      item.append(box);
    }
    item.append(label);
    item.dataset["index"] = String(i);
    item.style.insetBlockStart = `${i * h}px`;
    item.style.setProperty("--ui-tree-level", String(row.level - 1));
    const a = (name: string, v: string | null): void => (v === null ? item.removeAttribute(name) : item.setAttribute(name, v));
    a("role", "treeitem");
    a("aria-level", String(row.level));
    a("aria-posinset", String(row.pos));
    a("aria-setsize", String(row.size));
    a("aria-expanded", row.expanded === null ? null : String(row.expanded));
    a("aria-busy", this.#loading.has(k) ? "true" : null);
    a("aria-disabled", n.disabled ? "true" : null);
    a("aria-checked", this.#checks ? String(this.#checks.state(n.id)) : null);
    a("aria-selected", this.#checks ? null : String(treeKey(this.#value) === k));
    item.toggleAttribute("data-ui-active", i === this.#active);
    return item;
  }
}

if (!customElements.get("ui-tree")) customElements.define("ui-tree", UiTree);
