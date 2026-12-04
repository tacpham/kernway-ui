/**
 * <ui-tree-table label="Accounts">: a tree whose nodes have columns (components.md 6), a WAI-ARIA
 * treegrid. Each branch is read when it is first opened, from a tree resource (backend-contract.md 2:
 * `parentId`, `hasChildren`) with the columns' fields; rows are drawn only while in view.
 *
 *   table.schema = { resource: "accounts", properties: { name, code, balance },
 *                    "x-ui-tree": { labelField: "name" }, "x-ui-table": { columns: [...] } };
 *
 * The first column holds the tree (indent, open/close, the label). `x-ui-tree` takes the tree
 * options of ui-tree (`parentField`, `childrenField`, `filter`, `limit`, or `tree` written out with
 * each node's `row`). `selection="single"` chooses a row, `selection="multi"` ticks whole branches
 * (`check="independent"` ticks each node on its own); `ui-change` carries `value`. Enter or a double
 * click sends `ui-activate` with the row.
 *
 * Keyboard (rows of a treegrid, one tab stop): Up/Down, Home/End, PageUp/PageDown move; Right opens
 * or goes to the first child; Left closes or goes to the parent; `*` opens the siblings; Space
 * chooses or ticks; letters jump to a label. On a narrow container the table scrolls sideways with the
 * tree column kept in view.
 */
import type { UiCleanup, UiReadonlySignal } from "../../core/signal.ts";
import type { UiDataClient } from "../../data/client.ts";
import { treeKey, UiTreeSource, type UiTreeSpec } from "../../data/tree.ts";
import type { UiId, UiRecord } from "../../data/types.ts";
import { consume } from "../../dom/context.ts";
import { el, uid } from "../../dom/field-element.ts";
import { localeOf, t } from "../../dom/i18n.ts";
import type { UiSchema } from "../../schema/types.ts";
import { fillCell } from "../table/table-cell.ts";
import { cellText, columnsFrom, type UiResolvedColumn } from "../table/table-model.ts";
import { UiTreeChecks, visibleRows, type UiTreeRow } from "./tree-model.ts";

const EXTRA = 8;

export class UiTreeTable extends HTMLElement {
  static observedAttributes = ["selection", "check", "label"];
  readonly #id = uid("ui-tree-table");
  readonly #grid = el("table", { class: "ui-tree-table__grid", tabIndex: 0 });
  readonly #head = el("thead");
  readonly #body = el("tbody");
  readonly #scroll = el("div", { class: "ui-tree-table__scroll" }, this.#grid);
  readonly #status = el("p", { class: "ui-tree-table__status" });
  #schema: UiSchema | null = null;
  #columns: UiResolvedColumn[] = [];
  #source: UiTreeSource | null = null;
  #data: UiReadonlySignal<UiDataClient> | null = null;
  #client: UiDataClient | null = null;
  #stop: UiCleanup = () => {};
  #checks: UiTreeChecks | null = null;
  #value: UiId | null = null;
  #rows: UiTreeRow[] = [];
  #open = new Set<string>();
  #loading = new Set<string>();
  #state: "idle" | "loading" | "failed" = "idle";
  /** A branch that could not be read. */
  #note = "";
  #active = 0;
  #h = 0;
  #typed = "";
  #typedAt = 0;
  #onPageScroll = (): void => {
    if (this.#scroll.scrollHeight <= this.#scroll.clientHeight + 1) this.#draw();
  };

  constructor() {
    super();
    this.#grid.setAttribute("role", "treegrid");
    this.#grid.append(this.#head, this.#body);
    this.#status.setAttribute("role", "status");
    this.#grid.addEventListener("keydown", (e) => this.#key(e));
    this.#scroll.addEventListener("scroll", () => this.#draw(), { passive: true });
    this.#grid.addEventListener("click", (e) => {
      const row = this.#rowAt(e.target);
      if (!row) return;
      this.#active = this.#rows.indexOf(row);
      if (e.detail === 2) this.#emit("ui-activate", { id: row.node.id, row: row.node.row ?? {} });
      else if ((e.target as Element).closest(".ui-tree-table__twisty")) void this.#toggle(row);
      else if (this.#mode !== "none") this.#choose(row);
      else this.#draw();
      this.#grid.focus();
    });
  }

  connectedCallback(): void {
    this.classList.add("ui-tree-table");
    if (!this.#scroll.isConnected) this.append(this.#scroll, this.#status);
    if (!this.#client)
      this.#stop = consume<UiDataClient>(this, "data", (d) => {
        this.#data = d;
        this.#build();
      });
    document.addEventListener("scroll", this.#onPageScroll, { capture: true, passive: true });
    this.#label();
  }

  disconnectedCallback(): void {
    this.#stop();
    document.removeEventListener("scroll", this.#onPageScroll, { capture: true });
  }

  attributeChangedCallback(name: string): void {
    if (name === "label") return this.#label();
    this.#checker();
    this.#draw(true);
  }

  /** The data client (default: the one a surrounding element provides). */
  get data(): UiDataClient | null {
    return this.#client ?? this.#data?.peek() ?? null;
  }

  set data(c: UiDataClient | null) {
    this.#client = c;
    this.#build();
  }

  get schema(): UiSchema | null {
    return this.#schema;
  }

  set schema(s: UiSchema | null) {
    this.#schema = s;
    this.#build();
  }

  /** The tree behind the rows (read it, or give one already made). */
  get source(): UiTreeSource | null {
    return this.#source;
  }

  set source(s: UiTreeSource) {
    this.#use(s);
  }

  /** The chosen row's id (single), the ticked ids (multi), or null. */
  get value(): UiId | UiId[] | null {
    return this.#checks ? this.#checks.value : this.#value;
  }

  set value(v: UiId | UiId[] | null) {
    if (this.#checks) this.#checks.value = Array.isArray(v) ? v : v === null ? [] : [v];
    else this.#value = Array.isArray(v) ? (v[0] ?? null) : v;
    this.#draw(true);
  }

  get #mode(): "none" | "single" | "multi" {
    const m = this.getAttribute("selection");
    return m === "single" || m === "multi" ? m : "none";
  }

  #label(): void {
    const l = this.getAttribute("label");
    if (l) this.#grid.setAttribute("aria-label", l);
    else this.#grid.removeAttribute("aria-label");
  }

  #checker(): void {
    const s = this.#source;
    const keep = this.#checks?.value ?? [];
    this.#checks = s && this.#mode === "multi" ? new UiTreeChecks(s, this.getAttribute("check") === "independent" ? "independent" : "branch") : null;
    if (this.#checks) this.#checks.value = keep;
  }

  /** Columns and the tree from the schema. */
  #build(): void {
    const s = this.#schema;
    if (!s) return;
    this.#columns = columnsFrom(s);
    const spec = (s["x-ui-tree"] ?? {}) as UiTreeSpec;
    const first = this.#columns[0]?.field;
    const resource = (s as { resource?: string }).resource ?? spec.resource;
    const tree: UiTreeSpec = { ...(first ? { labelField: first } : {}), ...spec, ...(resource ? { resource } : {}), fields: this.#columns.map((c) => c.field) };
    const head = el("tr");
    for (const c of this.#columns) {
      const th = el("th", { scope: "col", class: c.schema.type === "number" || c.schema.type === "integer" ? "ui-table__num" : "" }, c.title);
      if (c.width) th.style.inlineSize = `${c.width}px`;
      head.append(th);
    }
    this.#head.replaceChildren(head);
    if (tree.tree || (tree.resource && this.data)) this.#use(new UiTreeSource(tree, this.data));
  }

  #use(s: UiTreeSource): void {
    this.#source = s;
    this.#open.clear();
    this.#active = 0;
    this.#checker();
    void this.#top();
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

  async #toggle(row: UiTreeRow, open = !row.expanded): Promise<void> {
    if (row.expanded === null || row.expanded === open) return;
    const k = treeKey(row.node.id);
    if (!open) {
      this.#open.delete(k);
      return this.#draw(true);
    }
    this.#open.add(k);
    this.#note = "";
    const s = this.#source!;
    if (!s.known(row.node.id)) {
      this.#loading.add(k);
      this.#draw(true);
      try {
        await s.children(row.node.id);
      } catch {
        this.#open.delete(k);
        this.#note = t(localeOf(this), "ui.tree.failed");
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
      if (treeKey(this.#value) === treeKey(row.node.id)) return this.#draw();
      this.#value = row.node.id;
    }
    this.#draw(true);
    this.#emit("ui-change", { value: this.value });
  }

  #emit(type: string, detail: unknown): void {
    this.dispatchEvent(new CustomEvent(type, { detail, bubbles: true, composed: true }));
  }

  #rowAt(target: EventTarget | null): UiTreeRow | undefined {
    const tr = (target as Element | null)?.closest<HTMLElement>("tr[role=row]");
    return tr?.dataset["index"] ? this.#rows[Number(tr.dataset["index"])] : undefined;
  }

  #go(i: number): void {
    if (!this.#rows.length) return;
    this.#active = Math.max(0, Math.min(this.#rows.length - 1, i));
    const h = this.#h || 1;
    const sc = this.#scroll;
    const top = this.#head.offsetHeight + this.#active * h;
    if (sc.scrollHeight > sc.clientHeight + 1) {
      if (top - this.#head.offsetHeight < sc.scrollTop) sc.scrollTop = top - this.#head.offsetHeight;
      else if (top + h > sc.scrollTop + sc.clientHeight) sc.scrollTop = top + h - sc.clientHeight;
    }
    this.#draw();
    this.#body.querySelector(`[data-index="${this.#active}"]`)?.scrollIntoView({ block: "nearest" });
  }

  #key(e: KeyboardEvent): void {
    const row = this.#rows[this.#active];
    const i = this.#active;
    const page = Math.max(1, Math.floor(this.#scroll.clientHeight / (this.#h || 40)) - 1);
    switch (e.key) {
      case "ArrowDown":
      case "ArrowUp":
        this.#go(i + (e.key === "ArrowDown" ? 1 : -1));
        break;
      case "PageDown":
      case "PageUp":
        this.#go(i + (e.key === "PageDown" ? page : -page));
        break;
      case "Home":
      case "End":
        this.#go(e.key === "Home" ? 0 : this.#rows.length - 1);
        break;
      case "ArrowRight":
      case "ArrowLeft": {
        const fwd = (e.key === "ArrowRight") !== (getComputedStyle(this).direction === "rtl");
        if (fwd && row?.expanded === false) void this.#toggle(row, true);
        else if (fwd && row?.expanded && this.#rows[i + 1]?.level === row.level + 1) this.#go(i + 1);
        else if (!fwd && row?.expanded) void this.#toggle(row, false);
        else if (!fwd && row && row.level > 1) this.#go(this.#rows.findLastIndex((r, j) => j < i && r.level === row.level - 1));
        break;
      }
      case "*":
        if (row) for (const r of this.#rows.filter((r) => r.level === row.level && treeKey(r.node.parent) === treeKey(row.node.parent))) void this.#toggle(r, true);
        break;
      case "Enter":
        if (row) this.#emit("ui-activate", { id: row.node.id, row: row.node.row ?? {} });
        break;
      case " ":
        if (row && this.#mode !== "none") this.#choose(row);
        break;
      default: {
        if (e.key.length !== 1 || e.ctrlKey || e.metaKey || e.altKey) return;
        const now = Date.now();
        this.#typed = (now - this.#typedAt < 700 ? this.#typed : "") + e.key.toLowerCase();
        this.#typedAt = now;
        const n = this.#rows.length;
        const from = this.#typed.length === 1 ? i + 1 : i;
        for (let k = 0; k < n; k++) {
          const j = (from + k) % n;
          if (this.#rows[j]!.node.label.toLowerCase().startsWith(this.#typed)) {
            this.#go(j);
            break;
          }
        }
      }
    }
    e.preventDefault();
  }

  /** Draws the rows in view (all of them again when `rows` is true: the tree changed). */
  #draw(rows = false): void {
    const s = this.#source;
    const locale = localeOf(this);
    if (rows && s) this.#rows = visibleRows(s, this.#open);
    const all = this.#rows;
    this.#active = Math.min(this.#active, Math.max(0, all.length - 1));
    const st = this.#status;
    st.textContent =
      this.#state === "loading" ? t(locale, "ui.tree.loading")
      : this.#state === "failed" ? t(locale, "ui.tree.failed")
      : s && !all.length ? t(locale, "ui.tree.empty")
      : s?.cut(null) ? t(locale, "ui.tree.cut", { count: s.known(null)?.length ?? 0 })
      : this.#note;
    st.hidden = !st.textContent;
    this.#grid.setAttribute("aria-rowcount", String(all.length + 1));
    this.#grid.toggleAttribute("aria-multiselectable", this.#mode === "multi");
    const h = this.#h || 40;
    const sc = this.#scroll;
    // What shows: the scroll box, cut to the window (when the box grows with its rows).
    const box = sc.getBoundingClientRect();
    const off = this.#head.offsetHeight;
    const top = Math.max(sc.scrollTop, sc.scrollTop - box.top) - off;
    const bottom = Math.min(sc.scrollTop + (sc.clientHeight || innerHeight), sc.scrollTop - box.top + innerHeight) - off;
    const from = Math.max(0, Math.min(Math.floor(top / h), all.length - 1) - EXTRA);
    const to = Math.min(all.length, Math.max(Math.ceil(bottom / h), from + 1) + EXTRA);
    const pool = new Map([...this.#body.querySelectorAll<HTMLElement>("tr[data-index]")].map((r) => [r.dataset["index"], r]));
    const out: HTMLElement[] = [];
    const spacer = (px: number): void => {
      if (px <= 0) return;
      const tr = el("tr", { class: "ui-tree-table__spacer" });
      tr.setAttribute("aria-hidden", "true");
      const td = el("td", { colSpan: this.#columns.length || 1 });
      td.style.blockSize = `${px}px`;
      tr.append(td);
      out.push(tr);
    };
    // The keyboard row stays in the page (aria-activedescendant), placed in order.
    const keep = all.length && (this.#active < from || this.#active >= to) ? this.#active : -1;
    if (keep >= 0 && keep < from) {
      spacer(keep * h);
      out.push(this.#row(all[keep]!, keep, locale, pool.get(String(keep))));
      spacer((from - keep - 1) * h);
    } else spacer(from * h);
    for (let i = from; i < to; i++) out.push(this.#row(all[i]!, i, locale, pool.get(String(i))));
    if (keep >= to) {
      spacer((keep - to) * h);
      out.push(this.#row(all[keep]!, keep, locale, pool.get(String(keep))));
      spacer((all.length - keep - 1) * h);
    } else spacer((all.length - to) * h);
    this.#body.replaceChildren(...out);
    const first = this.#body.querySelector<HTMLElement>("tr[data-index]");
    if (!this.#h && first?.offsetHeight) {
      this.#h = first.offsetHeight;
      return this.#draw();
    }
    if (all.length) this.#grid.setAttribute("aria-activedescendant", `${this.#id}-${this.#active}`);
    else this.#grid.removeAttribute("aria-activedescendant");
  }

  #row(row: UiTreeRow, i: number, locale: string, reuse?: HTMLElement): HTMLElement {
    const n = row.node;
    const k = treeKey(n.id);
    const data: UiRecord = n.row ?? { id: n.id };
    const tr = reuse ?? el("tr", { id: `${this.#id}-${i}` });
    const cells = this.#columns.map((c, j) => {
      const td = el("td", { class: c.schema.type === "number" || c.schema.type === "integer" ? "ui-table__num" : "" });
      td.setAttribute("role", "gridcell");
      if (j === 0) {
        td.className = "ui-tree-table__tree";
        td.style.setProperty("--ui-tree-level", String(row.level - 1));
        const twisty = el("span", { class: "ui-tree-table__twisty" });
        twisty.setAttribute("aria-hidden", "true");
        td.append(twisty);
        if (this.#checks) {
          const box = el("span", { class: "ui-tree-table__check" });
          box.setAttribute("aria-hidden", "true");
          box.dataset["uiState"] = String(this.#checks.state(n.id));
          td.append(box);
        }
        td.append(el("span", { class: "ui-tree-table__label", title: n.label }, cellText(data[c.field], c, locale) || n.label));
      } else fillCell(td, cellText(data[c.field], c, locale), c, data, null, locale);
      return td;
    });
    tr.replaceChildren(...cells);
    tr.dataset["index"] = String(i);
    const a = (name: string, v: string | null): void => (v === null ? tr.removeAttribute(name) : tr.setAttribute(name, v));
    a("role", "row");
    a("aria-rowindex", String(i + 2));
    a("aria-level", String(row.level));
    a("aria-posinset", String(row.pos));
    a("aria-setsize", String(row.size));
    a("aria-expanded", row.expanded === null ? null : String(row.expanded));
    a("aria-busy", this.#loading.has(k) ? "true" : null);
    a("aria-disabled", n.disabled ? "true" : null);
    const chosen = this.#checks ? this.#checks.state(n.id) === true : treeKey(this.#value) === k;
    a("aria-selected", this.#mode === "none" ? null : String(chosen));
    tr.toggleAttribute("data-ui-active", i === this.#active);
    return tr;
  }
}

if (!customElements.get("ui-tree-table")) customElements.define("ui-tree-table", UiTreeTable);
