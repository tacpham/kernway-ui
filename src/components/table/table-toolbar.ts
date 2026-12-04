/**
 * The toolbar extras of ui-table: the condition builder's Filter button (table-where-control.ts) and
 * the saved views' Views button (table-views-control.ts), wired to the table's query and columns.
 * Kept out of ui-table.ts, which stays small: the table hands over its query signal and a few hooks.
 */
import type { UiReadonlySignal, UiSignal } from "../../core/signal.ts";
import type { UiDataClient } from "../../data/client.ts";
import type { UiConditionGroup } from "../../data/conditions.ts";
import type { UiQueryState } from "../../data/query-store.ts";
import { localeOf } from "../../dom/i18n.ts";
import type { UiStateStore } from "../../dom/state-store.ts";
import type { UiSchema } from "../../schema/types.ts";
import { readLayout, type UiColumnLayout } from "./table-columns.ts";
import { tableSpec, type UiResolvedColumn } from "./table-model.ts";
import { UiViewsControl } from "./table-views-control.ts";
import { localViews, readViewState, resourceViews, type UiViewStore } from "./table-views.ts";
import { UiWhereControl } from "./table-where-control.ts";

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
        const { sort, q, filters, where, size } = w.query.peek();
        return { sort, q, filters, ...(where ? { where } : {}), size, layout: w.layout() };
      },
      apply: (raw) => this.#apply(raw),
      say: (text) => (w.note.textContent = text),
    });
  }

  /** The toolbar's elements: Filter and Views. */
  get buttons(): HTMLElement[] {
    return [this.where.button, this.views.button];
  }

  /** Where the builder and the view-name form go, under the toolbar. */
  get slots(): HTMLElement[] {
    return [this.where.slot, this.views.slot];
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
    this.views.button.hidden = !tableSpec(this.#w.schema.peek() ?? {}).views;
    return this.where.update(q.where);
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
    const v = readViewState(raw, { sortable: has("x-ui-sortable"), filterable: has("x-ui-filterable"), maxSize: MAX_SIZE });
    if (!v) return;
    w.settle();
    if (v.layout) w.setLayout(readLayout(cols, v.layout));
    const q: UiQueryState = { page: 1, size: v.size || w.query.peek().size, sort: v.sort, q: v.q, filters: v.filters, ...(v.where ? { where: v.where } : {}) };
    w.query.value = q;
    w.shown(q);
  }
}
