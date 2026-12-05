/**
 * Row grouping of ui-table (components.md 2.10): with the query's `group`, the table asks only for
 * the groups (`group=` with `limit=0`, backend-contract.md 2): each comes back with its row count and
 * the subtotals of the columns that have an `aggregate`. A group is a row of its own: a button with
 * the group's value and count (`aria-expanded`), then its subtotals under their columns.
 *
 * Opening a group reads its rows then (the table's query plus the group's key: a value, a range of
 * days for a bucket, `null=true` for no value), a page at a time with "Show more". The rows are the
 * table's usual rows: selection, menus, editing and details work on them. Open groups stay open
 * across redraws of the same query and are read again when the data changes.
 */
import type { UiReadonlySignal } from "../../core/signal.ts";
import type { UiDataClient } from "../../data/client.ts";
import { groupFilter } from "../../data/group.ts";
import type { UiFilter, UiGroup, UiListQuery, UiPage, UiRecord } from "../../data/types.ts";
import { localeOf, t } from "../../dom/i18n.ts";
import type { UiSchema } from "../../schema/types.ts";
import { rowElement, type UiRowContext } from "./table-cell.ts";
import { aggregateQuery, cellText, columnsFrom, tableSpec } from "./table-model.ts";

type Key = string | number | boolean | null;

export interface UiGroupHost {
  body: HTMLTableSectionElement;
  schema: UiReadonlySignal<UiSchema | null>;
  client: UiReadonlySignal<UiDataClient | null>;
  resource(): string | undefined;
  /** The table's sort, search and filter in the contract's shape. */
  base(): { sort?: string; q?: string; filter?: UiFilter };
  size(): number;
  /** Draws the table again (after a group opened, closed or read its rows). */
  redraw(): void;
}

/** The list query of the groups: no rows, a count and the columns' totals per group. */
export function groupQuery(group: UiGroup, schema: UiSchema): Partial<UiListQuery> {
  return { group: [group], aggregate: [...(aggregateQuery(columnsFrom(schema)).aggregate ?? []), { field: tableSpec(schema).rowKey, op: "count" }], offset: 0, limit: 0 };
}

interface Opened {
  rows: UiRecord[];
  total: number;
  loading: boolean;
}

export class UiTableGroups {
  readonly #h: UiGroupHost;
  /** Open groups by their key (as JSON), with the rows read so far. */
  readonly #open = new Map<string, Opened>();
  #for = "";
  #page: UiPage | null = null;
  #group: UiGroup | null = null;

  constructor(h: UiGroupHost) {
    this.#h = h;
    h.body.addEventListener("click", (e) => {
      const button = (e.target as HTMLElement).closest<HTMLButtonElement>("button[data-ui-group]");
      if (!button) return;
      const key = button.dataset["uiGroup"] ?? "";
      if (button.dataset["uiAction"] === "group-more") return void this.#read(key, true);
      if (this.#open.delete(key)) this.#redraw(key);
      else void this.#read(key, false);
    });
  }

  /** Redraws, keeping the focus on group `key`'s button when it had it. */
  #redraw(key: string, more = false): void {
    const had = this.#h.body.contains(document.activeElement);
    this.#h.redraw();
    if (!had) return;
    const sel = `button[data-ui-group="${CSS.escape(key)}"]`;
    (this.#h.body.querySelector<HTMLElement>(more ? `${sel}[data-ui-action="group-more"]` : `${sel}:not([data-ui-action])`) ?? this.#h.body.querySelector<HTMLElement>(sel))?.focus();
  }

  /** Reads group `key`'s first page, or (`more`) its next one. */
  async #read(key: string, more: boolean): Promise<void> {
    const client = this.#h.client.peek();
    const resource = this.#h.resource();
    const group = this.#group;
    const count = this.#page?.groups?.find((g) => JSON.stringify(g.key) === key)?.aggregates[tableSpec(this.#h.schema.peek() ?? {}).rowKey]?.count ?? 0;
    if (!client || !resource || !group) return;
    const open = this.#open.get(key) ?? { rows: [], total: count, loading: false };
    if (open.loading) return;
    open.loading = true;
    this.#open.set(key, open);
    this.#redraw(key, more);
    const base = this.#h.base();
    const size = this.#h.size();
    const page = more ? Math.floor(open.rows.length / size) + 1 : 1;
    try {
      const got = await client.list(resource, { ...base, filter: groupFilter(base.filter, group, (JSON.parse(key) as Key[])[0] ?? null), page, size });
      if (this.#open.get(key) !== open) return;
      open.rows = more ? [...open.rows, ...got.items] : got.items;
      if (got.total !== undefined) open.total = got.total;
    } catch {
      if (this.#open.get(key) !== open) return;
      if (!more) this.#open.delete(key);
    }
    open.loading = false;
    this.#redraw(key, more);
  }

  /**
   * Draws the groups of `page` into the body, with the rows of the open ones; returns those rows in
   * the order drawn (the table's rows, by `data-index`).
   */
  draw(page: UiPage | null, ctx: UiRowContext, headCount: number, state: (row: UiRecord) => [boolean, boolean], group: UiGroup): UiRecord[] {
    const schema = this.#h.schema.peek() ?? {};
    const spec = tableSpec(schema);
    const locale = localeOf(this.#h.body);
    // Another query or grouping: every group closes. The same one with new data: open groups are read again.
    const at = JSON.stringify([this.#h.base(), group]);
    if (at !== this.#for) this.#open.clear();
    else if (page !== this.#page) for (const [key, o] of this.#open) if (!o.loading) void this.#refresh(key, o);
    this.#for = at;
    this.#page = page;
    this.#group = group;
    const span = ctx.columns.length + (ctx.multi ? 1 : 0) + (ctx.actions ? 1 : 0);
    const own = columnsFrom(schema).find((c) => c.field === group.field);
    const yesNo: [string, string] = [t(locale, "ui.value.yes"), t(locale, "ui.value.no")];
    const label = (key: Key): string => {
      if (key === null) return t(locale, "ui.value.none");
      if (group.bucket === "month" && /^\d{4}-\d{2}$/.test(String(key))) {
        const [y, m] = String(key).split("-").map(Number);
        return new Intl.DateTimeFormat(locale, { year: "numeric", month: "long", timeZone: "UTC" }).format(Date.UTC(y!, m! - 1, 1));
      }
      if (group.bucket && group.bucket !== "day") return String(key);
      return own ? cellText(key, own, locale, yesNo) || String(key) : String(key);
    };
    const rows: UiRecord[] = [];
    const out: HTMLTableRowElement[] = [];
    let rowIndex = headCount;
    const line = (className: string): [HTMLTableRowElement, (cls?: string) => HTMLTableCellElement] => {
      const tr = document.createElement("tr");
      tr.className = className;
      tr.setAttribute("role", "row");
      tr.setAttribute("aria-rowindex", String(++rowIndex));
      out.push(tr);
      return [
        tr,
        (cls = "") => {
          const td = document.createElement("td");
          td.setAttribute("role", "gridcell");
          if (cls) td.className = cls;
          tr.append(td);
          return td;
        },
      ];
    };
    for (const g of page?.groups ?? []) {
      const key = JSON.stringify(g.key);
      const count = g.aggregates[spec.rowKey]?.count ?? 0;
      const open = this.#open.get(key);
      const [, cell] = line("ui-table__group");
      ctx.columns.forEach((c, i) => {
        const td = cell(c.schema.type === "number" || c.schema.type === "integer" ? "ui-table__num" : "");
        if (i === 0) {
          // The toggle takes the selection column too (a group is not selected).
          if (ctx.multi) td.colSpan = 2;
          const button = document.createElement("button");
          button.type = "button";
          button.className = "ui-button ui-table__group-toggle";
          button.dataset["uiQuiet"] = "";
          button.dataset["uiGroup"] = key;
          button.setAttribute("aria-expanded", String(!!open));
          const name = label(g.key[0] ?? null);
          const n = new Intl.NumberFormat(locale).format(count);
          button.append(Object.assign(document.createElement("span"), { className: "ui-table__group-name", textContent: name }), Object.assign(document.createElement("span"), { className: "ui-table__group-count", textContent: n }));
          button.setAttribute("aria-label", t(locale, "ui.group.toggle", { group: name, count: n }));
          td.append(button);
          return;
        }
        const sum = c.aggregate ? g.aggregates[c.field]?.[c.aggregate] : undefined;
        if (sum !== undefined) {
          td.dataset["label"] = c.title;
          td.textContent = cellText(sum, c, locale, undefined, ctx.numbers);
        }
      });
      if (ctx.actions) cell("ui-table__actions");
      if (!open) continue;
      for (const row of open.rows) {
        out.push(rowElement(ctx, row, rows.length, ++rowIndex, ...state(row)));
        rows.push(row);
      }
      if (open.loading || open.rows.length < open.total) {
        const [tr, cellOf] = line("ui-table__group-more");
        const td = cellOf();
        td.colSpan = span;
        if (open.loading) {
          tr.setAttribute("aria-busy", "true");
          td.textContent = t(locale, "ui.group.loading");
        } else {
          const more = document.createElement("button");
          more.type = "button";
          more.className = "ui-button";
          more.dataset["uiQuiet"] = "";
          more.dataset["uiGroup"] = key;
          more.dataset["uiAction"] = "group-more";
          more.textContent = t(locale, "ui.group.more", { shown: open.rows.length, count: open.total });
          td.append(more);
        }
      }
    }
    this.#h.body.replaceChildren(...out);
    return rows;
  }

  /** Reads an open group's rows again (as many as were shown), quietly. */
  async #refresh(key: string, open: Opened): Promise<void> {
    const client = this.#h.client.peek();
    const resource = this.#h.resource();
    const group = this.#group;
    if (!client || !resource || !group) return;
    const base = this.#h.base();
    try {
      const got = await client.list(resource, { ...base, filter: groupFilter(base.filter, group, (JSON.parse(key) as Key[])[0] ?? null), page: 1, size: Math.max(this.#h.size(), open.rows.length) });
      if (this.#open.get(key) !== open) return;
      open.rows = got.items;
      if (got.total !== undefined) open.total = got.total;
      this.#h.redraw();
    } catch {
      // The rows shown stay; the next change reads them again.
    }
  }
}
