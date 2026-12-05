/**
 * In-cell editing of ui-table (components.md 2.10), with `x-ui-table.edit`:
 * - `"row"`: a row's changes are saved in one request when focus leaves the row (or on Enter).
 * - `"batch"`: changes stay as drafts (the cells are marked) until "Save changes"; "Discard
 *   changes" puts the rows back. Drafts outlive paging and redraws.
 *
 * Double click or F2 on a cell opens the field's own widget in it (the one a form would use; a
 * list of choices is a select), bound to a form of the row, so the schema's rules check it as in a
 * form. Enter or leaving the cell keeps the value (an invalid one keeps the editor open with its
 * message), Tab keeps it and edits the next editable cell, Escape puts the old value back.
 * Read-only columns (`readOnly`) and the row key are not editable. A save goes through the data
 * client (`patch`: the rows show the change at once and go back if the server refuses); the
 * server's field errors open the cell they belong to. Outcomes are said in the status note.
 */
import { signal } from "../../core/signal.ts";
import { UiProblem } from "../../core/problem.ts";
import type { UiReadonlySignal } from "../../core/signal.ts";
import type { UiDataClient } from "../../data/client.ts";
import type { UiRecord } from "../../data/types.ts";
import { provide } from "../../dom/context.ts";
import { el } from "../../dom/field-element.ts";
import { errorText, localeOf, numberLocaleOf, t } from "../../dom/i18n.ts";
import { uiLoad } from "../../dom/loader.ts";
import { widgetTag } from "../../dom/widgets.ts";
import { createForm, type UiForm } from "../../form/form.ts";
import type { UiSchema } from "../../schema/types.ts";
import { fillCell } from "./table-cell.ts";
import { cellText, routeFor, tableSpec, type UiResolvedColumn } from "./table-model.ts";

export interface UiEditHost {
  grid: HTMLTableElement;
  note: HTMLElement;
  schema: UiReadonlySignal<UiSchema | null>;
  client: UiReadonlySignal<UiDataClient | null>;
  resource(): string | undefined;
  /** The drawn rows, by their `data-index`. */
  rows(): UiRecord[];
  columns(): UiResolvedColumn[];
}

interface Draft {
  row: UiRecord;
  form: UiForm;
  /** The fields changed from `row`. */
  changed: Set<string>;
}

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

export class UiTableEditing {
  readonly #table: HTMLElement;
  readonly #h: UiEditHost;
  readonly #drafts = new Map<string, Draft>();
  /** The batch bar: count, Save changes, Discard changes. */
  readonly #bar: HTMLElement;
  #open: { td: HTMLElement; key: string; field: string; before: unknown; draft: Draft } | null = null;
  #saving = false;

  constructor(table: HTMLElement, h: UiEditHost) {
    this.#table = table;
    this.#h = h;
    const locale = this.#locale;
    const save = el("button", { type: "button", class: "ui-button", "data-ui-primary": "" }, t(locale, "ui.edit.save"));
    const discard = el("button", { type: "button", class: "ui-button" }, t(locale, "ui.edit.discard"));
    save.addEventListener("click", () => void this.saveAll());
    discard.addEventListener("click", () => this.discard());
    this.#bar = el("div", { class: "ui-table__edits", hidden: true }, el("span", { class: "ui-table__edits-count" }), save, discard);
    this.#bar.setAttribute("role", "region");
    this.#bar.setAttribute("aria-label", t(locale, "ui.edit.bar"));
    table.querySelector(".ui-table__toolbar")?.after(this.#bar);

    h.grid.addEventListener("dblclick", (e) => {
      const td = (e.target as HTMLElement).closest<HTMLElement>("tbody td[data-field]");
      if (td && !(e.target as HTMLElement).closest(".ui-table__editor, a, button, input")) this.edit(td);
    });
    h.grid.addEventListener("keydown", (e) => {
      const td = (e.target as HTMLElement).closest<HTMLElement>("tbody td[data-field]");
      if (e.key === "F2" && td && !td.querySelector(".ui-table__editor")) {
        e.preventDefault();
        this.edit(td);
      }
    });
    // A redraw (a page, a sort, fresh data) puts the drafts back on their rows.
    const body = h.grid.tBodies[0];
    if (body) new MutationObserver(() => this.#repaint()).observe(body, { childList: true });
  }

  get #locale(): string {
    return localeOf(this.#table);
  }

  get #mode(): "row" | "batch" {
    return tableSpec(this.#h.schema.peek() ?? {}).edit === "batch" ? "batch" : "row";
  }

  /** Whether `column` may be edited. */
  editable(column: UiResolvedColumn): boolean {
    const spec = tableSpec(this.#h.schema.peek() ?? {});
    return !!spec.edit && column.schema.readOnly !== true && column.field !== (spec.rowKey ?? "id");
  }

  /** Rows with changes not saved yet. */
  get pending(): number {
    return [...this.#drafts.values()].filter((d) => d.changed.size).length;
  }

  #row(td: HTMLElement): { tr: HTMLElement; row: UiRecord; key: string } | null {
    const tr = td.closest<HTMLElement>("tr");
    const row = this.#h.rows()[Number(tr?.dataset["index"] ?? -1)];
    return tr && row ? { tr, row, key: tr.dataset["key"] ?? "" } : null;
  }

  #draft(key: string, row: UiRecord): Draft {
    let d = this.#drafts.get(key);
    if (!d) {
      d = { row, form: createForm({ schema: this.#h.schema.peek() ?? {}, value: row }), changed: new Set() };
      this.#drafts.set(key, d);
    }
    return d;
  }

  /** Opens the editor of cell `td` (one at a time; an open one is kept first). */
  edit(td: HTMLElement, before?: { value: unknown }): void {
    const column = this.#h.columns().find((c) => c.field === td.dataset["field"]);
    const at = this.#row(td);
    if (!column || !at || !this.editable(column) || this.#saving) return;
    if (this.#open && !this.#keep()) return;
    const draft = this.#draft(at.key, at.row);
    const path = `/${column.field}`;
    const s = column.schema;
    // A list of choices is a select in a cell, whatever shows it (a badge, radio buttons).
    const tag = s.enum !== undefined ? "ui-select" : widgetTag(s);
    const widget = document.createElement(tag);
    widget.setAttribute("path", path);
    widget.setAttribute("label", column.title);
    const box = el("div", { class: "ui-table__editor" }, widget);
    provide(box, "form", signal(draft.form));
    this.#open = { td, key: at.key, field: column.field, before: before ? before.value : draft.form.get(path), draft };
    td.replaceChildren(box);
    td.dataset["uiEditing"] = "";
    // The grid's own keys and clicks stop at the editor.
    box.addEventListener("click", (e) => e.stopPropagation());
    box.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if (e.defaultPrevented) return;
      if (e.key === "Escape") {
        e.preventDefault();
        this.cancel();
      } else if (e.key === "Enter" && !(e.target instanceof HTMLTextAreaElement)) {
        e.preventDefault();
        if (this.#keep() && this.#mode === "row") void this.save(at.key);
      } else if (e.key === "Tab") {
        e.preventDefault();
        const next = this.#next(td, e.shiftKey ? -1 : 1);
        if (this.#keep()) {
          if (next) this.edit(next);
          else td.focus();
        }
      }
    });
    box.addEventListener("focusout", () => {
      // After the focus has moved: leaving the cell keeps the value.
      setTimeout(() => {
        if (this.#open?.td === td && !box.contains(document.activeElement)) this.#keep(false);
      });
    });
    at.tr.addEventListener("focusout", this.#leaveRow);
    void uiLoad(tag).then(() =>
      requestAnimationFrame(() => {
        if (this.#open?.td !== td) return;
        const control = widget.querySelector<HTMLElement>("input, select, textarea, button, [tabindex]");
        control?.focus();
        if (control instanceof HTMLInputElement) control.select();
      }),
    );
  }

  /** The next editable cell of `td`'s row in `step` direction. */
  #next(td: HTMLElement, step: 1 | -1): HTMLElement | null {
    const cells = [...(td.closest("tr")?.querySelectorAll<HTMLElement>("td[data-field]") ?? [])].filter((c) => {
      const column = this.#h.columns().find((x) => x.field === c.dataset["field"]);
      return column && this.editable(column);
    });
    return cells[cells.indexOf(td) + step] ?? null;
  }

  /**
   * Keeps the open editor's value: false (and the editor stays, with its message) when it is not
   * valid. `focus`: the cell takes the focus back.
   */
  #keep(focus = true): boolean {
    const open = this.#open;
    if (!open) return true;
    const field = open.draft.form.field(`/${open.field}`);
    field.touch();
    if (field.error.peek()) return false;
    this.#open = null;
    const value = open.draft.form.get(`/${open.field}`);
    if (same(value, open.draft.row[open.field])) open.draft.changed.delete(open.field);
    else open.draft.changed.add(open.field);
    this.#paintCell(open.td, open.draft);
    if (focus) open.td.focus();
    this.#count();
    return true;
  }

  /** Closes the open editor with its old value back. */
  cancel(): void {
    const open = this.#open;
    if (!open) return;
    this.#open = null;
    open.draft.form.set(`/${open.field}`, open.before);
    if (same(open.before, open.draft.row[open.field])) open.draft.changed.delete(open.field);
    this.#paintCell(open.td, open.draft);
    this.#count();
    open.td.focus();
  }

  /** Row mode: focus left a row with changes, so it is saved. */
  readonly #leaveRow = (e: FocusEvent): void => {
    const tr = e.currentTarget as HTMLElement;
    setTimeout(() => {
      if (this.#mode !== "row" || tr.contains(document.activeElement) || this.#open?.td.closest("tr") === tr) return;
      void this.save(tr.dataset["key"] ?? "");
    });
  };

  /** Draws cell `td` from the draft: the value, marked when changed or refused by the server. */
  #paintCell(td: HTMLElement, d: Draft): void {
    const field = td.dataset["field"] ?? "";
    const column = this.#h.columns().find((c) => c.field === field);
    if (!column) return;
    const locale = this.#locale;
    const spec = tableSpec(this.#h.schema.peek() ?? {});
    const row = { ...d.row, ...(d.form.get("") as UiRecord) };
    const first = td.parentElement?.querySelector("td[data-field]") === td;
    delete td.dataset["uiEditing"];
    td.replaceChildren();
    fillCell(td, cellText(row[field], column, locale, [t(locale, "ui.value.yes"), t(locale, "ui.value.no")], numberLocaleOf(td)), column, row, first && spec.rowClick === "open" && spec.detailRoute ? routeFor(spec.detailRoute, row) : null, locale);
    td.toggleAttribute("data-ui-changed", d.changed.has(field));
    const error = d.form.field(`/${field}`).error.peek();
    if (error) {
      td.setAttribute("aria-invalid", "true");
      td.title = errorText(locale, error);
    } else {
      td.removeAttribute("aria-invalid");
      td.removeAttribute("title");
    }
  }

  /** After a redraw: rows with drafts show them; an editor whose cell was redrawn opens again there. */
  #repaint(): void {
    const lost = this.#open && !this.#open.td.isConnected ? this.#open : null;
    if (lost) this.#open = null;
    for (const tr of this.#h.grid.querySelectorAll<HTMLElement>("tbody tr[data-key]")) {
      const d = this.#drafts.get(tr.dataset["key"] ?? "");
      if (!d?.changed.size) continue;
      for (const td of tr.querySelectorAll<HTMLElement>("td[data-field]")) if (!td.querySelector(".ui-table__editor")) this.#paintCell(td, d);
    }
    const again = lost && this.#cell(lost.key, lost.field);
    if (lost && again) this.edit(again, { value: lost.before });
  }

  #cell(key: string, field: string): HTMLElement | null {
    return this.#h.grid.querySelector<HTMLElement>(`tbody tr[data-key="${CSS.escape(key)}"] td[data-field="${CSS.escape(field)}"]`);
  }

  /** The batch bar's count. */
  #count(): void {
    const n = this.pending;
    this.#bar.hidden = this.#mode !== "batch" || n === 0;
    this.#bar.querySelector(".ui-table__edits-count")!.textContent = t(this.#locale, "ui.edit.count", { count: n });
  }

  /** Saves row `key`'s changes; true when saved (or nothing to save). */
  async save(key: string, quiet = false): Promise<boolean> {
    const d = this.#drafts.get(key);
    const client = this.#h.client.peek();
    const resource = this.#h.resource();
    if (!d || !client || !resource) return true;
    if (!d.changed.size) {
      this.#drafts.delete(key);
      return true;
    }
    const locale = this.#locale;
    const change: UiRecord = {};
    for (const f of d.changed) change[f] = d.form.get(`/${f}`);
    try {
      await client.patch(resource, d.row, change, { optimistic: true });
      this.#drafts.delete(key);
      if (!quiet) this.#h.note.textContent = t(locale, "ui.edit.saved");
      this.#count();
      return true;
    } catch (err) {
      const errors = err instanceof UiProblem ? err.errors : [];
      d.form.setServerErrors(errors);
      const first = errors[0];
      if (!quiet) this.#h.note.textContent = t(locale, "ui.edit.failed", { error: first ? errorText(locale, first) : err instanceof Error ? err.message : String(err) });
      this.#repaint();
      // The cell of the first refused field opens, with the server's message.
      const field = first?.path.slice(1).split("/")[0] ?? "";
      const td = first && this.#cell(key, field);
      // Escape there goes back to the saved value.
      if (td && !quiet) this.edit(td, { value: d.row[field] });
      return false;
    }
  }

  /** Batch: saves every changed row (the open editor's value first). */
  async saveAll(): Promise<void> {
    if (!this.#keep()) return;
    const keys = [...this.#drafts.keys()].filter((k) => this.#drafts.get(k)!.changed.size);
    this.#saving = true;
    let failed = 0;
    try {
      for (const k of keys) if (!(await this.save(k, true))) failed++;
    } finally {
      this.#saving = false;
    }
    const locale = this.#locale;
    this.#h.note.textContent = failed ? t(locale, "ui.edit.someFailed", { failed, count: keys.length }) : t(locale, "ui.edit.savedMany", { count: keys.length });
    this.#repaint();
    this.#count();
  }

  /** Batch: drops every draft; the rows show their saved values. */
  discard(): void {
    if (this.#open) this.cancel();
    const drafts = [...this.#drafts];
    this.#drafts.clear();
    for (const [key, d] of drafts) {
      d.form.reset();
      d.changed.clear();
      d.form.setServerErrors([]);
      const tr = this.#h.grid.querySelector<HTMLElement>(`tbody tr[data-key="${CSS.escape(key)}"]`);
      for (const td of tr?.querySelectorAll<HTMLElement>("td[data-field]") ?? []) this.#paintCell(td, d);
    }
    this.#count();
    this.#h.note.textContent = t(this.#locale, "ui.edit.discarded");
  }
}
