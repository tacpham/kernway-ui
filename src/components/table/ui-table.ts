/**
 * <ui-table>: rows of a resource, read from the server in one of two modes (components.md 2.2):
 * - `pages`: numbered pages, one request each (`page`, `size`);
 * - `infinite`: rows are appended as the person scrolls near the end (`offset`, `limit`), with a
 *   "Load more" button for keyboards and screen readers. Sort, search or a filter start over at
 *   offset 0; a write to the resource re-reads the rows already shown, in one request.
 * Set it with `x-ui-table.mode` or the `mode` property (switchable at run time).
 *
 *   table.data = client;           // a UiDataClient (or found through context)
 *   table.schema = ordersSchema;   // `resource`, properties and `x-ui-table`
 *
 * - Sort, search (`q`) and column filters run on the server; typing waits 300 ms and cancels the
 *   request it replaces.
 * - Selection (`selection: "multi"`): row checkboxes, a three-state header box, Shift for a range,
 *   and "select all N matching rows" kept as `{ all, q, filter, except }`, never as N ids.
 * - `rowClick: "open"` + `detailRoute`: the row's first cell is a real link (Ctrl/Cmd/middle click
 *   open a tab); a click elsewhere on the row follows it. `ui-row-open` { id, row, href } comes
 *   first and can be cancelled (open in a drawer instead).
 * - Keyboard: the WAI-ARIA grid pattern (arrows, Home/End, Ctrl+Home/End, PageUp/PageDown), Space
 *   selects the row, Enter opens it.
 * - In a narrow container each row becomes a card (CSS only).
 * - Columns: a "Columns" menu shows or hides each one; the choice is kept per resource in a
 *   `UiStateStore` (`stateStore`, default localStorage).
 * - Row actions (`x-ui-table.rowActions`): a `⋯` button at the end of each row, a right click on the
 *   row, or Shift+F10 / the menu key opens them; `confirm` ones ask first; `roles` filters them by the
 *   `roles` property.
 * - Export: CSV / TSV / JSON / the clipboard, of the selected rows, the rows shown, or all matching
 *   rows (up to 10,000; more is a server job). `bulkActions` puts buttons in the selection bar; one
 *   named "export" opens the export menu for the selection.
 * Events: `ui-row-open`, `ui-selection-change` { count, request }, `ui-row-action` { name, id, row },
 * `ui-bulk-action` { name, count, request }.
 */
import { effect, signal, untrack, type UiCleanup } from "../../core/signal.ts";
import type { UiDataClient } from "../../data/client.ts";
import { uiCommands } from "../../dom/command.ts";
import type { UiId, UiPage, UiRecord } from "../../data/types.ts";
import type { UiSchema } from "../../schema/types.ts";
import { consume } from "../../dom/context.ts";
import { el, uid } from "../../dom/field-element.ts";
import { localeOf, t } from "../../dom/i18n.ts";
import { localStateStore, type UiStateStore } from "../../dom/state-store.ts";
import { badge, toneFor } from "../badge/ui-badge.ts";
import { uiConfirm } from "../confirm/ui-confirm.ts";
import { openMenu } from "../menu/ui-menu.ts";
import {
  allowedActions, cellText, columnsFrom, filterParam, hiddenColumns, nextSort, routeFor, sortParam, tableSpec, UiSelection,
  type UiResolvedColumn, type UiRowAction, type UiSortKey,
} from "./table-model.ts";
import { pagerParts, sizeButtons } from "../pagination/pager.ts";
import { syncTableUrl, tableUrlQuery } from "./table-url.ts";

interface Query {
  page: number;
  size: number;
  sort: UiSortKey[];
  q: string;
  filters: Record<string, string>;
}

export class UiTable extends HTMLElement {
  /** Commands it answers to (`command="--reload"`, architecture.md 4.5). */
  static readonly commands = ["reload", "export", "clear-selection"];
  readonly #id = uid("ui-table");
  readonly #schema = signal<UiSchema | null>(null);
  readonly #client = signal<UiDataClient | null>(null);
  readonly #query = signal<Query>({ page: 1, size: 20, sort: [], q: "", filters: {} });
  readonly #result = signal<{ state: "loading" | "ready" | "failed"; page: UiPage | null }>({ state: "loading", page: null });
  readonly #selection = new UiSelection();
  readonly #selectionVersion = signal(0);
  readonly #current = signal<UiId | null>(null);
  readonly #mode = signal<"pages" | "infinite">("pages");
  readonly #more = signal<"idle" | "loading" | "failed">("idle");
  #moreController: AbortController | null = null;
  #sentinel!: HTMLElement;
  #sentinelSeen = false;
  #observer: IntersectionObserver | null = null;
  /** The query the rows shown answer: a re-read of the same query keeps how many are loaded. */
  #shownFor = "";
  #cleanups: UiCleanup[] = [];
  #stopData: UiCleanup = () => {};
  #controller: AbortController | null = null;
  #timer: ReturnType<typeof setTimeout> | undefined;
  #reload = signal(0);
  #typing = false;
  #built = false;
  /** Every column of the schema, and those shown (not hidden by the person). */
  #allColumns: UiResolvedColumn[] = [];
  #columns: UiResolvedColumn[] = [];
  #hidden = new Set<string>();
  readonly #columnsVersion = signal(0);
  #stateStore: UiStateStore = localStateStore;
  #roles: string[] | null = null;
  #columnsButton!: HTMLButtonElement;
  #exportButton!: HTMLButtonElement;
  #note!: HTMLElement;
  #rows: UiRecord[] = [];

  // parts
  #search!: HTMLInputElement;
  #clear!: HTMLButtonElement;
  #bulk!: HTMLElement;
  #grid!: HTMLTableElement;
  #head!: HTMLTableSectionElement;
  #body!: HTMLTableSectionElement;
  #status!: HTMLElement;
  #pager!: HTMLElement;

  get schema(): UiSchema | null {
    return this.#schema.peek();
  }
  set schema(s: UiSchema | null) {
    this.#allColumns = s ? columnsFrom(s) : [];
    this.#hidden = hiddenColumns(this.#allColumns, s ? this.#stateStore.get(this.#columnsKey(s)) : undefined);
    this.#applyColumns();
    if (s) this.#mode.value = tableSpec(s).mode === "infinite" ? "infinite" : "pages";
    if (s) {
      this.#query.value = tableUrlQuery(s, this.#allColumns, location.search) ?? { ...this.#query.peek(), size: tableSpec(s).pageSize, sort: [], filters: {}, page: 1 };
      if (this.#built) this.#search.value = this.#query.peek().q;
    }
    this.#selection.clear();
    this.#schema.value = s;
  }

  get data(): UiDataClient | null {
    return this.#client.peek();
  }
  set data(c: UiDataClient | null) {
    this.#client.value = c;
  }

  /** Where the person's column choice is kept (default: localStorage). */
  get stateStore(): UiStateStore {
    return this.#stateStore;
  }
  set stateStore(store: UiStateStore) {
    this.#stateStore = store;
    const s = this.#schema.peek();
    if (s) {
      this.#hidden = hiddenColumns(this.#allColumns, store.get(this.#columnsKey(s)));
      this.#applyColumns();
    }
  }

  /** The person's roles, for `rowActions[].roles`; null (default) shows every action. */
  get roles(): string[] | null {
    return this.#roles;
  }
  set roles(r: string[] | null) {
    this.#roles = r;
    this.#headFor = null;
    this.#columnsVersion.value++;
  }

  /** `pages` (numbered) or `infinite` (appended on scroll, by offset). */
  get mode(): "pages" | "infinite" {
    return this.#mode.peek();
  }
  set mode(m: "pages" | "infinite") {
    if (m === this.#mode.peek()) return;
    this.#query.value = { ...this.#query.peek(), page: 1 };
    this.#mode.value = m;
  }

  /** The row open elsewhere (a detail pane): marked with `aria-current`. */
  get current(): UiId | null {
    return this.#current.peek();
  }
  set current(id: UiId | null) {
    this.#current.value = id;
  }

  /** The current selection, in the form the server takes (backend-contract.md 2.2). */
  get selection(): UiSelection {
    return this.#selection;
  }

  /** Reads the current page again. */
  reload(): void {
    this.#reload.value++;
  }

  connectedCallback(): void {
    if (!this.#built) this.#build();
    // Near the end (within 25% of the screen) in infinite mode: load the next rows.
    this.#observer = new IntersectionObserver(
      (entries) => {
        this.#sentinelSeen = entries.some((e) => e.isIntersecting);
        if (this.#sentinelSeen) this.#loadMore();
      },
      { rootMargin: "0px 0px 25% 0px" },
    );
    this.#observer.observe(this.#sentinel);
    if (!this.#client.peek()) this.#stopData = consume<UiDataClient>(this, "data", (d) => (this.#client.value = d.peek()));
    this.#cleanups.push(
      effect(() => this.#load()),
      syncTableUrl(this.#schema, this.#query, () => this.#allColumns, () => this.#typing, (q) => {
        this.#search.value = q.q;
        this.#head.querySelectorAll<HTMLInputElement>(".ui-table__filter").forEach((i) => (i.value = q.filters[i.dataset["field"] ?? ""] ?? ""));
      }),
      effect(() => {
        this.#result.value;
        this.#selectionVersion.value;
        this.#current.value;
        this.#more.value;
        this.#mode.value;
        this.#columnsVersion.value;
        untrack(() => this.#render());
      }),
    );
  }

  disconnectedCallback(): void {
    this.#stopData();
    this.#cleanups.splice(0).forEach((c) => c());
    this.#controller?.abort();
    this.#moreController?.abort();
    this.#observer?.disconnect();
    clearTimeout(this.#timer);
  }

  get #locale(): string {
    return localeOf(this);
  }

  #build(): void {
    this.#built = true;
    uiCommands(this, {
      reload: () => this.reload(),
      // The export menu opens at the button that asked, else at the table's own.
      export: (source) => this.#exportMenu(source instanceof HTMLElement ? source : this.#exportButton),
      "clear-selection": () => this.clearSelection(),
    });
    this.classList.add("ui-table");
    const locale = this.#locale;
    this.#search = el("input", { type: "search", class: "ui-control ui-table__search" });
    this.#search.setAttribute("aria-label", t(locale, "ui.table.search"));
    this.#search.placeholder = `${t(locale, "ui.table.search")}…`;
    this.#search.setAttribute("aria-controls", `${this.#id}-grid`);
    this.#search.value = this.#query.peek().q;
    this.#search.addEventListener("input", () => this.#change({ q: this.#search.value }, true));
    this.#clear = el("button", { type: "button", class: "ui-button ui-table__button", hidden: true });
    this.#clear.addEventListener("click", () => {
      this.#search.value = "";
      this.#head.querySelectorAll<HTMLInputElement>(".ui-table__filter").forEach((i) => (i.value = ""));
      this.#change({ q: "", filters: {} }, false);
    });
    this.#columnsButton = el("button", { type: "button", class: "ui-button ui-table__button ui-table__columns" }, t(locale, "ui.table.columns"));
    this.#columnsButton.setAttribute("aria-haspopup", "menu");
    this.#columnsButton.setAttribute("aria-expanded", "false");
    this.#columnsButton.addEventListener("click", () => this.#columnsMenu());
    this.#exportButton = el("button", { type: "button", class: "ui-button ui-table__button ui-table__export" }, t(locale, "ui.table.export"));
    this.#exportButton.setAttribute("aria-haspopup", "menu");
    this.#exportButton.setAttribute("aria-expanded", "false");
    this.#exportButton.addEventListener("click", () => this.#exportMenu(this.#exportButton));
    // Outcomes of an export, read out without moving focus.
    this.#note = el("span", { class: "ui-table__note" });
    this.#note.setAttribute("role", "status");
    const toolbar = el("div", { class: "ui-table__toolbar" }, this.#search, this.#clear, this.#columnsButton, this.#exportButton, this.#note);
    this.#bulk = el("div", { class: "ui-table__bulk", hidden: true });
    this.#bulk.setAttribute("role", "status");
    this.#grid = el("table", { class: "ui-table__grid", id: `${this.#id}-grid` });
    this.#grid.setAttribute("role", "grid");
    this.#head = el("thead");
    this.#body = el("tbody");
    this.#grid.append(this.#head, this.#body);
    this.#grid.addEventListener("keydown", (e) => this.#key(e));
    this.#grid.addEventListener("click", (e) => this.#click(e));
    this.#grid.addEventListener("auxclick", (e) => this.#click(e));
    this.#grid.addEventListener("focusin", (e) => this.#roving(e.target as HTMLElement));
    this.#grid.addEventListener("contextmenu", (e) => {
      const tr = (e.target as HTMLElement).closest<HTMLElement>("tbody tr[data-index]");
      // Shift + right click keeps the browser's own menu (copy, inspect).
      if (!tr || e.shiftKey || !this.#actions().length) return;
      e.preventDefault();
      this.#rowMenu(Number(tr.dataset["index"]), { x: e.clientX, y: e.clientY });
    });
    const scroll = el("div", { class: "ui-table__scroll" }, this.#grid);
    this.#status = el("div", { class: "ui-table__status" });
    this.#status.setAttribute("role", "status");
    this.#pager = el("nav", { class: "ui-pagination ui-table__pager" });
    // Inside the scroll box: with a fixed-height table it is seen only when scrolled to the end.
    this.#sentinel = el("div", { class: "ui-table__sentinel" });
    this.#sentinel.setAttribute("aria-hidden", "true");
    scroll.append(this.#sentinel);
    this.append(toolbar, this.#bulk, scroll, this.#status, this.#pager);
  }

  /** A query change; text changes wait 300 ms. Sort, filter or search go back to page 1. */
  #change(patch: Partial<Query>, debounce: boolean): void {
    clearTimeout(this.#timer);
    this.#typing = debounce;
    const apply = (): void => {
      const next = { ...this.#query.peek(), ...patch };
      if (!("page" in patch)) next.page = 1;
      this.#query.value = next;
    };
    if (debounce) this.#timer = setTimeout(apply, 300);
    else apply();
  }

  #load(): void {
    const schema = this.#schema.value;
    const client = this.#client.value;
    const q = this.#query.value;
    const mode = this.#mode.value;
    this.#reload.value;
    const resource = (schema as Record<string, unknown> | null)?.["resource"] as string | undefined;
    if (!schema || !client || !resource) return;
    client.revision(resource).value;
    untrack(() => {
      this.#controller?.abort(new Error("replaced by a newer query"));
      this.#moreController?.abort(new Error("replaced by a newer query"));
      this.#more.value = "idle";
      const controller = (this.#controller = new AbortController());
      const base = this.#base(q);
      const key = `${mode}|${JSON.stringify(base)}|${q.size}`;
      const shown = this.#result.peek().page?.items.length ?? 0;
      // Infinite: the same query read again (a save, a retry) keeps the rows already shown.
      const limit = mode === "infinite" && key === this.#shownFor ? Math.min(500, Math.max(q.size, shown)) : q.size;
      this.#result.value = { state: "loading", page: this.#result.peek().page };
      const query = mode === "infinite" ? { ...base, offset: 0, limit } : { ...base, page: q.page, size: q.size };
      client.list(resource, query, { signal: controller.signal }).then(
        (page) => {
          if (controller.signal.aborted) return;
          this.#shownFor = key;
          this.#result.value = { state: "ready", page };
          this.#afterAppend();
        },
        () => {
          if (!controller.signal.aborted) this.#result.value = { state: "failed", page: null };
        },
      );
    });
  }

  /** Sort, search and filters in the contract's shape. */
  #base(q: Query): { sort?: string; q?: string; filter?: ReturnType<typeof filterParam> } {
    const filter = filterParam(q.filters);
    return { ...(q.sort.length ? { sort: sortParam(q.sort) } : {}), ...(q.q ? { q: q.q } : {}), ...(Object.keys(filter).length ? { filter } : {}) };
  }

  /** Infinite mode: the next `size` rows after those shown, appended. */
  #loadMore(): void {
    const schema = this.#schema.peek();
    const client = this.#client.peek();
    const resource = (schema as Record<string, unknown> | null)?.["resource"] as string | undefined;
    const { state, page } = this.#result.peek();
    if (this.#mode.peek() !== "infinite" || !client || !resource || state !== "ready" || !page) return;
    if (this.#more.peek() === "loading" || page.items.length >= (page.total ?? Infinity)) return;
    const q = this.#query.peek();
    const controller = (this.#moreController = new AbortController());
    this.#more.value = "loading";
    client.list(resource, { ...this.#base(q), offset: page.items.length, limit: q.size }, { signal: controller.signal }).then(
      (next) => {
        if (controller.signal.aborted) return;
        // Rows may have moved between requests: skip any already shown.
        const seen = new Set(page.items.map((r) => String(this.#key_(r))));
        const items = [...page.items, ...next.items.filter((r) => !seen.has(String(this.#key_(r))))];
        const total = next.items.length < q.size ? items.length : (next.total ?? page.total);
        this.#result.value = { state: "ready", page: { ...next, items, ...(total !== undefined ? { total } : {}) } };
        this.#more.value = "idle";
        this.#afterAppend();
      },
      () => {
        if (!controller.signal.aborted) this.#more.value = "failed";
      },
    );
  }

  /** The end is still in sight after new rows (a tall screen, short rows): keep loading. */
  #afterAppend(): void {
    if (this.#mode.peek() !== "infinite") return;
    requestAnimationFrame(() => {
      if (this.#sentinelSeen) this.#loadMore();
    });
  }

  #key_(row: UiRecord): UiId {
    return row[tableSpec(this.#schema.peek() ?? {}).rowKey] as UiId;
  }

  // --- columns and row actions ----------------------------------------------------------------

  #columnsKey(s: UiSchema): string {
    return `ui-table:${String((s as Record<string, unknown>)["resource"] ?? s.title ?? "")}:hidden`;
  }

  /** The shown columns from `#hidden`; the header is rebuilt, a hidden column's filter dropped. */
  #applyColumns(): void {
    this.#columns = this.#allColumns.filter((c) => !this.#hidden.has(c.field));
    this.#headFor = null;
    const filters = this.#query.peek().filters;
    if (Object.keys(filters).some((f) => this.#hidden.has(f))) {
      this.#change({ filters: Object.fromEntries(Object.entries(filters).filter(([f]) => !this.#hidden.has(f))) }, false);
    }
    this.#columnsVersion.value++;
  }

  #columnsMenu(): void {
    const s = this.#schema.peek();
    if (!s) return;
    void import("./table-menus.ts").then(({ openColumnsMenu }) =>
      openColumnsMenu(this.#columnsButton, this.#locale, this.#allColumns, this.#hidden, (next, save) => {
        this.#hidden = next;
        this.#stateStore.set(this.#columnsKey(s), save ? [...next] : undefined);
        this.#applyColumns();
      }),
    );
  }

  /** The row actions this person may use. */
  #actions(): UiRowAction[] {
    return allowedActions(tableSpec(this.#schema.peek() ?? {}).rowActions ?? [], this.#roles);
  }

  #rowName(row: UiRecord): string {
    const first = this.#allColumns[0];
    return (first ? cellText(row[first.field], first, this.#locale) : "") || String(this.#key_(row));
  }

  /** The `⋯` menu of row `index`, by its button or at the pointer. */
  #rowMenu(index: number, at?: { x: number; y: number }): void {
    const row = this.#rows[index];
    const button = this.#body.querySelector<HTMLElement>(`tr[data-index="${index}"] .ui-table__more`);
    if (!row || !button) return;
    const locale = this.#locale;
    const actions = this.#actions();
    const label = (a: UiRowAction): string => (a.label ? t(locale, a.label) : a.name ?? "");
    openMenu({
      anchor: button,
      ...(at ? { at } : {}),
      label: t(locale, "ui.table.rowActions", { row: this.#rowName(row) }),
      items: actions.map((a) => (a.type === "separator" ? { type: "separator" as const } : { label: label(a), ...(a.name ? { name: a.name } : {}), ...(a.danger ? { danger: true } : {}) })),
      onPick: (_item, i) => {
        const action = actions[i];
        if (action) void this.#runAction(action, row, label(action));
      },
    });
  }

  async #runAction(action: UiRowAction, row: UiRecord, label: string): Promise<void> {
    const name = this.#rowName(row);
    if (action.confirm) {
      const locale = this.#locale;
      const ok = await uiConfirm(this, { title: t(locale, "ui.table.confirm", { action: label, row: name }), message: t(locale, "ui.confirm.irreversible"), confirm: label, ...(action.danger ? { danger: true } : {}) });
      if (!ok) return;
    }
    this.dispatchEvent(new CustomEvent("ui-row-action", { bubbles: true, detail: { name: action.name, id: this.#key_(row), row } }));
  }

  // --- export and bulk actions -------------------------------------------------------------------

  /** The export menu, from a module loaded on first use (it is not needed to show rows). */
  #exportMenu(anchor: HTMLElement, onlySelected = false): void {
    const schema = this.#schema.peek();
    const client = this.#client.peek();
    const resource = (schema as Record<string, unknown> | null)?.["resource"] as string | undefined;
    if (!schema || !client || !resource) return;
    const q = this.#query.peek();
    const total = this.#result.peek().page?.total;
    const offered = tableSpec(schema).export;
    void import("./table-menus.ts").then(({ openExportMenu }) =>
      openExportMenu(
        {
          element: this,
          locale: this.#locale,
          resource,
          client,
          columns: this.#columns,
          rows: this.#rows,
          ...(total !== undefined ? { total } : {}),
          selected: onlySelected ? -1 : this.#selection.count(total ?? this.#rows.length),
          selection: this.#selection.request(q.q || undefined, filterParam(q.filters)),
          base: this.#base(q),
          key: (r) => this.#key_(r),
          ...(offered ? { formats: offered } : {}),
          note: this.#note,
        },
        anchor,
      ),
    );
  }

  /** The selection bar's buttons: `bulkActions` the person may use. */
  #bulkButtons(count: number): HTMLElement[] {
    const locale = this.#locale;
    const spec = tableSpec(this.#schema.peek() ?? {});
    const actions = allowedActions((spec.bulkActions ?? []).map((a) => (typeof a === "string" ? { name: a, label: `ui.action.${a}`, ...(a === "delete" ? { danger: true, confirm: true } : {}) } : a)), this.#roles);
    return actions
      .filter((a) => a.type !== "separator")
      .map((a) => {
        const label = a.label ? t(locale, a.label) : a.name ?? "";
        const b = el("button", { type: "button", class: "ui-button ui-table__button" }, label);
        if (a.danger) b.dataset["uiDanger"] = "";
        if (a.name === "export") {
          b.textContent = t(locale, "ui.table.export");
          b.setAttribute("aria-haspopup", "menu");
          b.setAttribute("aria-expanded", "false");
          b.addEventListener("click", () => this.#exportMenu(b, true));
          return b;
        }
        b.addEventListener("click", () => void this.#bulk_(a, label, count));
        return b;
      });
  }

  async #bulk_(action: UiRowAction, label: string, count: number): Promise<void> {
    const locale = this.#locale;
    const q = this.#query.peek();
    if (action.confirm) {
      const rows = t(locale, "ui.table.rows", { count: new Intl.NumberFormat(locale).format(count) });
      const ok = await uiConfirm(this, { title: t(locale, "ui.table.confirm", { action: label, row: rows }), message: t(locale, "ui.confirm.irreversible"), confirm: label, ...(action.danger ? { danger: true } : {}) });
      if (!ok) return;
    }
    this.dispatchEvent(new CustomEvent("ui-bulk-action", { bubbles: true, detail: { name: action.name, count, request: this.#selection.request(q.q || undefined, filterParam(q.filters)) } }));
  }

  /** Clears the selection (after a bulk action ran, say). */
  clearSelection(): void {
    this.#select(() => this.#selection.clear());
  }

  // --- drawing --------------------------------------------------------------------------------

  #headFor: UiSchema | null = null;

  #buildHead(schema: UiSchema): void {
    this.#headFor = schema;
    const locale = this.#locale;
    const multi = tableSpec(schema).selection === "multi";
    const headRow = el("tr");
    headRow.setAttribute("aria-rowindex", "1");
    if (multi) {
      const all = el("input", { type: "checkbox", class: "ui-table__check" });
      all.setAttribute("aria-label", t(locale, "ui.table.selectAll"));
      all.dataset["uiAction"] = "select-page";
      const th = el("th", { class: "ui-table__select" }, all);
      th.setAttribute("role", "columnheader");
      headRow.append(th);
    }
    for (const c of this.#columns) {
      const th = el("th", { scope: "col" });
      th.setAttribute("role", "columnheader");
      if (c.schema.type === "number" || c.schema.type === "integer") th.classList.add("ui-table__num");
      if (c["x-ui-sortable"]) {
        const b = el("button", { type: "button", class: "ui-table__sort" }, c.title);
        b.dataset["uiAction"] = "sort";
        b.dataset["field"] = c.field;
        const mark = el("span", { class: "ui-table__sort-mark" });
        mark.setAttribute("aria-hidden", "true");
        b.append(mark);
        th.append(b);
      } else th.textContent = c.title;
      headRow.append(th);
    }
    const actions = this.#actions().length > 0;
    if (actions) {
      const th = el("th", { class: "ui-table__actions" }, el("span", { class: "ui-visually-hidden" }, t(locale, "ui.table.actions")));
      th.setAttribute("role", "columnheader");
      headRow.append(th);
    }
    const rows: HTMLTableRowElement[] = [headRow];
    if (this.#columns.some((c) => c["x-ui-filterable"])) {
      const fr = el("tr", { class: "ui-table__filters" });
      fr.setAttribute("aria-rowindex", "2");
      if (multi) fr.append(el("td"));
      for (const c of this.#columns) {
        const td = el("td");
        if (c["x-ui-filterable"]) {
          td.setAttribute("role", "gridcell");
          const input = el("input", { type: "search", class: "ui-control ui-table__filter" });
          input.dataset["field"] = c.field;
          input.value = this.#query.peek().filters[c.field] ?? "";
          input.setAttribute("aria-label", t(locale, "ui.table.filter", { column: c.title }));
          input.addEventListener("input", () => this.#change({ filters: { ...this.#query.peek().filters, [c.field]: input.value } }, true));
          td.append(input);
        }
        fr.append(td);
      }
      if (actions) fr.append(el("td"));
      rows.push(fr);
    }
    this.#head.replaceChildren(...rows);
  }

  #render(): void {
    const schema = this.#schema.peek();
    if (!schema) return;
    const spec = tableSpec(schema);
    const locale = this.#locale;
    const q = this.#query.peek();
    const { state, page } = this.#result.peek();
    const multi = spec.selection === "multi";
    const actions = this.#actions().length > 0;
    this.#rows = page?.items ?? [];
    const total = page?.total ?? this.#rows.length;
    const ids = this.#rows.map((r) => this.#key_(r));
    const focused = this.contains(document.activeElement) ? this.#position(document.activeElement as HTMLElement) : null;

    // header: built once per schema, then only its state changes (focus and references survive)
    if (this.#headFor !== schema) this.#buildHead(schema);
    const headCount = this.#head.rows.length;
    const all = this.#head.querySelector<HTMLInputElement>("[data-ui-action='select-page']");
    // Rows on screen while the next page loads are stale: no acting on them until it arrives.
    this.#body.inert = state === "loading";
    if (all) {
      all.disabled = state !== "ready" || ids.length === 0;
      const ps = this.#selection.pageState(ids);
      all.checked = ps === "all";
      all.indeterminate = ps === "some";
    }
    for (const b of this.#head.querySelectorAll<HTMLElement>("[data-ui-action='sort']")) {
      const key = q.sort.findIndex((k) => k.field === b.dataset["field"]);
      const dir = q.sort[key];
      b.closest("th")?.setAttribute("aria-sort", dir ? (dir.desc ? "descending" : "ascending") : "none");
      const mark = b.querySelector(".ui-table__sort-mark");
      if (mark) mark.textContent = dir ? `${dir.desc ? "↓" : "↑"}${q.sort.length > 1 ? key + 1 : ""}` : "↕";
    }

    // body
    this.#grid.setAttribute("aria-rowcount", String(total + headCount));
    this.#grid.setAttribute("aria-busy", String(state === "loading"));
    this.#grid.toggleAttribute("data-ui-stale", state === "loading" && page !== null);
    if (state === "loading" && page === null) {
      this.#body.replaceChildren(
        ...Array.from({ length: Math.min(q.size, 8) }, () => {
          const tr = el("tr", { class: "ui-table__skeleton" });
          tr.setAttribute("aria-hidden", "true");
          for (let i = 0; i < this.#columns.length + (multi ? 1 : 0) + (actions ? 1 : 0); i++) tr.append(el("td", {}, el("span")));
          return tr;
        }),
      );
    } else {
      const from = this.#mode.peek() === "infinite" ? 0 : (q.page - 1) * q.size;
      this.#body.replaceChildren(
        ...this.#rows.map((row, i) => {
          const id = this.#key_(row);
          const tr = el("tr");
          tr.setAttribute("role", "row");
          tr.setAttribute("aria-rowindex", String(from + i + 1 + headCount));
          tr.dataset["index"] = String(i);
          const selected = this.#selection.has(id);
          const current = this.#current.peek();
          if (current !== null && String(current) === String(id)) tr.setAttribute("aria-current", "true");
          if (spec.selection !== "none") tr.setAttribute("aria-selected", String(selected));
          if (multi) {
            const box = el("input", { type: "checkbox", class: "ui-table__check", checked: selected });
            box.dataset["uiAction"] = "select-row";
            const name = this.#rowName(row);
            box.setAttribute("aria-label", t(locale, "ui.table.selectRow", { row: name }));
            const td = el("td", { class: "ui-table__select" }, box);
            td.setAttribute("role", "gridcell");
            tr.append(td);
          }
          this.#columns.forEach((c, ci) => {
            const text = cellText(row[c.field], c, locale, [t(locale, "ui.value.yes"), t(locale, "ui.value.no")]);
            const td = el("td");
            td.setAttribute("role", "gridcell");
            td.dataset["label"] = c.title;
            if (c.schema.type === "number" || c.schema.type === "integer") td.classList.add("ui-table__num");
            if (ci === 0 && spec.rowClick === "open" && spec.detailRoute) {
              const a = el("a", { href: routeFor(spec.detailRoute, row), class: "ui-table__link" }, text);
              a.tabIndex = -1;
              td.append(a);
            } else if ((c.widget ?? c.schema.widget) === "badge" && text !== "") {
              td.append(badge(text, toneFor(c.schema["x-ui-options"], row[c.field])));
            } else td.textContent = text;
            tr.append(td);
          });
          if (actions) {
            const more = el("button", { type: "button", class: "ui-button ui-table__more", "data-ui-quiet": "", "data-ui-size": "small" }, "⋯");
            more.dataset["uiAction"] = "row-menu";
            more.setAttribute("aria-haspopup", "menu");
            more.setAttribute("aria-expanded", "false");
            more.setAttribute("aria-label", t(locale, "ui.table.rowActions", { row: this.#rowName(row) }));
            const td = el("td", { class: "ui-table__actions" }, more);
            td.setAttribute("role", "gridcell");
            tr.append(td);
          }
          return tr;
        }),
      );
    }
    this.#roving(focused ? this.#at(focused[0], focused[1]) : null);

    // status, toolbar, selection bar, pager
    const filters = Object.values(q.filters).filter((v) => v.trim()).length + (q.q.trim() ? 1 : 0);
    this.#clear.hidden = filters === 0;
    this.#clear.textContent = t(locale, "ui.table.clearFilters", { count: filters });
    this.#status.replaceChildren();
    if (state === "failed") {
      const retry = el("button", { type: "button", class: "ui-button ui-table__button" }, t(locale, "ui.table.retry"));
      retry.addEventListener("click", () => this.reload());
      this.#status.append(el("span", {}, t(locale, "ui.table.failed")), retry);
    } else if (state === "ready" && this.#rows.length === 0) {
      this.#status.append(el("span", {}, t(locale, filters ? "ui.table.emptyFiltered" : "ui.table.empty")));
      if (filters) {
        const again = el("button", { type: "button", class: "ui-button ui-table__button" }, t(locale, "ui.table.clearFilters", { count: filters }));
        again.addEventListener("click", () => this.#clear.click());
        this.#status.append(again);
      }
    } else if (state === "loading" && page === null) this.#status.append(el("span", {}, t(locale, "ui.table.loading")));

    const count = this.#selection.count(total);
    this.#bulk.hidden = count === 0;
    this.#bulk.replaceChildren();
    if (count > 0) {
      const fmt = (n: number): string => new Intl.NumberFormat(locale).format(n);
      this.#bulk.append(el("span", { class: "ui-table__count" }, t(locale, this.#selection.all ? "ui.table.allSelected" : "ui.table.selected", { count: fmt(count), total: fmt(total) })));
      if (!this.#selection.all && this.#selection.pageState(ids) === "all" && total > ids.length) {
        const more = el("button", { type: "button", class: "ui-button ui-table__button" }, t(locale, "ui.table.selectMatching", { total: fmt(total) }));
        more.dataset["uiAction"] = "select-matching";
        more.addEventListener("click", () => this.#select(() => this.#selection.selectAllMatching()));
        this.#bulk.append(more);
      }
      this.#bulk.append(...this.#bulkButtons(count));
      const none = el("button", { type: "button", class: "ui-button ui-table__button" }, t(locale, "ui.table.clearSelection"));
      none.addEventListener("click", () => this.#select(() => this.#selection.clear()));
      this.#bulk.append(none);
    }
    this.#renderPager(total);
  }

  #renderPager(total: number): void {
    const locale = this.#locale;
    this.#pager.hidden = this.#result.peek().page === null;
    if (this.#mode.peek() === "infinite") {
      this.#renderMore(total);
      return;
    }
    const q = this.#query.peek();
    this.#pager.setAttribute("aria-label", t(locale, "ui.table.page", { page: q.page, pages: Math.max(1, Math.ceil(total / q.size)) }));
    this.#pager.replaceChildren(...pagerParts(locale, q.page, q.size, total, (page) => this.#change({ page }, false)), this.#sizes());
  }

  #sizes(): HTMLElement {
    return sizeButtons(this.#locale, this.#query.peek().size, (size) => this.#change({ size }, false));
  }

  /** Infinite mode's footer: how many are shown, and Load more (or why not). */
  #renderMore(total: number): void {
    const locale = this.#locale;
    const fmt = (n: number): string => new Intl.NumberFormat(locale).format(n);
    const shown = this.#result.peek().page?.items.length ?? 0;
    this.#pager.setAttribute("aria-label", t(locale, "ui.table.shown", { shown: fmt(shown), total: fmt(total) }));
    const range = el("span", { class: "ui-pagination__range" }, t(locale, "ui.table.shown", { shown: fmt(shown), total: fmt(total) }));
    const more = this.#more.peek();
    let action: HTMLElement;
    if (shown >= total) action = el("span", { class: "ui-table__end" }, shown ? t(locale, "ui.table.end") : "");
    else {
      const b = el("button", { type: "button", class: "ui-button ui-table__button", disabled: more === "loading" }, t(locale, more === "loading" ? "ui.table.loading" : more === "failed" ? "ui.table.retry" : "ui.table.more"));
      b.addEventListener("click", () => {
        this.#more.value = "idle";
        this.#loadMore();
      });
      action = b;
    }
    this.#pager.replaceChildren(range, action, this.#sizes());
  }

  // --- interaction ----------------------------------------------------------------------------

  #select(change: () => void): void {
    change();
    this.#selectionVersion.value++;
    const q = this.#query.peek();
    const total = this.#result.peek().page?.total ?? this.#rows.length;
    this.dispatchEvent(new CustomEvent("ui-selection-change", { bubbles: true, detail: { count: this.#selection.count(total), request: this.#selection.request(q.q || undefined, filterParam(q.filters)) } }));
  }

  #click(e: MouseEvent): void {
    const target = e.target as HTMLElement;
    const action = target.closest<HTMLElement>("[data-ui-action]")?.dataset["uiAction"];
    const ids = this.#rows.map((r) => this.#key_(r));
    if (action === "sort" && e.type === "click") {
      const field = target.closest<HTMLElement>("[data-field]")?.dataset["field"] ?? "";
      this.#change({ sort: nextSort(this.#query.peek().sort, field, e.shiftKey) }, false);
      return;
    }
    if (action === "select-page") return this.#select(() => this.#selection.togglePage(ids));
    const tr = target.closest<HTMLElement>("tbody tr");
    const index = Number(tr?.dataset["index"] ?? -1);
    if (index < 0) return;
    if (action === "select-row") return this.#select(() => this.#selection.click(ids, index, e.shiftKey));
    if (action === "row-menu") {
      if (e.type === "click") this.#rowMenu(index);
      return;
    }
    const link = target.closest("a.ui-table__link");
    if (link) {
      // A plain click on the row link goes through rowClick (so a page can open the record in place);
      // Ctrl/Cmd/Shift/middle clicks stay the browser's (a new tab or window).
      if (e.type !== "click" || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      this.#activate(index, e);
      return;
    }
    if (target.closest("a, button, input, label")) return;
    if (e.type !== "click") return;
    this.#activate(index, e);
  }

  /** `rowClick` on row `index`. */
  #activate(index: number, e: MouseEvent | KeyboardEvent): void {
    const spec = tableSpec(this.#schema.peek() ?? {});
    const row = this.#rows[index];
    if (!row) return;
    if (spec.rowClick === "select") {
      this.#select(() => this.#selection.click(this.#rows.map((r) => this.#key_(r)), index, e.shiftKey));
      return;
    }
    if (spec.rowClick !== "open" || !spec.detailRoute) return;
    const href = routeFor(spec.detailRoute, row);
    const go = this.dispatchEvent(new CustomEvent("ui-row-open", { bubbles: true, cancelable: true, detail: { id: this.#key_(row), row, href } }));
    if (!go) return;
    const newTab = e.ctrlKey || e.metaKey || ("button" in e && e.button === 1);
    if (newTab) open(href, "_blank", "noopener");
    else location.assign(href);
  }

  /** [row, column] of a cell or of the control inside it. */
  #position(node: HTMLElement): [number, number] | null {
    const cell = node.closest<HTMLElement>("td, th");
    const tr = cell?.parentElement as HTMLTableRowElement | null;
    if (!cell || !tr || !this.#grid.contains(tr)) return null;
    return [tr.rowIndex, (cell as HTMLTableCellElement).cellIndex];
  }

  /** The focus target of a cell: its control when it has one, else the cell. */
  #at(r: number, c: number): HTMLElement | null {
    const rows = this.#grid.rows;
    const row = rows[Math.max(0, Math.min(r, rows.length - 1))];
    const cell = row?.cells[Math.max(0, Math.min(c, (row?.cells.length ?? 1) - 1))];
    if (!cell) return null;
    return cell.querySelector<HTMLElement>("a, button, input") ?? cell;
  }

  /** One tab stop for the whole grid: the last cell focused (or the first). */
  #roving(target: HTMLElement | null): void {
    const t = target && this.#grid.contains(target) ? target : this.#at(this.#head.rows.length, 0) ?? this.#at(0, 0);
    this.#grid.querySelectorAll<HTMLElement>("[tabindex='0'], a, button, input").forEach((x) => (x.tabIndex = -1));
    this.#grid.querySelectorAll<HTMLElement>("td, th").forEach((x) => x.removeAttribute("tabindex"));
    if (t) {
      t.tabIndex = 0;
      if (document.activeElement && this.#grid.contains(document.activeElement) && document.activeElement !== t && target) t.focus();
    }
  }

  #key(e: KeyboardEvent): void {
    const node = e.target as HTMLElement;
    const pos = this.#position(node);
    if (!pos) return;
    const typing = node instanceof HTMLInputElement && node.type === "search";
    let [r, c] = pos;
    const last = this.#grid.rows.length - 1;
    const page = Math.max(1, this.#body.rows.length >> 1);
    switch (e.key) {
      case "ArrowDown": r++; break;
      case "ArrowUp": r--; break;
      case "ArrowRight": if (typing) return; c++; break;
      case "ArrowLeft": if (typing) return; c--; break;
      case "Home": if (typing) return; c = 0; if (e.ctrlKey) r = 0; break;
      case "End": if (typing) return; c = 99; if (e.ctrlKey) r = last; break;
      case "PageDown": r += page; break;
      case "PageUp": r -= page; break;
      case " ": {
        if (typing || node instanceof HTMLInputElement || node.tagName === "BUTTON") return;
        const index = Number(node.closest<HTMLElement>("tbody tr")?.dataset["index"] ?? -1);
        if (index >= 0 && tableSpec(this.#schema.peek() ?? {}).selection !== "none") {
          e.preventDefault();
          this.#select(() => this.#selection.click(this.#rows.map((x) => this.#key_(x)), index, e.shiftKey));
          this.#at(r, c)?.focus();
        }
        return;
      }
      case "ContextMenu":
      case "F10": {
        if (e.key === "F10" && !e.shiftKey) return;
        const index = Number(node.closest<HTMLElement>("tbody tr")?.dataset["index"] ?? -1);
        if (index >= 0 && this.#actions().length) {
          e.preventDefault();
          this.#rowMenu(index);
        }
        return;
      }
      case "Enter": {
        const index = Number(node.closest<HTMLElement>("tbody tr")?.dataset["index"] ?? -1);
        if (index >= 0 && node.tagName !== "A" && !(node instanceof HTMLInputElement)) {
          e.preventDefault();
          this.#activate(index, e);
        }
        return;
      }
      default:
        return;
    }
    e.preventDefault();
    const next = this.#at(Math.max(0, Math.min(r, last)), Math.max(0, c));
    if (next) {
      this.#roving(next);
      next.focus();
    }
  }
}

if (!customElements.get("ui-table")) customElements.define("ui-table", UiTable);
