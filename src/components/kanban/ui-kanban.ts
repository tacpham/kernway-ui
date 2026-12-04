/**
 * <ui-kanban resource="tasks" group="status" order="rank" columns='[{"value":"todo","label":"To do","limit":5}, …]'>:
 * a board of columns (components.md 13). Each column reads its own cards (`filter[group][eq]=value`,
 * sorted by `order`), `page-size` at a time, with "Show more" for the rest; or `records` set by hand
 * are grouped here. A column shows its count against its WIP `limit` and says when it is over.
 *
 * Cards are buttons (activating one fires `ui-card-open`). Unless `readonly`, a card is dragged to
 * any place in any column; from the keyboard, Alt + Up/Down move a focused card within its column,
 * Alt + Left/Right to the next column. Every move fires `ui-card-move` { record, from, to, index,
 * rank } first (cancel it to handle it); otherwise the board shows it at once and saves `group` (and
 * `order`, a rank between its new neighbours) through the client, one save after another per card;
 * if a save fails the column is read again and a status line says so. Moves are read out.
 */
import { effect, type UiCleanup } from "../../core/signal.ts";
import type { UiDataClient } from "../../data/client.ts";
import type { UiRecord } from "../../data/types.ts";
import { consume } from "../../dom/context.ts";
import { el } from "../../dom/field-element.ts";
import { localeOf, t } from "../../dom/i18n.ts";
import { transferable } from "../../dom/transfer.ts";
import { limitState, moveItem, rankBetween } from "./kanban-model.ts";

/** A column: the value of the group field its cards have, its name, its WIP limit. */
export interface UiKanbanColumn {
  value: string | number | boolean | null;
  label: string;
  limit?: number;
}

interface ColumnState {
  items: UiRecord[];
  total: number;
  loading: boolean;
}

const keyOf = (v: unknown): string => JSON.stringify(v ?? null);

export class UiKanban extends HTMLElement {
  static readonly observedAttributes = ["resource", "group", "order", "columns", "card-title", "card-fields", "page-size", "label", "lang", "readonly"];
  #columns: UiKanbanColumn[] | null = null;
  #records: UiRecord[] | null = null;
  #client: UiDataClient | null = null;
  #given = false;
  #state = new Map<string, ColumnState>();
  #cleanups: UiCleanup[] = [];
  #built = false;
  #board!: HTMLElement;
  #status!: HTMLElement;
  #live!: HTMLElement;
  #request = 0;
  #saving = new Map<unknown, Promise<void>>();
  #versions = new Map<unknown, unknown>();
  #watch: UiCleanup | null = null;
  #stale = false;

  /** The columns (else read from the `columns` attribute, JSON). */
  get columns(): UiKanbanColumn[] {
    if (this.#columns) return this.#columns;
    try {
      const parsed = JSON.parse(this.getAttribute("columns") ?? "[]") as UiKanbanColumn[];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  set columns(list: UiKanbanColumn[]) {
    this.#columns = [...list];
    this.#reload();
  }

  /** Cards set by hand (no reads then); a card's column is its `group` field. */
  get records(): UiRecord[] {
    return this.#records ?? [...this.#state.values()].flatMap((s) => s.items);
  }
  set records(list: UiRecord[]) {
    this.#records = [...list];
    this.#reload();
  }

  get data(): UiDataClient | null {
    return this.#client;
  }
  set data(c: UiDataClient | null) {
    this.#given = true;
    this.#client = c;
    this.#reload();
  }

  get #group(): string {
    return this.getAttribute("group") || "status";
  }
  get #order(): string | null {
    return this.getAttribute("order");
  }
  get #size(): number {
    return Math.max(1, Number(this.getAttribute("page-size") ?? 20) || 20);
  }

  connectedCallback(): void {
    if (!this.#built) this.#build();
    if (!this.#given) {
      this.#cleanups.push(
        consume<UiDataClient>(this, "data", (d) => {
          this.#client = d.peek();
          this.#reload();
        }),
      );
    }
    this.#reload();
  }

  disconnectedCallback(): void {
    this.#cleanups.splice(0).forEach((c) => c());
    this.#watch?.();
    this.#watch = null;
  }

  attributeChangedCallback(name: string, old: string | null, now: string | null): void {
    if (!this.#built || old === now) return;
    if (["resource", "group", "order", "columns", "page-size"].includes(name)) this.#reload();
    else this.#render();
  }

  #build(): void {
    this.#built = true;
    this.classList.add("ui-kanban");
    this.setAttribute("role", "region");
    this.#status = el("p", { class: "ui-kanban__status", hidden: true });
    this.#status.setAttribute("role", "status");
    this.#board = el("div", { class: "ui-kanban__board" });
    this.#live = el("p", { class: "ui-visually-hidden" });
    this.#live.setAttribute("aria-live", "polite");
    this.replaceChildren(this.#status, this.#board, this.#live);
    this.#cleanups.push(
      transferable(this.#board, {
        list: ".ui-kanban__cards",
        item: ".ui-kanban__item",
        ghostClass: "ui-kanban__ghost",
        markerClass: "ui-kanban__marker",
        onDrop: (item, _from, to, index) => {
          if (this.hasAttribute("readonly")) return;
          const column = to.closest<HTMLElement>(".ui-kanban__column")?.dataset["uiColumn"];
          if (column !== undefined) this.#move(item.dataset["uiId"]!, column, index);
        },
      }),
    );
    this.#board.addEventListener("keydown", (e) => this.#key(e));
  }

  #say(text: string): void {
    this.#status.textContent = text;
    this.#status.hidden = !text;
  }

  /** Reads every column again (keeping as many cards as each showed). */
  #reload(): void {
    if (!this.#built || !this.isConnected) return;
    const columns = this.columns;
    if (this.#records) {
      const lists = new Map<string, UiRecord[]>(columns.map((c) => [keyOf(c.value), []]));
      for (const r of this.#records) lists.get(keyOf(r[this.#group]))?.push(r);
      const order = this.#order;
      for (const [k, items] of lists) {
        if (order) items.sort((a, b) => Number(a[order] ?? 0) - Number(b[order] ?? 0));
        this.#state.set(k, { items, total: items.length, loading: false });
      }
      this.#render();
      return;
    }
    const client = this.#client;
    const resource = this.getAttribute("resource");
    if (!client || !resource) return this.#render();
    // Saved elsewhere (or here): read again.
    this.#watch?.();
    let first = true;
    this.#watch = effect(() => {
      client.revision(resource).value;
      if (first) {
        first = false;
        return;
      }
      // While a move is being saved, read once the saves are done.
      if (this.#saving.size) this.#stale = true;
      else this.#readAll(client, resource);
    });
    this.#readAll(client, resource);
  }

  #readAll(client: UiDataClient, resource: string): void {
    const request = ++this.#request;
    for (const c of this.columns) {
      const k = keyOf(c.value);
      const had = this.#state.get(k);
      this.#state.set(k, { items: had?.items ?? [], total: had?.total ?? 0, loading: true });
      this.#read(client, resource, c, 0, Math.max(this.#size, had?.items.length ?? 0), request);
    }
    this.#render();
  }

  #read(client: UiDataClient, resource: string, c: UiKanbanColumn, offset: number, limit: number, request: number): void {
    const k = keyOf(c.value);
    const order = this.#order;
    const filter = { [this.#group]: c.value === null ? { null: true } : { eq: c.value } };
    client.list(resource, { offset, limit, filter, ...(order ? { sort: `${order},id` } : {}) }).then(
      (page) => {
        if (request !== this.#request) return;
        const had = this.#state.get(k);
        const items = offset ? [...(had?.items ?? []), ...page.items] : page.items;
        this.#state.set(k, { items, total: page.total ?? items.length, loading: false });
        if (!this.#saving.size) this.#versions.clear();
        this.#say("");
        this.#render();
      },
      (err: unknown) => {
        if (request !== this.#request || (err as Error)?.name === "AbortError") return;
        const had = this.#state.get(k);
        if (had) had.loading = false;
        this.#say(t(localeOf(this), "ui.kanban.failed"));
        this.#render();
      },
    );
  }

  #more(c: UiKanbanColumn): void {
    const client = this.#client;
    const resource = this.getAttribute("resource");
    const s = this.#state.get(keyOf(c.value));
    if (!client || !resource || !s || s.loading) return;
    s.loading = true;
    this.#read(client, resource, c, s.items.length, this.#size, this.#request);
    this.#render();
  }

  #card(r: UiRecord, columnLabel: string): HTMLElement {
    const titleField = this.getAttribute("card-title") || "title";
    const fields = (this.getAttribute("card-fields") ?? "").split(",").map((f) => f.trim()).filter(Boolean);
    const title = String(r[titleField] ?? r["id"]);
    const b = el("button", { class: "ui-kanban__card", type: "button" }, el("span", { class: "ui-kanban__title" }, title));
    for (const f of fields) {
      const v = r[f];
      if (v !== undefined && v !== null && v !== "") b.append(el("span", { class: "ui-kanban__field", "data-ui-field": f }, String(v)));
    }
    b.setAttribute("aria-roledescription", t(localeOf(this), "ui.kanban.card"));
    b.addEventListener("click", () => this.dispatchEvent(new CustomEvent("ui-card-open", { detail: { record: r, column: columnLabel }, bubbles: true })));
    const li = el("li", { class: "ui-kanban__item", "data-ui-id": String(r["id"]) }, b);
    return li;
  }

  #render(): void {
    if (!this.#built) return;
    const locale = localeOf(this);
    this.setAttribute("aria-label", this.getAttribute("label") ?? t(locale, "ui.kanban.label"));
    const focused = (document.activeElement as HTMLElement | null)?.closest<HTMLElement>(".ui-kanban__item")?.dataset["uiId"];
    const scroll = this.#board.scrollLeft;
    const columns = this.columns.map((c, i) => {
      const k = keyOf(c.value);
      const s = this.#state.get(k) ?? { items: [], total: 0, loading: false };
      const id = `${this.id || "ui-kanban"}-col-${i}`;
      const state = limitState(s.total, c.limit);
      const count = el("span", { class: "ui-kanban__count" }, c.limit ? t(locale, "ui.kanban.countOf", { n: s.total, limit: c.limit }) : String(s.total));
      const head = el("h3", { class: "ui-kanban__head", id }, el("span", { class: "ui-kanban__name" }, c.label), count);
      const list = el("ul", { class: "ui-kanban__cards" }, ...s.items.map((r) => this.#card(r, c.label)));
      list.setAttribute("aria-labelledby", id);
      const col = el("section", { class: "ui-kanban__column", "data-ui-column": k }, head);
      col.setAttribute("aria-labelledby", id);
      if (state) col.dataset["uiLimit"] = state;
      if (state === "over") head.append(el("span", { class: "ui-kanban__over" }, t(locale, "ui.kanban.over", { limit: c.limit! })));
      col.append(list);
      if (!s.items.length && !s.loading) list.append(el("li", { class: "ui-kanban__empty" }, t(locale, "ui.kanban.empty")));
      const left = s.total - s.items.length;
      if (left > 0 && !this.#records) {
        const more = el("button", { class: "ui-button ui-kanban__more", type: "button", "data-ui-size": "small" }, t(locale, "ui.kanban.more", { n: Math.min(left, this.#size) }));
        if (s.loading) more.setAttribute("aria-disabled", "true");
        more.addEventListener("click", () => this.#more(c));
        col.append(more);
      }
      if (s.loading) col.setAttribute("aria-busy", "true");
      return col;
    });
    this.#board.replaceChildren(...columns);
    this.#board.scrollLeft = scroll;
    if (this.hasAttribute("readonly")) this.#board.removeAttribute("data-ui-movable");
    else this.#board.dataset["uiMovable"] = "";
    if (focused) this.#board.querySelector<HTMLElement>(`.ui-kanban__item[data-ui-id="${CSS.escape(focused)}"] button`)?.focus();
  }

  #key(e: KeyboardEvent): void {
    const item = (e.target as Element).closest<HTMLElement>(".ui-kanban__item");
    const col = item?.closest<HTMLElement>(".ui-kanban__column");
    if (!item || !col) return;
    const rtl = getComputedStyle(this).direction === "rtl";
    const across = { ArrowLeft: rtl ? 1 : -1, ArrowRight: rtl ? -1 : 1 }[e.key];
    const down = { ArrowUp: -1, ArrowDown: 1 }[e.key];
    if (across === undefined && down === undefined) return;
    const cols = [...this.#board.querySelectorAll<HTMLElement>(".ui-kanban__column")];
    const c = cols.indexOf(col);
    const items = [...col.querySelectorAll<HTMLElement>(".ui-kanban__item")];
    const i = items.indexOf(item);
    e.preventDefault();
    if (!e.altKey) {
      // Arrows go from card to card: up and down in a column, across to the same place in the next.
      if (down !== undefined) items[i + down]?.querySelector("button")?.focus();
      else {
        const next = cols[c + across!]?.querySelectorAll<HTMLElement>(".ui-kanban__item button");
        if (next?.length) next[Math.min(i, next.length - 1)]?.focus();
      }
      return;
    }
    if (this.hasAttribute("readonly")) return;
    const id = item.dataset["uiId"]!;
    if (down !== undefined) {
      const to = i + down;
      if (to >= 0 && to < items.length) this.#move(id, col.dataset["uiColumn"]!, to);
    } else {
      const next = cols[c + across!];
      if (next) this.#move(id, next.dataset["uiColumn"]!, Math.min(i, next.querySelectorAll(".ui-kanban__item").length));
    }
  }

  /** Card `id` to column `to` at `index` (among that column's other cards). */
  #move(id: string, to: string, index: number): void {
    const locale = localeOf(this);
    const lists = new Map([...this.#state].map(([k, s]) => [k, s.items]));
    const from = [...lists].find(([, items]) => items.some((r) => String(r["id"]) === id))?.[0];
    if (from === undefined) return;
    const record = lists.get(from)!.find((r) => String(r["id"]) === id)!;
    const moved = moveItem(lists, record, to, index);
    if (!moved) return;
    const target = moved.get(to)!;
    const at = target.indexOf(record);
    if (from === to && lists.get(from)!.indexOf(record) === at) return;
    const column = this.columns.find((c) => keyOf(c.value) === to);
    if (!column) return;
    const order = this.#order;
    const rank = order ? rankBetween(target[at - 1]?.[order] as number | undefined, target[at + 1]?.[order] as number | undefined) : undefined;
    const fromColumn = this.columns.find((c) => keyOf(c.value) === from);
    const detail = { record, from: fromColumn?.value ?? null, to: column.value, index: at, ...(rank !== undefined ? { rank } : {}) };
    if (!this.dispatchEvent(new CustomEvent("ui-card-move", { detail, bubbles: true, cancelable: true }))) return;
    const change: UiRecord = { [this.#group]: column.value, ...(order && rank !== undefined ? { [order]: rank } : {}) };
    const updated = { ...record, ...change };
    target[at] = updated;
    for (const [k, items] of moved) {
      const s = this.#state.get(k) ?? { items: [], total: 0, loading: false };
      const delta = k === to && from !== to ? 1 : k === from && from !== to ? -1 : 0;
      this.#state.set(k, { ...s, items, total: s.total + delta });
    }
    if (this.#records) this.#records = this.#records.map((r) => (r === record ? updated : r));
    this.#render();
    this.#board.querySelector<HTMLElement>(`.ui-kanban__item[data-ui-id="${CSS.escape(id)}"] button`)?.focus();
    const titleField = this.getAttribute("card-title") || "title";
    this.#live.textContent = t(locale, "ui.kanban.moved", { title: String(record[titleField] ?? id), column: column.label, pos: at + 1, n: target.length });
    const client = this.#client;
    const resource = this.getAttribute("resource");
    if (this.#records || !client || !resource) return;
    const key = record["id"];
    const done = (this.#saving.get(key) ?? Promise.resolve()).then(async () => {
      try {
        const saved = await client.patch(resource, { ...record, version: this.#versions.get(key) ?? record["version"] }, change);
        this.#versions.set(key, saved["version"]);
      } catch {
        this.#versions.delete(key);
        this.#say(t(locale, "ui.kanban.notSaved", { title: String(record[titleField] ?? id) }));
        this.#saving.delete(key);
        this.#readAll(client, resource);
      }
    });
    this.#saving.set(key, done);
    void done.then(() => {
      if (this.#saving.get(key) === done) this.#saving.delete(key);
      if (!this.#saving.size && this.#stale) {
        this.#stale = false;
        this.#readAll(client, resource);
      }
    });
  }
}

if (!customElements.get("ui-kanban")) customElements.define("ui-kanban", UiKanban);
