/**
 * A body row of ui-table (rowElement), and what a table cell shows (components.md 2): the first
 * column's text as the link to the row's detail page, a `badge` column as a badge in its tone, a `truncate` column cut to one line with
 * "…" (ui-truncate shows the whole text on hover and focus), anything else as text. An empty
 * value shows "—" titled "No value", so the cell is not mistaken for a gap and has a name.
 */
import { safeUrl } from "../../dom/safe-url.ts";
import { inkOn, normalizeColor } from "../color/color-model.ts";
import { badge, toneFor } from "../badge/ui-badge.ts";
import { t } from "../../dom/i18n.ts";
import "../truncate/ui-truncate.ts";
import { columnClass, refOf, titleColumn, cellText, routeFor, type UiResolvedColumn, type UiRowAction, type UiTableSpec } from "./table-model.ts";
import type { UiDataClient } from "../../data/client.ts";

export interface UiRowContext {
  spec: UiTableSpec;
  columns: UiResolvedColumn[];
  locale: string;
  /** The locale numbers are written in (`data-ui-number-locale`, else `locale`). */
  numbers: string;
  /** The locale dates are written in (`data-ui-date-locale`, else `locale`). */
  dates?: string;
  multi: boolean;
  /** An actions cell at the end of each row. */
  actions: boolean;
  /** Actions shown as buttons in the row (`inline`), in order; the rest go in the `⋯` menu. */
  inline: UiRowAction[];
  /** Whether a `⋯` menu is needed (actions not inline). */
  menu: boolean;
  /** The row's name, for the checkbox and the ⋯ button. */
  name: (row: Record<string, unknown>) => string;
  /** The data client: a reference column's record names (its batched labels). */
  client?: UiDataClient | null;
}

/** Row `index` of the drawn rows, `rowIndex` its aria-rowindex. */
export function rowElement(ctx: UiRowContext, row: Record<string, unknown>, index: number, rowIndex: number, selected: boolean, current: boolean): HTMLTableRowElement {
  const { spec, locale } = ctx;
  const make = <K extends keyof HTMLElementTagNameMap>(tag: K, className = ""): HTMLElementTagNameMap[K] => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    return node;
  };
  const cell = (className = ""): HTMLTableCellElement => {
    const td = make("td", className);
    td.setAttribute("role", "gridcell");
    tr.append(td);
    return td;
  };
  const tr = make("tr");
  tr.setAttribute("role", "row");
  tr.setAttribute("aria-rowindex", String(rowIndex));
  tr.dataset["index"] = String(index);
  tr.dataset["key"] = String(row[spec.rowKey ?? "id"]);
  if (current) tr.setAttribute("aria-current", "true");
  if (spec.selection !== "none") tr.setAttribute("aria-selected", String(selected));
  if (ctx.multi) {
    const box = make("input", "ui-table__check");
    box.type = "checkbox";
    box.checked = selected;
    box.dataset["uiAction"] = "select-row";
    box.setAttribute("aria-label", t(locale, "ui.table.selectRow", { row: ctx.name(row) }));
    cell("ui-table__select").append(box);
  }
  const title = titleColumn(ctx.columns, spec);
  ctx.columns.forEach((c, ci) => {
    const text = cellText(row[c.field], c, locale, [t(locale, "ui.value.yes"), t(locale, "ui.value.no")], ctx.numbers, ctx.dates);
    const td = cell(columnClass(c));
    td.dataset["label"] = c.title;
    td.dataset["field"] = c.field;
    fillCell(td, text, c, row, c === title && spec.rowClick === "open" && spec.detailRoute ? routeFor(spec.detailRoute, row) : null, locale);
    // Another resource's id: its record's name once known (labels are read in one request per resource).
    const ref = refOf(c);
    const id = row[c.field];
    if (ref.resource && ctx.client && (typeof id === "string" || typeof id === "number") && id !== "") {
      void ctx.client.label(ref.resource, id, ref.labelField).then((name) => void ((td.querySelector("a") ?? td).textContent = name));
    }
    if (ci === 0 && spec.expand) {
      // ▸ opens the row's details under it (table-expand.ts); its state is set once drawn.
      const open = make("button", "ui-button ui-table__expander");
      open.type = "button";
      open.dataset["uiAction"] = "expand";
      open.dataset["uiQuiet"] = "";
      open.dataset["uiSize"] = "small";
      open.setAttribute("aria-expanded", "false");
      open.setAttribute("aria-label", t(locale, "ui.table.expand", { row: ctx.name(row) }));
      td.prepend(open);
    }
  });
  if (ctx.actions) {
    const td = cell("ui-table__actions");
    ctx.inline.forEach((a, i) => {
      const label = a.label ? t(locale, a.label) : (a.name ?? "");
      const b = make("button", "ui-button ui-table__do");
      b.type = "button";
      b.textContent = a.icon ?? label;
      b.dataset["uiQuiet"] = "";
      b.dataset["uiSize"] = "small";
      b.dataset["uiAction"] = "row-do";
      b.dataset["uiIndex"] = String(i);
      if (a.danger) b.dataset["uiDanger"] = "";
      // A picture alone says nothing: its label (and the row) is its name and its tooltip.
      if (a.icon) {
        b.setAttribute("aria-label", `${label}, ${ctx.name(row)}`);
        b.title = label;
      }
      td.append(b);
    });
    if (ctx.menu) {
      const more = make("button", "ui-button ui-table__more");
      more.type = "button";
      more.textContent = "⋯";
      more.dataset["uiQuiet"] = "";
      more.dataset["uiSize"] = "small";
      more.dataset["uiAction"] = "row-menu";
      more.setAttribute("aria-haspopup", "menu");
      more.setAttribute("aria-expanded", "false");
      more.setAttribute("aria-label", t(locale, "ui.table.rowActions", { row: ctx.name(row) }));
      td.append(more);
    }
  }
  return tr;
}

/**
 * Virtual mode: `rows` from `start` into `body` (skeletons for those not loaded), between spacers
 * of `before` and `after` px. Returns the loaded rows, in the order of their `data-index`.
 */
export function windowRows(
  body: HTMLElement,
  ctx: UiRowContext,
  rows: (Record<string, unknown> | undefined)[],
  start: number,
  before: number,
  after: number,
  headCount: number,
  state: (row: Record<string, unknown>) => [selected: boolean, current: boolean],
): Record<string, unknown>[] {
  const cols = ctx.columns.length + (ctx.multi ? 1 : 0) + (ctx.actions ? 1 : 0);
  const loaded: Record<string, unknown>[] = [];
  const spacer = (px: number): HTMLTableRowElement => {
    const tr = document.createElement("tr");
    tr.className = "ui-table__spacer";
    tr.setAttribute("aria-hidden", "true");
    const td = tr.insertCell();
    td.colSpan = cols;
    td.style.blockSize = `${px}px`;
    return tr;
  };
  // The cell with focus is drawn again: focus goes to the new one (the grid's focusin keeps the tab stop).
  const active = document.activeElement;
  const focus = active && body.contains(active) ? [active.closest("tr")?.getAttribute("aria-rowindex"), active.closest("td")?.cellIndex ?? 0] : null;
  body.replaceChildren(
    spacer(before),
    ...rows.map((row, k) => (row ? rowElement(ctx, row, loaded.push(row) - 1, start + k + 1 + headCount, ...state(row)) : skeletonRow(cols))),
    spacer(after),
  );
  const cell = focus ? body.querySelector<HTMLTableRowElement>(`tr[aria-rowindex="${String(focus[0])}"]`)?.cells[Number(focus[1])] : undefined;
  (cell?.querySelector<HTMLElement>("a, button, input") ?? cell)?.focus({ preventScroll: true });
  return loaded;
}

/** A placeholder row of `cols` cells while its data loads. */
export function skeletonRow(cols: number): HTMLTableRowElement {
  const tr = document.createElement("tr");
  tr.className = "ui-table__skeleton";
  tr.setAttribute("aria-hidden", "true");
  for (let i = 0; i < cols; i++) tr.insertCell().append(document.createElement("span"));
  return tr;
}

export function fillCell(td: HTMLElement, text: string, c: UiResolvedColumn, row: Record<string, unknown>, href: string | null, locale: string): void {
  const widget = c.widget ?? c.schema.widget;
  const own = { ...((c.schema["x-ui-options"] ?? {}) as Record<string, unknown>), ...(c["x-ui-options"] ?? {}) };
  if (widget === "avatar") return void td.append(avatarCell(row[c.field], own, row, locale));
  if (widget === "swatch") return void td.append(swatchCell(row[c.field], own, row, locale));
  if (href !== null) {
    const a = document.createElement("a");
    a.href = href;
    a.className = "ui-table__link";
    a.textContent = text;
    // The row is the tab stop (grid keyboard); the link is reached by Enter on it.
    a.tabIndex = -1;
    td.append(a);
  } else if (text === "") {
    const none = document.createElement("span");
    none.className = "ui-table__empty";
    none.title = t(locale, "ui.value.none");
    none.textContent = "—";
    td.append(none);
  }
  else if ((c.widget ?? c.schema.widget) === "badge") td.append(badge(text, toneFor(c.schema["x-ui-options"], row[c.field])));
  else if ((c.widget ?? c.schema.widget) === "check" && typeof row[c.field] === "boolean") {
    // ✓ / ✗ in the success / danger colour; the words (yes / no) are its name.
    const mark = document.createElement("span");
    mark.className = "ui-table__mark";
    mark.dataset["uiValue"] = String(row[c.field]);
    mark.setAttribute("role", "img");
    mark.setAttribute("aria-label", text);
    mark.textContent = row[c.field] ? "✓" : "✗";
    td.append(mark);
  }
  else if (c.truncate) {
    const cut = document.createElement("ui-truncate");
    cut.textContent = text;
    td.append(cut);
  } else td.textContent = text;
}

/**
 * `"widget": "avatar"`: the field is a picture's address; `x-ui-options.nameField` names the person
 * (the initials when there is no picture). Neither: a person's outline.
 */
function avatarCell(value: unknown, o: Record<string, unknown>, row: Record<string, unknown>, locale: string): HTMLElement {
  const name = typeof o["nameField"] === "string" ? String(row[o["nameField"]] ?? "") : "";
  // From the record: only a picture's address (web, blob or data:image) reaches the img.
  const src = typeof value === "string" && value ? (safeUrl(value, true) ?? "") : "";
  if (!src && !name) {
    const none = document.createElement("span");
    none.className = "ui-table__person";
    // The row is named by its title cell: the picture adds nothing to hear.
    none.setAttribute("aria-hidden", "true");
    return none;
  }
  if (!customElements.get("ui-avatar")) void import("../avatar/ui-avatar.ts");
  const a = document.createElement("ui-avatar");
  a.setAttribute("size", "small");
  a.setAttribute("decorative", "");
  a.setAttribute("name", name);
  if (src) a.setAttribute("src", src);
  return a;
}

/**
 * `"widget": "swatch"`: the field is a colour, shown as a chip with a sample text (`x-ui-options.text`,
 * default "Aa") in the colour of `x-ui-options.fore` (a field) or the ink that reads on it.
 */
function swatchCell(value: unknown, o: Record<string, unknown>, row: Record<string, unknown>, locale: string): HTMLElement {
  const code = (v: unknown): string | null => (typeof v === "string" && /^#[0-9a-f]{3}(?:[0-9a-f]{3})?$/i.test(v.trim()) ? v.trim() : null);
  const bg = code(value);
  const fg = typeof o["fore"] === "string" ? code(row[o["fore"]]) : null;
  const chip = document.createElement("span");
  chip.className = "ui-table__swatch";
  chip.setAttribute("role", "img");
  if (!bg) {
    chip.dataset["uiEmpty"] = "";
    chip.setAttribute("aria-label", t(locale, "ui.value.none"));
    return chip;
  }
  chip.style.setProperty("--_bg", bg);
  chip.style.setProperty("--_fg", fg ?? inkOn(normalizeColor(bg) ?? "#ffffff"));
  chip.textContent = typeof o["text"] === "string" ? o["text"] : "Aa";
  chip.setAttribute("aria-label", fg ? `${bg} / ${fg}` : bg);
  return chip;
}

// --- the grid's own cells ------------------------------------------------------------------------
// An expanded row's content (a nested table, a record, an app's renderer) is not part of the grid:
// its keys, clicks and focus are its own.

/** `node` is inside the content of one of `grid`'s expanded rows (not the row's cell itself). */
function nested(grid: HTMLTableElement, node: Element): boolean {
  const td = node.parentElement?.closest(".ui-table__detail > td");
  return !!td && grid.contains(td);
}

/** [row, cell] of a cell of `grid` or of the control inside it; null in an expanded row's content. */
export function gridPosition(grid: HTMLTableElement, node: HTMLElement): [number, number] | null {
  const cell = node.closest<HTMLTableCellElement>("td, th");
  const tr = cell?.parentElement as HTMLTableRowElement | null;
  if (!cell || !tr || tr.closest("table") !== grid || nested(grid, node)) return null;
  return [tr.rowIndex, cell.cellIndex];
}

/** The focus target of cell [r, c]: its control when it has one, else the cell (an expanded row: its cell). */
export function gridAt(grid: HTMLTableElement, r: number, c: number): HTMLElement | null {
  const rows = grid.rows;
  const row = rows[Math.max(0, Math.min(r, rows.length - 1))];
  const cell = row?.cells[Math.max(0, Math.min(c, (row?.cells.length ?? 1) - 1))];
  if (!cell) return null;
  return (row!.classList.contains("ui-table__detail") ? null : cell.querySelector<HTMLElement>("a, button, input")) ?? cell;
}

/** One tab stop for the whole grid: `target` (or the first body cell, after `heads` header rows). */
export function gridStop(grid: HTMLTableElement, target: HTMLElement | null, heads: number): void {
  if (target && nested(grid, target)) return;
  const t = target && gridPosition(grid, target) ? target : gridAt(grid, heads, 0) ?? gridAt(grid, 0, 0);
  for (const x of grid.querySelectorAll<HTMLElement>("[tabindex='0'], a, button, input, td, th")) {
    // Not the new stop itself: taking its tabindex away, even for a moment, makes the browser blur it.
    if (x === t || nested(grid, x)) continue;
    if (x.matches("td, th")) x.removeAttribute("tabindex");
    else x.tabIndex = -1;
  }
  if (t) {
    t.tabIndex = 0;
    if (document.activeElement && grid.contains(document.activeElement) && document.activeElement !== t && target) t.focus();
  }
}
