/**
 * ui-table's header rows and column layout on screen (components.md 2.3, 2.4):
 * - column titles (a sort button on sortable ones), the "select all on this page" box, a filter row
 *   when a column is filterable, and a resize grip at the end of each column title;
 * - the person's widths (the grid switches to fixed layout once a column is sized) and pinned
 *   columns, which stick to their side while the rest scrolls under them;
 * - dragging a grip resizes its column (all widths are frozen at the first drag, so the others stay
 *   put); a double click fits the column to its content;
 * - the totals row (a footer: each `aggregate` column's value over every row matching the filter);
 * - the selection bar's buttons;
 * - dragging a title (past a few px, so a click still sorts) moves the column among those on its
 *   pinned side; the column menu and its keys do the same without a pointer.
 */
import { t } from "../../dom/i18n.ts";
import { uiConfirm } from "../confirm/ui-confirm.ts";
import type { UiRowContext } from "./table-cell.ts";
import type { UiId, UiPage } from "../../data/types.ts";
import { columnClass, cellText, type UiRowAction, type UiSelection, type UiTableColumn } from "./table-model.ts";
import { dropIndex } from "../../dom/drop-index.ts";
import { moveColumnTo, pinOffsets, resizeColumn, type UiColumnLayout } from "./table-columns.ts";

const node = <K extends keyof HTMLElementTagNameMap>(tag: K, className = "", text = ""): HTMLElementTagNameMap[K] => {
  const n = document.createElement(tag);
  if (className) n.className = className;
  if (text) n.textContent = text;
  return n;
};

/** The header rows; `filters` holds the filter boxes' values, `filter` hears what is typed. */
export function headRows(ctx: UiRowContext, filters: Record<string, string>, filter: (field: string, value: string) => void): HTMLTableRowElement[] {
  const { locale, columns } = ctx;
  const headRow = node("tr");
  headRow.setAttribute("aria-rowindex", "1");
  const th = (className = ""): HTMLTableCellElement => {
    const cell = node("th", className);
    cell.setAttribute("role", "columnheader");
    headRow.append(cell);
    return cell;
  };
  if (ctx.multi) {
    const all = node("input", "ui-table__check");
    all.type = "checkbox";
    // Virtual mode shows no whole page: the box stands for every matching row.
    all.setAttribute("aria-label", t(locale, ctx.spec.mode === "virtual" ? "ui.table.selectAllMatching" : "ui.table.selectAll"));
    all.dataset["uiAction"] = "select-page";
    th("ui-table__select").append(all);
  }
  for (const c of columns) {
    const cell = th(columnClass(c));
    cell.scope = "col";
    if (c["x-ui-sortable"]) {
      const b = node("button", "ui-table__sort", c.title);
      b.type = "button";
      b.dataset["uiAction"] = "sort";
      b.dataset["field"] = c.field;
      const mark = node("span", "ui-table__sort-mark");
      mark.setAttribute("aria-hidden", "true");
      b.append(mark);
      cell.append(b);
    } else cell.textContent = c.title;
    cell.dataset["field"] = c.field;
    const grip = node("span", "ui-table__grip");
    grip.setAttribute("aria-hidden", "true");
    cell.append(grip);
  }
  if (ctx.actions) th("ui-table__actions").append(node("span", "ui-visually-hidden", t(locale, "ui.table.actions")));
  const rows = [headRow];
  // A box to type in for text filters; other kinds (enum, range, …) are built as conditions.
  const typed = (c: (typeof columns)[number]): boolean => c["x-ui-filterable"] === true || c["x-ui-filterable"] === "text";
  if (columns.some(typed)) {
    const fr = node("tr", "ui-table__filters");
    fr.setAttribute("aria-rowindex", "2");
    if (ctx.multi) fr.append(node("td"));
    for (const c of columns) {
      const td = node("td");
      if (typed(c)) {
        td.setAttribute("role", "gridcell");
        const input = node("input", "ui-control ui-table__filter");
        input.type = "search";
        input.dataset["field"] = c.field;
        input.value = filters[c.field] ?? "";
        input.setAttribute("aria-label", t(locale, "ui.table.filter", { column: c.title }));
        input.addEventListener("input", () => filter(c.field, input.value));
        td.append(input);
      }
      fr.append(td);
    }
    if (ctx.actions) fr.append(node("td"));
    rows.push(fr);
  }
  return rows;
}

/** Index of the first column cell (after the selection box). */
const firstColumn = (ctx: UiRowContext): number => (ctx.multi ? 1 : 0);

/** Widths and pins on the drawn grid; call after the rows are drawn. */
export function applyLayout(grid: HTMLTableElement, ctx: UiRowContext, layout: UiColumnLayout): void {
  const head = grid.tHead?.rows[0];
  if (!head) return;
  const first = firstColumn(ctx);
  // The person's width, else the schema's starting one (columns[].width).
  const width = (c: UiTableColumn): number | undefined => layout.widths[c.field] ?? (c.width && c.width > 0 ? c.width : undefined);
  const sized = ctx.columns.some((c) => width(c) !== undefined);
  grid.toggleAttribute("data-ui-sized", sized);
  ctx.columns.forEach((c, i) => {
    const w = width(c);
    (head.cells[first + i] as HTMLElement | undefined)?.style.setProperty("inline-size", w ? `${w}px` : "");
  });
  // A fixed layout gives the actions column no room of its own: as wide as its buttons.
  let actionsWidth = 0;
  if (ctx.actions) {
    actionsWidth = sized ? contentWidth(grid, first + ctx.columns.length) : 0;
    (head.cells[first + ctx.columns.length] as HTMLElement | undefined)?.style.setProperty("inline-size", actionsWidth ? `${actionsWidth}px` : "");
  }
  // Every column sized: the grid is just their sum (the rest of the row stays empty), unless
  // `fill` stretches it to the frame; the selection box as wide as its box.
  const exact = !ctx.spec.fill && ctx.columns.length > 0 && ctx.columns.every((c) => width(c) !== undefined);
  const lead0 = exact && first ? contentWidth(grid, 0) : 0;
  (first ? (head.cells[0] as HTMLElement | undefined) : undefined)?.style.setProperty("inline-size", lead0 ? `${lead0}px` : "");
  grid.toggleAttribute("data-ui-exact", exact);
  if (exact) grid.style.setProperty("--_ui-grid-width", `${ctx.columns.reduce((n, c) => n + width(c)!, lead0 + actionsWidth)}px`);
  else grid.style.removeProperty("--_ui-grid-width");
  const cells = [...head.cells];
  const pins = pinOffsets(ctx.columns, layout, ctx.columns.map((_, i) => cells[first + i]?.getBoundingClientRect().width ?? 0));
  const anyStart = pins.some((p, i) => p !== null && layout.pinned[ctx.columns[i]!.field] === "start");
  const anyEnd = pins.some((p, i) => p !== null && layout.pinned[ctx.columns[i]!.field] === "end");
  const lead = first ? (cells[0]?.getBoundingClientRect().width ?? 0) : 0;
  const tail = ctx.actions ? (cells.at(-1)?.getBoundingClientRect().width ?? 0) : 0;
  // [cell index, side, offset] for every cell that sticks: the selection box and the ⋯ column
  // stick too when columns are pinned beside them.
  const stick: [number, "start" | "end", number][] = [];
  if (first && anyStart) stick.push([0, "start", 0]);
  pins.forEach((p, i) => {
    if (p === null) return;
    const side = layout.pinned[ctx.columns[i]!.field]!;
    stick.push([first + i, side, p + (side === "start" ? lead : tail)]);
  });
  if (ctx.actions && anyEnd) stick.push([cells.length - 1, "end", 0]);
  for (const row of grid.rows) {
    if (row.matches(".ui-table__detail, .ui-table__group, .ui-table__group-more")) continue;
    for (const cell of row.querySelectorAll<HTMLElement>(":scope > [data-ui-pin]")) {
      cell.removeAttribute("data-ui-pin");
      cell.style.insetInlineStart = cell.style.insetInlineEnd = "";
    }
    if (row.matches(".ui-table__spacer, .ui-table__skeleton")) continue;
    for (const [i, side, px] of stick) {
      const cell = row.cells[i] as HTMLElement | undefined;
      if (!cell) continue;
      cell.dataset["uiPin"] = side;
      cell.style.setProperty(side === "start" ? "inset-inline-start" : "inset-inline-end", `${px}px`);
    }
  }
}

/** The content width of column `i` (of the shown ones): what "fit" makes it. */
export function fitWidth(grid: HTMLTableElement, ctx: UiRowContext, i: number): number {
  return contentWidth(grid, firstColumn(ctx) + i);
}

/** The widest content of cell `at` over the rows, with the cell's padding. */
function contentWidth(grid: HTMLTableElement, at: number): number {
  let w = 0;
  for (const row of grid.rows) {
    const cell = row.cells[at];
    if (!cell || row.matches(".ui-table__filters, .ui-table__detail")) continue;
    const pad = parseFloat(getComputedStyle(cell).paddingInlineStart) + parseFloat(getComputedStyle(cell).paddingInlineEnd);
    // The content without the grip (placed in the padding, at the cell's end).
    const range = document.createRange();
    let left = Infinity;
    let right = -Infinity;
    for (const n of cell.childNodes) {
      if ((n as Element).classList?.contains("ui-table__grip")) continue;
      range.selectNode(n);
      const r = range.getBoundingClientRect();
      left = Math.min(left, r.left);
      right = Math.max(right, r.right);
    }
    if (right > left) w = Math.max(w, right - left + pad);
  }
  return Math.ceil(w);
}

/**
 * Drags on the grips of `grid`'s header: the column follows the pointer, and `commit` gets the new
 * layout when the drag ends; a double click on a grip fits its column.
 */
export function resizeGrips(grid: HTMLTableElement, ctx: () => UiRowContext, layout: () => UiColumnLayout, commit: (next: UiColumnLayout) => void): void {
  // A nested table's grips are its own.
  const th = (e: Event): HTMLTableCellElement | null => ((e.target as HTMLElement).closest(".ui-table__grip") && (e.target as HTMLElement).closest("table") === grid ? (e.target as HTMLElement).closest("th") : null);
  grid.addEventListener("pointerdown", (e) => {
    const cell = th(e);
    const field = cell?.dataset["field"];
    if (!cell || !field || e.button !== 0) return;
    e.preventDefault();
    const c = ctx();
    const head = [...cell.parentElement!.children] as HTMLElement[];
    // Freeze every column at its drawn width, so only this one moves.
    let next = layout();
    c.columns.forEach((col, i) => {
      if (!next.widths[col.field]) next = resizeColumn(next, col.field, head[firstColumn(c) + i]?.getBoundingClientRect().width ?? 0);
    });
    const from = cell.getBoundingClientRect().width;
    const x = e.clientX;
    const rtl = getComputedStyle(grid).direction === "rtl";
    grid.setAttribute("data-ui-sized", "");
    c.columns.forEach((col, i) => head[firstColumn(c) + i]?.style.setProperty("inline-size", `${next.widths[col.field]}px`));
    // Moves outside the column still count (no capture for a pointer the browser does not know).
    try {
      cell.setPointerCapture(e.pointerId);
    } catch {
      // keep listening on the cell
    }
    const move = (m: PointerEvent): void => {
      next = resizeColumn(next, field, from + (rtl ? x - m.clientX : m.clientX - x));
      cell.style.inlineSize = `${next.widths[field]}px`;
    };
    const up = (): void => {
      cell.removeEventListener("pointermove", move);
      commit(next);
    };
    cell.addEventListener("pointermove", move);
    cell.addEventListener("pointerup", up, { once: true });
    cell.addEventListener("pointercancel", up, { once: true });
  });
  dragTitles(grid, ctx, layout, commit);
  grid.addEventListener("dblclick", (e) => {
    const cell = th(e);
    const field = cell?.dataset["field"];
    if (!cell || !field) return;
    const c = ctx();
    commit(resizeColumn(layout(), field, fitWidth(grid, c, c.columns.findIndex((col) => col.field === field))));
  });
}

/** Drags on the column titles: the title follows the pointer, the drop moves the column. */
function dragTitles(grid: HTMLTableElement, ctx: () => UiRowContext, layout: () => UiColumnLayout, commit: (next: UiColumnLayout) => void): void {
  let moved = false;
  grid.addEventListener("pointerdown", (e) => {
    const target = e.target as HTMLElement;
    const cell = target.closest<HTMLElement>("thead tr:first-child th[data-field]");
    const field = cell?.dataset["field"];
    if (!cell || !field || e.button !== 0 || target.closest(".ui-table__grip, input") || cell.closest("table") !== grid) return;
    const c = ctx();
    const all = [...cell.parentElement!.children].slice(firstColumn(c), firstColumn(c) + c.columns.length) as HTMLElement[];
    const from = all.indexOf(cell);
    const rects = all.map((h) => h.getBoundingClientRect());
    const x = e.clientX;
    const rtl = getComputedStyle(grid).direction === "rtl";
    let to = from;
    moved = false;
    const move = (m: PointerEvent): void => {
      const dx = m.clientX - x;
      if (!moved && Math.abs(dx) < 6) return;
      if (!moved) {
        moved = true;
        cell.dataset["uiDragging"] = "";
        try {
          cell.setPointerCapture(m.pointerId);
        } catch {
          // keep listening on the grid
        }
      }
      cell.style.translate = `${dx}px 0`;
      const self = rects[from]!;
      const centres = rects.filter((_, i) => i !== from).map((r) => (r.left + r.right) / 2);
      const at = (self.left + self.right) / 2 + dx;
      // Centres in reading order: right to left in an rtl table.
      to = rtl ? centres.length - dropIndex(centres, at) : dropIndex(centres, at);
      all.forEach((h, i) => {
        if (h === cell) return;
        const k = i > from ? i - 1 : i;
        h.toggleAttribute("data-ui-drop", (i > from && k < to) || (i < from && k >= to));
      });
    };
    const done = new AbortController();
    const up = (): void => {
      done.abort();
      all.forEach((h) => {
        h.style.translate = "";
        h.removeAttribute("data-ui-drop");
        delete h.dataset["uiDragging"];
      });
      if (moved && to !== from) commit(moveColumnTo(c.columns, layout(), field, to));
    };
    grid.addEventListener("pointermove", move, { signal: done.signal });
    grid.addEventListener("pointerup", up, { signal: done.signal });
    grid.addEventListener("pointercancel", up, { signal: done.signal });
  });
  // The click that ends a drag does not sort.
  grid.addEventListener("click", (e) => {
    if (!moved) return;
    moved = false;
    e.stopPropagation();
    e.preventDefault();
  }, true);
}

/** The selection bar's buttons: "export" opens the export menu at its button, others `run`. */
export interface UiBulkBar {
  count: number;
  total: number;
  /** "All matching" is selected. */
  all: boolean;
  /** Every row shown is selected and more match: offer "select all matching". */
  more: boolean;
  /** The search or filter changed under the selection (components.md 2.5). */
  asked: "ask" | "dropped" | null;
  actions: UiRowAction[];
  exportMenu(button: HTMLElement): void;
  run(action: UiRowAction, label: string): void;
  /** Keep (asked "ask") or undo (asked "dropped"). */
  answer(): void;
  selectMatching(): void;
  clear(): void;
}

/**
 * The header checkbox's state: of the rows shown, or with no rows given (virtual mode, which shows no
 * whole page) of every matching row; off until the rows are ready.
 */
export function headCheck(head: HTMLElement, selection: UiSelection, ready: boolean, rows: readonly UiId[] | undefined, total: number): void {
  const all = head.querySelector<HTMLInputElement>("[data-ui-action='select-page']");
  if (!all) return;
  all.disabled = !ready || !(rows?.length ?? total);
  const ps = selection.pageState(rows);
  all.checked = ps === "all";
  all.indeterminate = ps === "some";
}

/** The selection bar's content: its question if any, the count, then the bulk actions. */
export function bulkBar(locale: string, b: UiBulkBar): HTMLElement[] {
  const out = b.asked ? selectionNotice(locale, b.asked, b.answer) : [];
  if (!b.count) return out;
  const fmt = (n: number): string => new Intl.NumberFormat(locale).format(n);
  const button = (text: string, click: () => void): HTMLButtonElement => {
    const x = node("button", "ui-button ui-table__button");
    x.type = "button";
    x.textContent = text;
    x.addEventListener("click", click);
    return x;
  };
  const count = node("span", "ui-table__count");
  count.textContent = t(locale, b.all ? "ui.table.allSelected" : "ui.table.selected", { count: fmt(b.count), total: fmt(b.total) });
  out.push(count);
  if (b.more) {
    const more = button(t(locale, "ui.table.selectMatching", { total: fmt(b.total) }), b.selectMatching);
    more.dataset["uiAction"] = "select-matching";
    out.push(more);
  }
  out.push(...bulkButtons(locale, b.actions, b.exportMenu, b.run), button(t(locale, "ui.table.clearSelection"), b.clear));
  return out;
}

/**
 * The question in the selection bar after the search or filter changed under a selection
 * (components.md 2.5): keep the rows picked before (dropping them is the bar's Clear selection),
 * or, when "all matching" was dropped, undo the change.
 */
export function selectionNotice(locale: string, asked: "ask" | "dropped", answer: () => void): HTMLElement[] {
  const ask = asked === "ask";
  const text = document.createElement("span");
  text.className = "ui-table__notice";
  text.textContent = t(locale, ask ? "ui.table.filterChangedAsk" : "ui.table.filterChangedDropped");
  const b = document.createElement("button");
  b.type = "button";
  b.className = "ui-button ui-table__button";
  b.dataset["uiAction"] = ask ? "keep-selection" : "undo-filter";
  b.textContent = t(locale, ask ? "ui.table.keepSelection" : "ui.table.undoFilter");
  b.addEventListener("click", answer);
  return [text, b];
}

function bulkButtons(locale: string, actions: UiRowAction[], exportMenu: (button: HTMLElement) => void, run: (action: UiRowAction, label: string) => void): HTMLElement[] {
  return actions
    .filter((a) => a.type !== "separator")
    .map((a) => {
      const label = a.label ? t(locale, a.label) : a.name ?? "";
      const b = node("button", "ui-button ui-table__button");
      b.type = "button";
      b.textContent = label;
      if (a.danger) b.dataset["uiDanger"] = "";
      if (a.name === "export") {
        b.textContent = t(locale, "ui.table.export");
        b.setAttribute("aria-haspopup", "menu");
        b.setAttribute("aria-expanded", "false");
        b.addEventListener("click", () => exportMenu(b));
      } else b.addEventListener("click", () => run(a, label));
      return b;
    });
}

/**
 * The totals row in `grid`'s footer: each aggregated column's total (`sums`, the server's, over
 * every row matching the filter), formatted like its cells; "Totals" in the first cell when that
 * column has none. No aggregated column: no footer.
 */
export function footRow(grid: HTMLTableElement, ctx: UiRowContext, sums: UiPage["aggregates"]): void {
  if (!ctx.columns.some((c) => c.aggregate)) return void grid.tFoot?.remove();
  const { locale } = ctx;
  const tr = node("tr", "ui-table__totals");
  tr.setAttribute("role", "row");
  const cell = (className = ""): HTMLTableCellElement => {
    const td = node("td", className);
    td.setAttribute("role", "gridcell");
    tr.append(td);
    return td;
  };
  if (ctx.multi) cell();
  ctx.columns.forEach((c, i) => {
    const op = c.aggregate;
    const td = cell(op === "count" ? "ui-table__num ui-table__align-end" : columnClass(c));
    if (!op) {
      if (i === 0) td.textContent = t(locale, "ui.table.totals");
      return;
    }
    const v = sums?.[c.field]?.[op];
    const label = `${c.title} · ${t(locale, `ui.table.${op}`)}`;
    td.dataset["label"] = label;
    td.title = label;
    td.textContent = v === undefined ? "—" : op === "count" ? new Intl.NumberFormat(ctx.numbers).format(v) : cellText(v, c, locale, ["", ""], ctx.numbers);
  });
  if (ctx.actions) cell();
  (grid.tFoot ?? grid.createTFoot()).replaceChildren(tr);
}

/**
 * The status line's parts: why there are no rows (failed with Try again; none, or none matching
 * with Clear filters) or that the first rows are loading; nothing when rows are shown.
 */
export function statusParts(locale: string, state: string, empty: boolean, first: boolean, filters: number, retry: () => void, clear: () => void): HTMLElement[] {
  const button = (text: string, act: () => void): HTMLButtonElement => {
    const b = node("button", "ui-button ui-table__button", text);
    b.type = "button";
    b.addEventListener("click", act);
    return b;
  };
  if (state === "failed") return [node("span", "", t(locale, "ui.table.failed")), button(t(locale, "ui.table.retry"), retry)];
  if (state === "ready" && empty) {
    const parts = [node("span", "", t(locale, filters ? "ui.table.emptyFiltered" : "ui.table.empty"))];
    if (filters) parts.push(button(t(locale, "ui.table.clearFilters", { count: filters }), clear));
    return parts;
  }
  return state === "loading" && first ? [node("span", "", t(locale, "ui.table.loading"))] : [];
}

/** A toolbar button that opens a menu (Columns, Export). */
export function menuButton(text: string, className: string, open: (b: HTMLButtonElement) => void): HTMLButtonElement {
  const b = node("button", `ui-button ui-table__button ${className}`, text);
  b.type = "button";
  b.setAttribute("aria-haspopup", "menu");
  b.setAttribute("aria-expanded", "false");
  b.addEventListener("click", () => open(b));
  return b;
}

/** The toolbar's search box, controlling the grid. */
export function searchBox(locale: string, grid: string, value: string, typed: (text: string) => void): HTMLInputElement {
  const box = node("input", "ui-control ui-table__search");
  box.type = "search";
  box.setAttribute("aria-label", t(locale, "ui.table.search"));
  box.placeholder = `${t(locale, "ui.table.search")}…`;
  box.setAttribute("aria-controls", grid);
  box.value = value;
  box.addEventListener("input", () => typed(box.value));
  return box;
}

/**
 * Runs `action` on `what` (a row's name, or "12 rows"): asks first when it says `confirm`, then
 * sends `event` with `detail` from `table`.
 */
export async function runAction(table: HTMLElement, locale: string, action: UiRowAction, label: string, what: string, event: string, detail: Record<string, unknown>): Promise<void> {
  if (action.confirm && !(await uiConfirm(table, { title: t(locale, "ui.table.confirm", { action: label, row: what }), message: t(locale, "ui.confirm.irreversible"), confirm: label, ...(action.danger ? { danger: true } : {}) }))) return;
  table.dispatchEvent(new CustomEvent(event, { bubbles: true, cancelable: true, detail: { name: action.name, ...detail } }));
}
