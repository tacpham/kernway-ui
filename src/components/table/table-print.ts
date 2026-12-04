/**
 * "Print" in ui-table's export menu (components.md 2.7): the rows in a document of their own, made in
 * a hidden frame and printed from there, so the page around the table is not printed and every
 * chosen row is, not only those drawn.
 * - A title, then a plain table: the columns shown, in their order; cells as the table shows them
 *   (grouped numbers, money, labels, dates in the person's locale).
 * - The header row repeats on every page; a row is not split across pages.
 * - Black on white whatever the screen theme: paper is not dark. So the print sheet's values are
 *   its own, not the screen's tokens.
 * Data reaches the frame as text nodes only (never as HTML). Loaded on first print.
 */
import type { UiRecord } from "../../data/types.ts";
import { cellText, type UiResolvedColumn } from "./table-model.ts";

const SHEET = `
@page { margin: 12mm; }
body { margin: 0; font: 10pt/1.35 system-ui, sans-serif; color: black; background: white; }
h1 { font-size: 13pt; margin: 0 0 6pt; }
table { border-collapse: collapse; inline-size: 100%; }
thead { display: table-header-group; }
th { text-align: start; font-weight: 600; border-block-end: 1pt solid black; }
th, td { padding: 3pt 6pt 3pt 0; vertical-align: top; }
td { border-block-end: 0.5pt solid #999; }
.num { text-align: end; font-variant-numeric: tabular-nums; }
tr { break-inside: avoid; }
`;

/** The print document's content, made in `doc`: the title and the table. */
export function printContent(doc: Document, rows: readonly UiRecord[], columns: readonly UiResolvedColumn[], locale: string, title: string, yesNo: [string, string]): HTMLElement[] {
  const make = <K extends keyof HTMLElementTagNameMap>(tag: K, text?: string, className?: string): HTMLElementTagNameMap[K] => {
    const n = doc.createElement(tag);
    if (text !== undefined) n.textContent = text;
    if (className) n.className = className;
    return n;
  };
  const num = (c: UiResolvedColumn): string | undefined => (c.schema.type === "number" || c.schema.type === "integer" ? "num" : undefined);
  const table = make("table");
  const head = table.createTHead().insertRow();
  for (const c of columns) {
    const th = make("th", c.title, num(c));
    th.scope = "col";
    head.append(th);
  }
  const body = table.createTBody();
  for (const row of rows) {
    const tr = body.insertRow();
    for (const c of columns) tr.append(make("td", cellText(row[c.field], c, locale, yesNo), num(c)));
  }
  return [make("h1", title), table];
}

/** Prints `rows` from a hidden frame, removed once printing is over. */
export function printRows(rows: readonly UiRecord[], columns: readonly UiResolvedColumn[], locale: string, title: string, yesNo: [string, string]): void {
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.tabIndex = -1;
  frame.style.cssText = "position:fixed;inline-size:0;block-size:0;border:0;opacity:0";
  document.body.append(frame);
  const win = frame.contentWindow;
  const doc = frame.contentDocument;
  if (!win || !doc) {
    frame.remove();
    return;
  }
  doc.documentElement.lang = locale;
  doc.title = title;
  const style = doc.createElement("style");
  style.textContent = SHEET;
  doc.head.append(style);
  doc.body.append(...printContent(doc, rows, columns, locale, title, yesNo));
  win.addEventListener("afterprint", () => setTimeout(() => frame.remove()), { once: true });
  win.focus();
  win.print();
}
