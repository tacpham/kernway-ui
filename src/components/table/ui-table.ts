/**
 * <ui-table>: rows of a resource, read from the server in one of three modes (components.md 2.2):
 * - `pages`: numbered pages, one request each (`page`, `size`);
 * - `infinite`: rows are appended as the person scrolls near the end (`offset`, `limit`), with a
 *   "Load more" button for keyboards and screen readers. Sort, search or a filter start over at
 *   offset 0; a write to the resource re-reads the rows already shown, in one request.
 * - `virtual`: a million rows in one scroll, read by blocks as it moves (table-virtual.ts).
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
 * - Export: CSV / TSV / XLSX / JSON / print / the clipboard / app formats, of the selected rows, the rows shown, or all matching
 *   rows (up to 10,000; more is a server job). `bulkActions` puts buttons in the selection bar; one
 *   named "export" opens the export menu for the selection.
 * Events: `ui-row-open`, `ui-selection-change` { count, request }, `ui-row-action` { name, id, row },
 * `ui-bulk-action` { name, count, request }.
 */
import { effect, signal, untrack, type UiCleanup } from "../../core/signal.ts";
import type { UiDataClient } from "../../data/client.ts";
import { uiCommands } from "../../dom/command.ts";
import { queryFilter, type UiQueryState, type UiQueryStore } from "../../data/query-store.ts";
import { UiToolbarExtras } from "./table-toolbar.ts";
import { groupQuery, UiTableGroups } from "./table-group.ts";
import { followQuery } from "./table-query.ts";
import type { UiId, UiPage, UiRecord } from "../../data/types.ts";
import type { UiSchema } from "../../schema/types.ts";
import { consume } from "../../dom/context.ts";
import { el, uid } from "../../dom/field-element.ts";
import { UiTableFit } from "./table-fit.ts";
import { quickDefaults, UiQuickFilters } from "./table-quick.ts";
import { dateLocaleOf, localeOf, localize, numberLocaleOf, t, onLocaleChange, textsStamp } from "../../dom/i18n.ts";
import { localStateStore, type UiStateStore } from "../../dom/state-store.ts";
import { gridAt, gridPosition, gridStop, rowElement, skeletonRow, windowRows, type UiRowContext } from "./table-cell.ts";
import type { UiTableVirtual } from "./table-virtual.ts";
import type { UiRowExpander } from "./table-expand.ts";
import {
  aggregateQuery, allowedActions, bulkActionList, cellText, columnsFrom, filterParam, gridMove, nextSort, routeFor, sortParam, tableSpec, titleColumn, UiSelection,
  type UiResolvedColumn, type UiRowAction, type UiSortKey,
} from "./table-model.ts";
import { countPart, drawPager, moreParts, sizeButtons } from "../pagination/pager.ts";
import { applyLayout, bulkBar, fitWidth, footRow, headRows, menuButton, resizeGrips, runAction, searchBox, statusParts } from "./table-head.ts";
import { layoutToSave, readLayout, resizeColumn, shownColumns, type UiColumnLayout } from "./table-columns.ts";
import { syncTableUrl, tableUrlQuery } from "./table-url.ts";
import { inlineKey } from "../../dom/direction.ts";

type Query = UiQueryState;
type Asked = ["ask" | "dropped", Query] | null;
type Mode = "pages" | "infinite" | "virtual";

export class UiTable extends HTMLElement {
  /** Commands it answers to (`command="--reload"`, architecture.md 4.5). */
  static readonly commands = ["reload", "export", "clear-selection"];
  static readonly observedAttributes = ["query"];
  /** The shared query it follows (`query="orders"`, a `<ui-query id="orders">`), if any. */
  #store: UiQueryStore | null = null;
  #stopStore: () => void = () => {};
  readonly #id = uid("ui-table");
  readonly #schema = signal<UiSchema | null>(null);
  readonly #client = signal<UiDataClient | null>(null);
  readonly #query = signal<Query>({ page: 1, size: 20, sort: [], q: "", filters: {} });
  readonly #result = signal<{ state: "loading" | "ready" | "failed"; page: UiPage | null }>({ state: "loading", page: null });
  readonly #selection = new UiSelection();
  readonly #selectionVersion = signal(0);
  /** The search or filter changed under a selection: what the bar asks, and the query before. */
  #asked: Asked = null;
  #lastQuery: Query | null = null;
  readonly #current = signal<UiId | null>(null);
  readonly #mode = signal<Mode>("pages");
  #virtual: UiTableVirtual | null = null;
  #expander: UiRowExpander | null = null;
  /** Virtual mode's totals, from the first block. */
  #sums: UiPage["aggregates"];
  #scroll!: HTMLElement;
  /** Rows per page from the table's height (`pageSize: "fit"`). */
  #fit: UiTableFit | null = null;
  #quick!: UiQuickFilters;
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
  #layout: UiColumnLayout = readLayout([], undefined);
  readonly #columnsVersion = signal(0);
  #stateStore: UiStateStore = localStateStore;
  #roles: string[] | null = null;
  #columnsButton!: HTMLButtonElement;
  /** The condition builder's button and panel (the panel made on first use). */
  #extras!: UiToolbarExtras;
  #editing?: Promise<unknown>;
  #groups!: UiTableGroups;
  #exportButton!: HTMLButtonElement;
  #refresh!: HTMLButtonElement;
  readonly #lead = el("div", { class: "ui-table__lead" });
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
    this.#allColumns = this.#columnsOf(s);
    this.#layout = readLayout(this.#allColumns, s ? this.#stateStore.get(this.#columnsKey(s)) : undefined);
    this.#applyColumns();
    if (s) this.#mode.value = tableSpec(s).mode;
    if (s && !this.#store && !this.hasAttribute("query")) {
      // Nothing in the address: the quick filters' defaults (Active) are picked.
      this.#query.value = tableUrlQuery(s, this.#allColumns, location.search) ?? { ...this.#query.peek(), size: tableSpec(s).pageSize, sort: [], filters: quickDefaults(tableSpec(s).quickFilters), page: 1 };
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
      this.#layout = readLayout(this.#allColumns, store.get(this.#columnsKey(s)));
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

  /** `pages` (numbered), `infinite` (appended on scroll) or `virtual` (any count, read by blocks). */
  get mode(): Mode {
    return this.#mode.peek();
  }
  set mode(m: Mode) {
    if (m === this.#mode.peek()) return;
    this.#query.value = { ...this.#query.peek(), page: 1 };
    this.#mode.value = m;
  }

  /** Rows per page. The app may set it (to fit its screen), over `x-ui-table.pageSize`. */
  get pageSize(): number {
    return this.#query.peek().size;
  }
  set pageSize(n: number) {
    if (n >= 1 && Math.floor(n) !== this.#query.peek().size) this.#change({ size: Math.floor(n) }, false);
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

  #resourceOf(schema: UiSchema | null): string | undefined {
    return ((schema as Record<string, unknown> | null)?.["resource"] as string | undefined) ?? this.#store?.resource;
  }

  attributeChangedCallback(): void {
    if (this.isConnected) this.#follow();
  }

  /** Follows the store named by `query`: its state and the table's go both ways. */
  #follow(): void {
    this.#stopStore();
    this.#store = null;
    const name = this.getAttribute("query");
    if (!name) return;
    this.#stopStore = followQuery(name, {
      query: this.#query,
      selected: () => (this.#selection.all ? [] : [...this.#selection.ids.values()]),
      selectionVersion: this.#selectionVersion,
      shown: (s) => this.#built && this.#showQuery(s),
      store: (store) => (this.#store = store),
    });
  }

  /** A query set from outside (the address bar, a shared query) shown in the search and filter boxes. */
  #showQuery(q: Query): void {
    this.#search.value = q.q;
    this.#head.querySelectorAll<HTMLInputElement>(".ui-table__filter").forEach((i) => (i.value = q.filters[i.dataset["field"] ?? ""] ?? ""));
    this.#extras.where.show(q.where);
  }

  /**
   * The start of the toolbar, for the page's or the app's own buttons (ui-page puts New here with
   * `x-ui-page.toolbar: "inline"`).
   */
  get lead(): HTMLElement {
    return this.#lead;
  }

  /** Reads the current page again from the server (the client's cached reads of it are dropped). */
  reload(): void {
    const client = this.#client.peek();
    const resource = this.#resourceOf(this.#schema.peek());
    if (client && resource) client.invalidate(resource);
    this.#reload.value++;
  }

  connectedCallback(): void {
    if (!this.#built) this.#build();
    this.#follow();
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
    this.#drawnIn = textsStamp(this);
    // A schema set before the table was on the page wrote its titles in no page's language: again now.
    if (this.#schema.peek() && this.#titlesIn !== this.#drawnIn) {
      this.#allColumns = this.#columnsOf(this.#schema.peek());
      this.#applyColumns();
    }
    this.#cleanups.push(
      // Another language: column titles from the schema again, every row and label drawn again (the
      // query, page, selection and drafts stay).
      onLocaleChange(() => {
        if (textsStamp(this) === this.#drawnIn) return;
        this.#drawnIn = textsStamp(this);
        this.#allColumns = this.#columnsOf(this.#schema.peek());
        this.#applyColumns();
      }),
      this.#extras.listen(),
      effect(() => this.#load()),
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
    // The query is in the address bar, unless a shared query holds it.
    if (!this.hasAttribute("query")) {
      this.#cleanups.push(
        syncTableUrl(this.#schema, this.#query, () => this.#allColumns, () => this.#typing, (q) => this.#showQuery(q)),
      );
    }
  }

  disconnectedCallback(): void {
    this.#stopStore();
    this.#store = null;
    this.#stopData();
    this.#cleanups.splice(0).forEach((c) => c());
    this.#controller?.abort();
    this.#moreController?.abort();
    this.#observer?.disconnect();
    this.#virtual?.stop();
    this.#virtual = null;
    this.#fit?.stop();
    this.#fit = null;
    this.#expander?.stop();
    this.#expander = null;
    clearTimeout(this.#timer);
  }

  #drawnIn = "";
  /** The language (and messages) the column titles were written in. */
  #titlesIn = "";

  /** The schema's columns, their titles written through `t()` (an app's text keys). */
  #columnsOf(s: UiSchema | null): UiResolvedColumn[] {
    this.#titlesIn = textsStamp(this);
    return s ? columnsFrom(s).map((c) => ({ ...c, title: t(this.#locale, c.title) })) : [];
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
    this.#search = searchBox(locale, `${this.#id}-grid`, this.#query.peek().q, (q) => this.#change({ q }, true));
    this.#clear = el("button", { type: "button", class: "ui-button ui-table__button ui-table__clear", hidden: true });
    this.#clear.addEventListener("click", () => {
      this.#search.value = "";
      this.#head.querySelectorAll<HTMLInputElement>(".ui-table__filter").forEach((i) => (i.value = ""));
      this.#extras.clear();
    });
    // Outcomes of an export or a saved view, read out without moving focus.
    this.#note = el("span", { class: "ui-table__note" });
    this.#note.setAttribute("role", "status");
    this.#extras = new UiToolbarExtras(this, {
      id: this.#id,
      query: this.#query,
      schema: this.#schema,
      client: this.#client,
      store: () => this.#stateStore,
      columns: () => this.#allColumns,
      layout: () => this.#layout,
      setLayout: (l) => this.#setLayout(l),
      shown: (q) => this.#showQuery(q),
      settle: () => {
        clearTimeout(this.#timer);
        this.#typing = false;
      },
      note: this.#note,
    });
    this.#columnsButton = localize(menuButton("", "ui-table__columns", () => this.#columnsMenu()), "ui.table.columns", null, this);
    this.#exportButton = localize(menuButton("", "ui-table__export", (b) => this.#exportMenu(b)), "ui.table.export", null, this);
    this.#refresh = localize(el("button", { type: "button", class: "ui-button ui-table__button ui-table__refresh", hidden: true }), "ui.table.refresh", null, this);
    this.#refresh.addEventListener("click", () => this.reload());
    this.#quick = new UiQuickFilters({
      element: this,
      schema: () => this.#schema.peek(),
      client: () => this.#client.peek(),
      filters: () => this.#query.peek().filters,
      pick: (field, text) => {
        const { [field]: _old, ...rest } = this.#query.peek().filters;
        this.#change({ filters: text === null ? rest : { ...rest, [field]: text } }, false);
      },
    });
    const toolbar = el("div", { class: "ui-table__toolbar" }, this.#refresh, this.#quick.element, this.#lead, this.#search, this.#clear, this.#note, ...this.#extras.buttons, this.#columnsButton, this.#exportButton);
    this.#bulk = el("div", { class: "ui-table__bulk", hidden: true });
    this.#bulk.setAttribute("role", "status");
    this.#grid = el("table", { class: "ui-table__grid", id: `${this.#id}-grid` });
    this.#grid.setAttribute("role", "grid");
    this.#head = el("thead");
    this.#body = el("tbody");
    this.#groups = new UiTableGroups({
      body: this.#body,
      schema: this.#schema,
      client: this.#client,
      resource: () => this.#resourceOf(this.#schema.peek()),
      base: () => this.#base(this.#query.peek()),
      size: () => this.#query.peek().size,
      redraw: () => this.#render(),
    });
    this.#grid.append(this.#head, this.#body);
    this.#grid.addEventListener("keydown", (e) => this.#key(e));
    this.#grid.addEventListener("click", (e) => this.#click(e));
    this.#grid.addEventListener("auxclick", (e) => this.#click(e));
    this.#grid.addEventListener("focusin", (e) => this.#roving(e.target as HTMLElement));
    this.#grid.addEventListener("contextmenu", (e) => {
      const target = e.target as HTMLElement;
      const tr = target.closest<HTMLElement>("tbody tr[data-index]");
      const th = target.closest<HTMLElement>("th[data-field]");
      // Shift + right click keeps the browser's own menu (copy, inspect).
      if (e.shiftKey || !this.#position(target) || (!th && (!tr || !this.#actions().length))) return;
      e.preventDefault();
      const at = { x: e.clientX, y: e.clientY };
      if (th) this.#columnMenu(th, at);
      else this.#rowMenu(Number(tr?.dataset["index"]), at, true);
    });
    resizeGrips(this.#grid, () => this.#rowContext(), () => this.#layout, (next) => this.#setLayout(next));
    const scroll = (this.#scroll = el("div", { class: "ui-table__scroll" }, this.#grid));
    this.#status = el("div", { class: "ui-table__status" });
    this.#status.setAttribute("role", "status");
    this.#pager = el("nav", { class: "ui-pagination ui-table__pager" });
    // Inside the scroll box: with a fixed-height table it is seen only when scrolled to the end.
    this.#sentinel = el("div", { class: "ui-table__sentinel" });
    this.#sentinel.setAttribute("aria-hidden", "true");
    scroll.append(this.#sentinel);
    this.append(toolbar, ...this.#extras.slots, this.#bulk, scroll, this.#status, this.#pager);
  }

  /** "These rows" for the server: the selection under the query's search and filter. */
  #request(q: Query): ReturnType<UiSelection["request"]> {
    return this.#selection.request(q.q || undefined, queryFilter(q));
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
    const resource = this.#resourceOf(schema);
    if (!schema || !client || !resource) return;
    client.revision(resource).value;
    untrack(() => {
      const asked = this.#selection.scopeTo(JSON.stringify([q.q, q.filters, q.where ?? null]));
      if (asked && this.#lastQuery) this.#select(() => {}, [asked, this.#lastQuery]);
      this.#lastQuery = q;
      this.#controller?.abort(new Error("replaced by a newer query"));
      this.#moreController?.abort(new Error("replaced by a newer query"));
      this.#more.value = "idle";
      const controller = (this.#controller = new AbortController());
      const base = this.#base(q);
      const key = `${mode}|${JSON.stringify(base)}|${q.size}`;
      this.dataset["uiMode"] = mode;
      if (mode !== "virtual") {
        this.#virtual?.stop();
        this.#virtual = null;
      } else {
        const keep = key === this.#shownFor;
        this.#shownFor = key;
        if (!keep) this.#result.value = { state: "loading", page: null };
        // The totals come with the first block (they do not change with the offset).
        this.#read = (offset, limit, signal) =>
          client.list(resource, { ...base, ...(offset ? {} : aggregateQuery(this.#allColumns)), offset, limit }, { signal }).then((p) => ((this.#sums = offset ? this.#sums : p.aggregates), p));
        void import("./table-virtual.ts").then(({ UiTableVirtual }) => {
          if (controller.signal.aborted || this.#mode.peek() !== "virtual") return;
          this.#virtual ??= new UiTableVirtual({
            scroll: this.#scroll,
            head: this.#head,
            body: this.#body,
            fetch: (o, l, sig) => this.#read(o, l, sig),
            draw: (rows, start, before, after) => {
              this.#rows = windowRows(this.#body, this.#rowContext(), rows, start, before, after, this.#head.rows.length, (r) => this.#rowState(r));
              this.#expander?.place(this.#body);
              applyLayout(this.#grid, this.#rowContext(), this.#layout);
            },
            total: (total, failed) => (this.#result.value = { state: failed ? "failed" : "ready", page: { items: [], total } }),
          });
          this.#virtual.reset(keep);
        });
        return;
      }
      const shown = this.#result.peek().page?.items.length ?? 0;
      // Infinite: the same query read again (a save, a retry) keeps the rows already shown.
      const limit = mode === "infinite" && key === this.#shownFor ? Math.min(500, Math.max(q.size, shown)) : q.size;
      this.#result.value = { state: "loading", page: this.#result.peek().page };
      const query = { ...base, ...aggregateQuery(this.#allColumns), ...(q.group ? groupQuery(q.group, schema) : mode === "infinite" ? { offset: 0, limit } : { page: q.page, size: q.size }) };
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

  /** Virtual mode's block reader, for the current query. */
  #read!: (offset: number, limit: number, signal: AbortSignal) => Promise<UiPage>;

  /** Sort, search and filters in the contract's shape. */
  #base(q: Query): { sort?: string; q?: string; filter?: ReturnType<typeof filterParam> } {
    const filter = queryFilter(q);
    return { ...(q.sort.length ? { sort: sortParam(q.sort) } : {}), ...(q.q ? { q: q.q } : {}), ...(Object.keys(filter).length ? { filter } : {}) };
  }

  /** Infinite mode: the next `size` rows after those shown, appended. */
  #loadMore(): void {
    const schema = this.#schema.peek();
    const client = this.#client.peek();
    const resource = this.#resourceOf(schema);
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
        this.#result.value = { state: "ready", page: { ...page, ...next, items, ...(total !== undefined ? { total } : {}) } };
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
    return `ui-table:${String((s as Record<string, unknown>)["resource"] ?? s.title ?? "")}:columns`;
  }

  /** The shown columns from the layout; the header is rebuilt, a hidden column's filter dropped. */
  #applyColumns(): void {
    this.#columns = shownColumns(this.#allColumns, this.#layout);
    this.#headFor = null;
    const hidden = this.#layout.hidden;
    const filters = this.#query.peek().filters;
    // A quick filter's pick (exact) stays: its button is not a column.
    const drop = ([f, v]: [string, string]): boolean => hidden.includes(f) && !v.startsWith("=");
    if (Object.entries(filters).some(drop)) {
      this.#change({ filters: Object.fromEntries(Object.entries(filters).filter((e) => !drop(e))) }, false);
    }
    this.#columnsVersion.value++;
  }

  #columnsMenu(): void {
    const s = this.#schema.peek();
    if (!s) return;
    void import("./table-menus.ts").then(({ openColumnsMenu }) =>
      openColumnsMenu(this.#columnsButton, this.#locale, this.#allColumns, this.#layout, (next) => this.#setLayout(next)),
    );
  }

  /** The menu of the column whose title is `th`. */
  #columnMenu(th: HTMLElement, at?: { x: number; y: number }): void {
    const field = th.dataset["field"] ?? "";
    const ctx = this.#rowContext();
    void import("./table-menus.ts").then(({ openColumnMenu }) =>
      openColumnMenu(th, at, this.#locale, this.#allColumns, this.#layout, field, () => fitWidth(this.#grid, ctx, ctx.columns.findIndex((c) => c.field === field)), (next) => this.#setLayout(next)),
    );
  }

  /** A new column layout, kept in the state store (dropped when it is the schema's own). */
  #setLayout(next: UiColumnLayout): void {
    const s = this.#schema.peek();
    this.#layout = next;
    if (s) this.#stateStore.set(this.#columnsKey(s), layoutToSave(this.#allColumns, next));
    this.#applyColumns();
  }

  /** The row actions this person may use. */
  #actions(): UiRowAction[] {
    return allowedActions(tableSpec(this.#schema.peek() ?? {}).rowActions ?? [], this.#roles);
  }

  /** The actions of the `⋯` menu: those not shown in the row. */
  #menuActions(): UiRowAction[] {
    return allowedActions(this.#actions().filter((a) => !a.inline), null);
  }

  #rowName(row: UiRecord): string {
    const first = titleColumn(this.#allColumns, tableSpec(this.#schema.peek() ?? {}));
    return (first ? cellText(row[first.field], first, this.#locale) : "") || String(this.#key_(row));
  }

  /**
   * The `⋯` menu of row `index`, by its button; at the pointer (a right click) or by the menu key it
   * lists every action, the row's own buttons too.
   */
  #rowMenu(index: number, at?: { x: number; y: number }, all = false): void {
    const row = this.#rows[index];
    const tr = this.#body.querySelector<HTMLElement>(`tr[data-index="${index}"]`);
    const anchor = tr?.querySelector<HTMLElement>(".ui-table__more") ?? tr?.querySelector<HTMLElement>(".ui-table__actions");
    const actions = all ? this.#actions() : this.#menuActions();
    if (!row || !anchor || !actions.length) return;
    void import("./table-menus.ts").then(({ openRowMenu }) =>
      openRowMenu(anchor, at, this.#locale, actions, this.#rowName(row), (a, label) => void this.#runRow(a, label, row)),
    );
  }

  #runRow(action: UiRowAction, label: string, row: UiRecord): Promise<void> {
    return runAction(this, this.#locale, action, label, this.#rowName(row), "ui-row-action", { id: this.#key_(row), row });
  }


  // --- export and bulk actions -------------------------------------------------------------------

  /** The export menu, from a module loaded on first use (it is not needed to show rows). */
  #exportMenu(anchor: HTMLElement, onlySelected = false): void {
    const schema = this.#schema.peek();
    const client = this.#client.peek();
    const resource = this.#resourceOf(schema);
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
          selection: this.#request(q),
          base: this.#base(q),
          key: (r) => this.#key_(r),
          ...(offered ? { formats: offered } : {}),
          ...(schema.title ? { title: schema.title } : {}),
          note: this.#note,
        },
        anchor,
      ),
    );
  }

  /** The selection bar's buttons: `bulkActions` the person may use. */


  #bulk_(action: UiRowAction, label: string, count: number): void {
    const locale = this.#locale;
    void runAction(this, locale, action, label, t(locale, "ui.table.rows", { count: new Intl.NumberFormat(locale).format(count) }), "ui-bulk-action", { count, request: this.#request(this.#query.peek()) });
  }

  /** Clears the selection (after a bulk action ran, say). */
  clearSelection(): void {
    this.#select(() => this.#selection.clear());
  }

  // --- drawing --------------------------------------------------------------------------------

  #headFor: UiSchema | null = null;

  #buildHead(schema: UiSchema): void {
    this.#headFor = schema;
    this.#head.replaceChildren(...headRows(this.#rowContext(), this.#query.peek().filters, (field, value) => this.#change({ filters: { ...this.#query.peek().filters, [field]: value } }, true)));
  }

  /** Whether a row is selected, and whether it is the one open elsewhere. */
  #rowState(row: UiRecord): [boolean, boolean] {
    const id = this.#key_(row);
    const current = this.#current.peek();
    return [this.#selection.has(id), current !== null && String(current) === String(id)];
  }

  #rowContext(): UiRowContext {
    const spec = tableSpec(this.#schema.peek() ?? {});
    const actions = this.#actions();
    const inline = actions.filter((a) => a.inline && a.type !== "separator");
    return { spec, columns: this.#columns, locale: this.#locale, numbers: numberLocaleOf(this), dates: dateLocaleOf(this), multi: spec.selection === "multi", actions: actions.length > 0, inline, menu: this.#menuActions().length > 0, name: (r) => this.#rowName(r) };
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
    const virtual = this.#mode.peek() === "virtual";
    this.#refresh.hidden = !spec.refresh;
    if (spec.refreshIcon) this.#refresh.dataset["uiIcon"] = spec.refreshIcon;
    else delete this.#refresh.dataset["uiIcon"];
    this.#columnsButton.hidden = spec.columnsButton === false;
    this.#exportButton.hidden = spec.export === false;
    this.#quick.update(spec.quickFilters);
    if (spec.search === "end") this.dataset["uiSearch"] = "end";
    if (!virtual) this.#rows = page?.items ?? [];
    if (spec.edit) this.#editing ??= import("./table-edit.ts").then(({ UiTableEditing }) => new UiTableEditing(this, { grid: this.#grid, note: this.#note, schema: this.#schema, client: this.#client, resource: () => this.#resourceOf(this.#schema.peek()), rows: () => this.#rows, columns: () => this.#columns }));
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
    if (virtual) this.#virtual?.update();
    else if (state === "loading" && page === null) {
      this.#body.replaceChildren(...Array.from({ length: Math.min(q.size, 8) }, () => skeletonRow(this.#columns.length + (multi ? 1 : 0) + (actions ? 1 : 0))));
    } else {
      const from = this.#mode.peek() === "infinite" ? 0 : (q.page - 1) * q.size;
      const ctx = this.#rowContext();
      if (q.group) this.#rows = this.#groups.draw(page, ctx, headCount, (r) => this.#rowState(r), q.group);
      else this.#body.replaceChildren(...this.#rows.map((row, i) => rowElement(ctx, row, i, from + i + 1 + headCount, ...this.#rowState(row))));
    }
    if (!virtual) this.#roving(focused ? this.#at(focused[0], focused[1]) : null);

    // status, toolbar, selection bar, pager
    const built = this.#extras.update(q);
    const filters = Object.values(q.filters).filter((v) => v.trim()).length + (q.q.trim() ? 1 : 0) + built;
    this.#clear.hidden = filters === 0;
    this.#clear.textContent = t(locale, "ui.table.clearFilters", { count: filters });
    this.#status.replaceChildren(...statusParts(locale, state, !this.#rows.length && !page?.groups?.length, page === null, filters, () => this.reload(), () => this.#clear.click()));

    const count = this.#selection.count(total);
    const asked = this.#asked;
    const sel = this.#selection;
    this.#bulk.hidden = count === 0 && !asked;
    this.#bulk.replaceChildren(
      ...bulkBar(locale, {
        count,
        total,
        all: sel.all,
        more: !sel.all && sel.pageState(ids) === "all" && total > ids.length,
        asked: asked?.[0] ?? null,
        actions: allowedActions(bulkActionList(tableSpec(this.#schema.peek() ?? {})), this.#roles),
        exportMenu: (b) => this.#exportMenu(b, true),
        run: (a, label) => void this.#bulk_(a, label, count),
        answer: () =>
          this.#select(() => {
            // Undo: "all matching" back, with the search and filter it was made under.
            if (asked?.[0] !== "dropped" || !sel.restore()) return;
            this.#headFor = null;
            this.#search.value = asked[1].q;
            this.#query.value = { ...asked[1] };
          }),
        selectMatching: () => this.#select(() => sel.selectAllMatching()),
        clear: () => this.#select(() => sel.clear()),
      }),
    );
    if (!virtual) this.#expander?.place(this.#body);
    footRow(this.#grid, this.#rowContext(), virtual ? this.#sums : page?.aggregates);
    applyLayout(this.#grid, this.#rowContext(), this.#layout);
    this.#renderPager(total);
    this.#pager.hidden ||= !!q.group;
    this.#fitRows(spec.fit && this.#mode.peek() === "pages" && !q.group);
  }

  /** Starts or stops fitting the rows to the height, and measures after a drawing. */
  #fitRows(on: boolean): void {
    this.toggleAttribute("data-ui-fit", on);
    if (!on) {
      this.#fit?.stop();
      this.#fit = null;
      return;
    }
    this.#fit ??= new UiTableFit({
      scroll: this.#scroll,
      grid: this.#grid,
      size: () => this.#query.peek().size,
      ready: () => this.#result.peek().state === "ready",
      // The first row shown stays on the page shown.
      resize: (n) => {
        const q = this.#query.peek();
        this.#change({ size: n, page: Math.floor(((q.page - 1) * q.size) / n) + 1 }, false);
      },
    });
    this.#fit.check();
  }

  #renderPager(total: number): void {
    const locale = this.#locale;
    this.#pager.hidden = this.#result.peek().page === null;
    if (this.#mode.peek() === "infinite") {
      this.#renderMore(total);
      return;
    }
    if (this.#mode.peek() === "virtual") {
      this.#pager.replaceChildren(countPart(locale, total));
      return;
    }
    const q = this.#query.peek();
    this.#pager.setAttribute("aria-label", t(locale, "ui.table.page", { page: q.page, pages: Math.max(1, Math.ceil(total / q.size)) }));
    const spec = tableSpec(this.#schema.peek() ?? {});
    const size = (size: number): void => this.#change({ size }, false);
    drawPager(this.#pager, locale, spec.pager === "compact", q.page, q.size, total, (page) => this.#change({ page }, false), spec.pager === "compact" && spec.fit ? null : size);
  }

  #sizes(): HTMLElement {
    return sizeButtons(this.#locale, this.#query.peek().size, (size) => this.#change({ size }, false));
  }

  /** Infinite mode's footer: how many are shown, and Load more (or why not). */
  #renderMore(total: number): void {
    const shown = this.#result.peek().page?.items.length ?? 0;
    const parts = moreParts(this.#pager, this.#locale, shown, total, this.#more.peek(), () => {
      this.#more.value = "idle";
      this.#loadMore();
    });
    this.#pager.replaceChildren(...parts, this.#sizes());
  }

  // --- interaction ----------------------------------------------------------------------------

  /** A change of the selection (which answers the bar's question, unless `asked` is a new one). */
  #select(change: () => void, asked: Asked = null): void {
    this.#asked = asked;
    change();
    this.#selectionVersion.value++;
    const q = this.#query.peek();
    const total = this.#result.peek().page?.total ?? this.#rows.length;
    this.dispatchEvent(new CustomEvent("ui-selection-change", { bubbles: true, detail: { count: this.#selection.count(total), request: this.#request(q) } }));
  }

  #click(e: MouseEvent): void {
    const target = e.target as HTMLElement;
    // Clicks in an expanded row's content are its own.
    if (!this.#position(target)) return;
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
    if (action === "expand") return void (e.type === "click" && this.#expand(index));
    if (action === "row-menu") {
      if (e.type === "click") this.#rowMenu(index);
      return;
    }
    if (action === "row-do") {
      const row = this.#rows[index];
      const a = this.#rowContext().inline[Number(target.closest<HTMLElement>("[data-ui-index]")?.dataset["uiIndex"])];
      if (e.type === "click" && row && a) void this.#runRow(a, a.label ? t(this.#locale, a.label) : (a.name ?? ""), row);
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

  /** Opens or closes row `index`'s details (`open`: the state wanted). */
  #expand(index: number, open?: boolean): void {
    const row = this.#rows[index];
    const tr = this.#body.querySelector<HTMLElement>(`tr[data-index="${index}"]`);
    const schema = this.#schema.peek();
    if (!row || !tr || !schema) return;
    void import("./table-expand.ts").then(({ UiRowExpander }) => {
      (this.#expander ??= new UiRowExpander(() => this.#virtual?.update())).toggle(tr, row, schema, this.#client.peek(), this.#locale, open);
      if (this.#virtual) this.#virtual.update();
      else this.#expander.place(this.#body);
    });
  }

  /** `rowClick` on row `index`. */
  #activate(index: number, e: MouseEvent | KeyboardEvent): void {
    const spec = tableSpec(this.#schema.peek() ?? {});
    const row = this.#rows[index];
    if (!row) return;
    if (spec.rowClick === "expand") return this.#expand(index);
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

  #position(node: HTMLElement): [number, number] | null {
    return gridPosition(this.#grid, node);
  }
  #at(r: number, c: number): HTMLElement | null {
    return gridAt(this.#grid, r, c);
  }
  #roving(target: HTMLElement | null): void {
    gridStop(this.#grid, target, this.#head.rows.length);
  }

  #key(e: KeyboardEvent): void {
    const node = e.target as HTMLElement;
    const pos = this.#position(node);
    if (!pos) return;
    const typing = node instanceof HTMLInputElement && node.type === "search";
    const [r, c] = pos;
    if (!e.altKey && this.#virtual?.key(e, node.closest("td, th")!)) return e.preventDefault();
    // → opens a closed row, ← closes an open one (on its ▸ button); otherwise they move.
    const want = e.key === "ArrowRight";
    if (node.dataset["uiAction"] === "expand" && e.key.startsWith("Arrow") && want !== (node.getAttribute("aria-expanded") === "true") && (want || e.key === "ArrowLeft")) {
      e.preventDefault();
      return this.#expand(Number(node.closest<HTMLElement>("tr")?.dataset["index"]), want);
    }
    // Several buttons in one cell (a row's own actions): ← and → go through them before leaving it.
    if (!e.altKey && node.tagName === "BUTTON" && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
      const own = [...(node.closest("td")?.querySelectorAll<HTMLElement>("button") ?? [])];
      const next = own[own.indexOf(node) + (inlineKey(e.key, this) === "ArrowRight" ? 1 : -1)];
      if (own.length > 1 && next) {
        e.preventDefault();
        this.#roving(next);
        next.focus();
        return;
      }
    }
    const to = e.altKey ? null : gridMove(inlineKey(e.key, this), r, c, { last: this.#grid.rows.length - 1, page: Math.max(1, this.#body.rows.length >> 1), ctrl: e.ctrlKey, typing });
    if (to) {
      e.preventDefault();
      const next = this.#at(to[0], to[1]);
      if (next) {
        this.#roving(next);
        next.focus();
      }
      return;
    }
    const index = Number(node.closest<HTMLElement>("tbody tr")?.dataset["index"] ?? -1);
    switch (e.key) {
      case " ": {
        if (typing || node instanceof HTMLInputElement || node.tagName === "BUTTON") return;
        if (index >= 0 && tableSpec(this.#schema.peek() ?? {}).selection !== "none") {
          e.preventDefault();
          this.#select(() => this.#selection.click(this.#rows.map((x) => this.#key_(x)), index, e.shiftKey));
          this.#at(r, c)?.focus();
        }
        return;
      }
      case "ArrowLeft":
      case "ArrowRight":
      case "ContextMenu":
      case "F10": {
        const th = node.closest<HTMLElement>("th[data-field]");
        // On a column title: Alt + arrow resizes it, its menu opens with Shift+F10 or the menu key.
        if (th && e.altKey && e.key.startsWith("Arrow")) {
          e.preventDefault();
          const field = th.dataset["field"] ?? "";
          const rtl = getComputedStyle(this).direction === "rtl";
          this.#setLayout(resizeColumn(this.#layout, field, th.getBoundingClientRect().width + ((e.key === "ArrowRight") !== rtl ? 16 : -16)));
          return;
        }
        if (e.key.startsWith("Arrow") || (e.key === "F10" && !e.shiftKey)) return;
        if (th) {
          e.preventDefault();
          this.#columnMenu(th);
        } else if (index >= 0 && this.#actions().length) {
          e.preventDefault();
          this.#rowMenu(index, undefined, true);
        }
        return;
      }
      case "Enter": {
        if (index >= 0 && node.tagName !== "A" && !(node instanceof HTMLInputElement)) {
          e.preventDefault();
          this.#activate(index, e);
        }
        return;
      }
    }
  }
}

if (!customElements.get("ui-table")) customElements.define("ui-table", UiTable);
