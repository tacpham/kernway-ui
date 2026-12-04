/**
 * ui-table's header rows (components.md 2.3, 2.4): column titles (a sort button on sortable ones),
 * the "select all on this page" box, and a filter row when a column is filterable.
 */
import { t } from "../../dom/i18n.ts";
import type { UiRowContext } from "./table-cell.ts";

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
    all.setAttribute("aria-label", t(locale, "ui.table.selectAll"));
    all.dataset["uiAction"] = "select-page";
    th("ui-table__select").append(all);
  }
  for (const c of columns) {
    const cell = th(c.schema.type === "number" || c.schema.type === "integer" ? "ui-table__num" : "");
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
  }
  if (ctx.actions) th("ui-table__actions").append(node("span", "ui-visually-hidden", t(locale, "ui.table.actions")));
  const rows = [headRow];
  if (columns.some((c) => c["x-ui-filterable"])) {
    const fr = node("tr", "ui-table__filters");
    fr.setAttribute("aria-rowindex", "2");
    if (ctx.multi) fr.append(node("td"));
    for (const c of columns) {
      const td = node("td");
      if (c["x-ui-filterable"]) {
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
