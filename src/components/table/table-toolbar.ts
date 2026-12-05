/**
 * The toolbar extras of ui-table: the condition builder's Filter button (table-where-control.ts),
 * the saved views' Views button (table-views-control.ts) and the Group button (a menu of the
 * columns marked `x-ui-groupable`, table-group.ts), wired to the table's query and columns.
 * It also holds the news bar: records others created (real time, client `onChange`) are counted,
 * "3 new records", with a button that reads them; any re-read of the resource clears it.
 * Kept out of ui-table.ts, which stays small: the table hands over its query signal and a few hooks.
 */
import { effect, untrack, type UiCleanup, type UiReadonlySignal, type UiSignal } from "../../core/signal.ts";
import type { UiDataClient } from "../../data/client.ts";
import type { UiConditionGroup } from "../../data/conditions.ts";
import type { UiQueryState } from "../../data/query-store.ts";
import { localeOf, t } from "../../dom/i18n.ts";
import { el } from "../../dom/field-element.ts";
import { openMenu } from "../menu/ui-menu.ts";
import type { UiStateStore } from "../../dom/state-store.ts";
import type { UiSchema } from "../../schema/types.ts";
import { readLayout, type UiColumnLayout } from "./table-columns.ts";
import { tableSpec, type UiResolvedColumn } from "./table-model.ts";
import { UiViewsControl } from "./table-views-control.ts";
import { localViews, readViewState, resourceViews, type UiViewStore } from "./table-views.ts";
import { UiWhereControl } from "./table-where-control.ts";
import { groupable } from "./table-url.ts";

export interface UiToolbarWire {
  id: string;
  query: UiSignal<UiQueryState>;
  schema: UiReadonlySignal<UiSchema | null>;
  client: UiReadonlySignal<UiDataClient | null>;
  store(): UiStateStore;
  columns(): UiResolvedColumn[];
  layout(): UiColumnLayout;
  setLayout(layout: UiColumnLayout): void;
  /** A query set from here, shown in the table's own boxes. */
  shown(q: UiQueryState): void;
  /** Stops a pending typed change (the change made here wins). */
  settle(): void;
  /** The table's status note. */
  note: HTMLElement;
}

const MAX_SIZE = 500;

export class UiToolbarExtras {
  readonly where: UiWhereControl;
  readonly views: UiViewsControl;
  readonly group: HTMLButtonElement;
  readonly news: HTMLElement;
  readonly #newsText: HTMLElement;
  #fresh = 0;
  readonly #w: UiToolbarWire;
  #made: { from: unknown; store: UiViewStore } | null = null;

  constructor(table: HTMLElement, w: UiToolbarWire) {
    this.#w = w;
    const locale = (): string => localeOf(table);
    this.where = new UiWhereControl(`${w.id}-where`, {
      locale,
      fields: () => w.columns().filter((c) => c["x-ui-filterable"]),
      applied: () => w.query.peek().where,
      apply: (group) => this.setWhere(group),
    });
    this.views = new UiViewsControl(`${w.id}-views`, {
      locale,
      table: () => {
        const s = w.schema.peek() ?? {};
        return String((s as Record<string, unknown>)["resource"] ?? s.title ?? "");
      },
      store: () => this.#store(),
      state: () => {
        const { sort, q, filters, where, size, group } = w.query.peek();
        return { sort, q, filters, ...(where ? { where } : {}), size, layout: w.layout(), ...(group ? { group } : {}) };
      },
      apply: (raw) => this.#apply(raw),
      say: (text) => (w.note.textContent = text),
    });
    this.#newsText = el("span", { class: "ui-table__news-text" });
    this.#newsText.setAttribute("aria-live", "polite");
    const show = el("button", { type: "button", class: "ui-button", "data-ui-quiet": "" }, t(locale(), "ui.table.newShow"));
    show.addEventListener("click", () => {
      const r = this.#resource();
      if (r) w.client.peek()?.invalidate(r);
    });
    this.news = el("div", { class: "ui-table__news", hidden: true }, this.#newsText, show);
    this.group = el("button", { type: "button", class: "ui-button ui-table__button ui-table__group-by" });
    this.group.setAttribute("aria-haspopup", "menu");
    this.group.setAttribute("aria-expanded", "false");
    this.group.addEventListener("click", () => {
      const now = w.query.peek().group;
      const cols = this.#groupable();
      openMenu({
        anchor: this.group,
        label: t(locale(), "ui.group.menu"),
        items: [{ name: "", label: t(locale(), "ui.group.none"), radio: true, checked: !now }, ...cols.map((c) => ({ name: c.field, label: c.title, radio: true, checked: now?.field === c.field }))],
        onPick: (item) => {
          const group = groupable(cols).get(item.name ?? "");
          const { group: _old, ...rest } = w.query.peek();
          w.settle();
          w.query.value = { ...rest, page: 1, ...(group ? { group } : {}) };
        },
      });
    });
  }

  #resource(): string | undefined {
    return (this.#w.schema.peek() as Record<string, unknown> | null)?.["resource"] as string | undefined;
  }

  /** Counts records others create while the table is on the page; a re-read clears the count. */
  listen(): UiCleanup {
    return effect(() => {
      const client = this.#w.client.value;
      const resource = (this.#w.schema.value as Record<string, unknown> | null)?.["resource"] as string | undefined;
      if (!client || !resource) return;
      client.revision(resource).value;
      untrack(() => this.#news(0));
      return client.onChange((c) => {
        if (c.resource === resource && c.op === "create") this.#news(this.#fresh + 1);
      });
    });
  }

  #news(n: number): void {
    this.#fresh = n;
    this.news.hidden = n === 0;
    this.#newsText.textContent = n ? t(localeOf(this.news), "ui.table.newRecords", { count: n }) : "";
  }

  /** The columns rows may be grouped by. */
  #groupable(): UiResolvedColumn[] {
    return this.#w.columns().filter((c) => c["x-ui-groupable"]);
  }

  /** The toolbar's elements: Filter and Views. */
  get buttons(): HTMLElement[] {
    return [this.where.button, this.group, this.views.button];
  }

  /** Where the builder and the view-name form go, under the toolbar. */
  get slots(): HTMLElement[] {
    return [this.news, this.where.slot, this.views.slot];
  }

  /** Applies built conditions (none: `undefined`), with any other change to the query; page 1. */
  setWhere(group: UiConditionGroup | undefined, patch: Partial<UiQueryState> = {}): void {
    this.#w.settle();
    const { where: _old, ...rest } = this.#w.query.peek();
    this.#w.query.value = { ...rest, ...patch, page: 1, ...(group?.items.length ? { where: group } : {}) };
  }

  /** Clears search, column texts and conditions. */
  clear(): void {
    this.where.show(undefined);
    this.setWhere(undefined, { q: "", filters: {} });
  }

  /** After a draw: the Filter count (returned) and whether Views is offered. */
  update(q: UiQueryState): number {
    const spec = tableSpec(this.#w.schema.peek() ?? {});
    this.views.button.hidden = !spec.views;
    const by = q.group && this.#groupable().find((c) => c.field === q.group!.field);
    this.group.hidden = !this.#groupable().length || spec.mode === "virtual";
    this.group.textContent = t(localeOf(this.group), by ? "ui.group.by" : "ui.group.button", { field: by ? by.title : "" });
    const built = this.where.update(q.where);
    if (spec.filterButton === false) this.where.button.hidden = true;
    return built;
  }

  #store(): UiViewStore {
    const from = tableSpec(this.#w.schema.peek() ?? {}).views;
    const client = this.#w.client.peek();
    if (this.#made?.from !== from) {
      this.#made = { from, store: typeof from === "string" && client ? resourceViews(client, from) : localViews(this.#w.store(), (t) => `ui-table:${t}:views`) };
    }
    return this.#made!.store;
  }

  /** A view's state, checked against the columns, becomes the table's query and columns. */
  #apply(raw: unknown): void {
    const w = this.#w;
    const cols = w.columns();
    const has = (k: "x-ui-sortable" | "x-ui-filterable"): Set<string> => new Set(cols.filter((c) => c[k]).map((c) => c.field));
    const v = readViewState(raw, { sortable: has("x-ui-sortable"), filterable: has("x-ui-filterable"), maxSize: MAX_SIZE, groupable: groupable(cols) });
    if (!v) return;
    w.settle();
    if (v.layout) w.setLayout(readLayout(cols, v.layout));
    const q: UiQueryState = { page: 1, size: v.size || w.query.peek().size, sort: v.sort, q: v.q, filters: v.filters, ...(v.where ? { where: v.where } : {}), ...(v.group ? { group: v.group } : {}) };
    w.query.value = q;
    w.shown(q);
  }
}

/** The parts of a table's toolbar, by the names `x-ui-table.toolbar` and `icons` use. */
const PARTS = {
  refresh: ".ui-table__refresh", quick: ".ui-table__quick", lead: ".ui-table__lead", search: ".ui-table__search",
  clear: ".ui-table__clear", note: ".ui-table__note", filter: ".ui-table__where", group: ".ui-table__group-by",
  views: ".ui-table__views", columns: ".ui-table__columns", export: ".ui-table__export",
} as const;
export type UiToolbarPart = keyof typeof PARTS;

/**
 * The toolbar as the schema sets it (components.md 2.10), all optional:
 * - `toolbar`: the parts in this order (`["refresh", "columns", "lead", "quick", "search"]`); parts not
 *   named follow, in their own order. (`search: "end"` still puts the search last.)
 * - `icons`: a sign before a button's text, by part (`{ "columns": "⊞" }`; `refreshIcon` is `icons.refresh`).
 * - `iconOnly`: those buttons show their sign alone (true: every one with a sign; or a list of parts);
 *   their text stays their accessible name.
 */
export function toolbarLook(toolbar: HTMLElement, spec: { toolbar?: string[]; icons?: Record<string, string>; refreshIcon?: string; iconOnly?: boolean | string[] }): void {
  const icons: Record<string, string | undefined> = { refresh: spec.refreshIcon, ...spec.icons };
  for (const [name, selector] of Object.entries(PARTS)) {
    const part = toolbar.querySelector<HTMLElement>(selector);
    if (!part) continue;
    const at = spec.toolbar?.indexOf(name) ?? -1;
    part.style.order = at < 0 ? "" : String(at - (spec.toolbar?.length ?? 0));
    const icon = icons[name];
    if (icon) part.dataset["uiIcon"] = icon;
    else delete part.dataset["uiIcon"];
    const only = !!icon && (spec.iconOnly === true || (Array.isArray(spec.iconOnly) && spec.iconOnly.includes(name)));
    part.toggleAttribute("data-ui-icon-only", only);
  }
}
