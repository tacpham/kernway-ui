/**
 * The parts `<ui-import>` draws, one per step (components.md 5), without its state: the column
 * mapping table, the preview table with its editable cells, and the report. Data reaches the page
 * as text only.
 */
import { el } from "../../dom/field-element.ts";
import { errorText, t } from "../../dom/i18n.ts";
import type { UiImportReport } from "../../data/types.ts";
import type { UiImportField, UiImportMapping } from "./import-map.ts";
import type { UiImportCell, UiImportTable } from "./import-parse.ts";
import type { UiImportRow } from "./import-map.ts";

const text = (c: UiImportCell | undefined): string => (c === null || c === undefined ? "" : String(c));

/** File column | examples | the field it fills (a select per column). */
export function mappingTable(locale: string, table: UiImportTable, fields: readonly UiImportField[], mapping: UiImportMapping, change: (column: number, field: string | null) => void): HTMLTableElement {
  const head = el("tr", {}, ...[t(locale, "ui.import.fileColumn"), t(locale, "ui.import.examples"), t(locale, "ui.import.field")].map((h) => el("th", { scope: "col" }, h)));
  const rows = table.headers.map((h, i) => {
    const select = el("select", { class: "ui-control ui-import__field" });
    select.setAttribute("aria-label", t(locale, "ui.import.fieldFor", { column: h }));
    select.append(el("option", { value: "" }, t(locale, "ui.import.skipColumn")));
    for (const f of fields) {
      const used = mapping.includes(f.field) && mapping[i] !== f.field;
      select.append(el("option", { value: f.field, disabled: used }, f.required ? `${f.title} *` : f.title));
    }
    select.value = mapping[i] ?? "";
    select.addEventListener("change", () => change(i, select.value || null));
    const examples = table.rows
      .map((r) => text(r[i]))
      .filter(Boolean)
      .slice(0, 3)
      .join(" · ");
    return el("tr", {}, el("th", { scope: "row" }, h), el("td", { class: "ui-import__examples" }, examples), el("td", {}, select));
  });
  return el("table", { class: "ui-import__table" }, el("thead", {}, head), el("tbody", {}, ...rows));
}

/** The state of one preview row's cells: invalid ones marked, their messages under them. */
export function markRow(tr: HTMLTableRowElement, locale: string, fields: readonly (UiImportField | undefined)[], row: UiImportRow): void {
  tr.toggleAttribute("data-ui-invalid", row.errors.length > 0);
  fields.forEach((f, k) => {
    const td = tr.cells[k + 1];
    const input = td?.querySelector("input");
    if (!td || !input || !f) return;
    const errors = row.errors.filter((e) => e.path === `/${f.field}` || e.path.startsWith(`/${f.field}/`));
    const note = td.querySelector<HTMLElement>(".ui-import__error");
    if (!errors.length) {
      input.removeAttribute("aria-invalid");
      input.removeAttribute("aria-describedby");
      note?.remove();
      return;
    }
    const message = errors.map((e) => errorText(locale, e)).join(" ");
    const id = `${input.id}-error`;
    const box = note ?? el("span", { class: "ui-import__error", id });
    box.textContent = message;
    if (!note) td.append(box);
    input.setAttribute("aria-invalid", "true");
    input.setAttribute("aria-describedby", id);
  });
}

/**
 * The preview: a row number, then each mapped field, its cell an input to fix the value
 * (`edit(row, column, text)`); rows `shown` of `order` (indexes into the table's rows).
 */
export function previewTable(
  locale: string,
  id: string,
  table: UiImportTable,
  mapping: UiImportMapping,
  fields: readonly UiImportField[],
  rows: readonly UiImportRow[],
  order: readonly number[],
  edit: (row: number, column: number, value: string, tr: HTMLTableRowElement) => void,
): HTMLTableElement {
  const byField = new Map(fields.map((f) => [f.field, f]));
  const columns = mapping.map((f, i) => [i, f ? byField.get(f) : undefined] as const).filter(([, f]) => f);
  const head = el("tr", {}, el("th", { scope: "col", class: "ui-import__num" }, t(locale, "ui.import.row")), ...columns.map(([, f]) => el("th", { scope: "col" }, f!.title)));
  const body = order.map((r) => {
    const tr = el("tr", { "data-row": String(r) });
    tr.append(el("th", { scope: "row", class: "ui-import__num" }, String(r + 1)));
    for (const [i, f] of columns) {
      const input = el("input", { class: "ui-control ui-import__cell", value: text(table.rows[r]?.[i]), id: `${id}-${r}-${i}` });
      input.setAttribute("aria-label", t(locale, "ui.import.cell", { field: f!.title, row: r + 1 }));
      input.addEventListener("change", () => edit(r, i, input.value, tr));
      tr.append(el("td", {}, input));
    }
    markRow(tr, locale, columns.map(([, f]) => f), rows[r]!);
    return tr;
  });
  return el("table", { class: "ui-import__table ui-import__preview" }, el("thead", {}, head), el("tbody", {}, ...body));
}

/** The report: counts, the failed rows (the first 50), the server's file of them. */
export function reportView(locale: string, report: UiImportReport, fields: readonly UiImportField[], url: string | null): HTMLElement[] {
  const fmt = (n: number): string => new Intl.NumberFormat(locale).format(n);
  const titles = new Map(fields.map((f) => [`/${f.field}`, f.title]));
  const rows = [...new Set(report.failed.map((f) => f.row))];
  const out: HTMLElement[] = [
    el(
      "p",
      { class: "ui-import__summary" },
      [
        t(locale, "ui.import.done", { count: fmt(report.done) }),
        report.skipped ? t(locale, "ui.import.skipped", { count: fmt(report.skipped) }) : "",
        rows.length ? t(locale, "ui.import.failed", { count: fmt(rows.length) }) : "",
      ]
        .filter(Boolean)
        .join(" "),
    ),
  ];
  if (report.failed.length) {
    const list = el("ul", { class: "ui-import__failures" });
    for (const f of report.failed.slice(0, 50)) {
      const where = f.path ? (titles.get(f.path) ?? f.path) : "";
      list.append(el("li", {}, `${t(locale, "ui.import.rowN", { row: f.row })}${where ? ` · ${where}` : ""}: ${errorText(locale, f)}`));
    }
    out.push(list);
  }
  if (url) {
    const a = el("a", { href: url, class: "ui-import__download" }, t(locale, "ui.import.downloadFailed"));
    a.download = "";
    out.push(el("p", {}, a));
  }
  return out;
}
