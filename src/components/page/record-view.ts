/**
 * One record in a form (components.md 3.5), shared by ui-page's detail pane and ui-record's screen:
 * a head (the way back, the record's name, Delete), a notice, and the form that saves through the
 * client. A new record starts from the schema's defaults (with a preset over them, or a copy of
 * another record: not its key, version or read-only fields). Someone else's change to the record is
 * handled by page-live.ts; a refused save shows on its fields (the form does that).
 * `x-ui-page.recordActions` (like row actions: name, label, icon, confirm, danger) are buttons in the
 * head of a saved record; one pressed (and confirmed, with `confirm`) sends `ui-record-action`
 * { name, id, record } for the app to do it (and show a result once with `uiReveal`).
 */
import type { UiDataClient } from "../../data/client.ts";
import type { UiId, UiRecord } from "../../data/types.ts";
import { UiProblem } from "../../core/problem.ts";
import type { UiSchema } from "../../schema/types.ts";
import { el, uid } from "../../dom/field-element.ts";
import { localeOf, localize, numberLocaleOf, t } from "../../dom/i18n.ts";
import { uiConfirm } from "../confirm/ui-confirm.ts";
import { UiFormElement } from "../form/ui-form.ts";
import { cellText, columnsFrom, tableSpec, titleColumn, type UiRowAction } from "../table/table-model.ts";
import { defaultsOf } from "../form/defaults.ts";
import { followRecord, newer, type UiLiveRecord } from "./page-live.ts";

export interface UiRecordViewHost {
  element: HTMLElement;
  schema(): UiSchema | null;
  data(): UiDataClient | null;
  /** Whether the schema allows adding (`create`) or removing (`delete`). */
  may(what: "create" | "delete"): boolean;
  /** The way back (a button or a link), first in the head. */
  back: HTMLElement;
  /** A short outcome read out (a delete that failed); `tone` "danger" for a failure. */
  say(text: string, tone?: "danger"): void;
  /** After a save (`created`: it was a new record). */
  saved?(record: UiRecord, created: boolean): void;
  /** After the record was deleted. */
  deleted?(id: UiId, name: string): void;
}

export interface UiOpenOptions {
  /** A new record filled from record `copy` (Duplicate). */
  copy?: UiId;
  /** Values over the schema's defaults for a new record. */
  preset?: UiRecord;
}

/** The schema's `resource`. */
export const resourceOf = (schema: UiSchema | null): string | undefined => (schema as Record<string, unknown> | null)?.["resource"] as string | undefined;

export class UiRecordView {
  /** The whole view: head, notice, body. */
  readonly element: HTMLElement;
  readonly title: HTMLElement;
  readonly notice: HTMLElement;
  readonly body: HTMLElement;
  readonly remove: HTMLButtonElement;
  /** The record's own action buttons (`x-ui-page.recordActions`). */
  readonly actions: HTMLElement;
  readonly #h: UiRecordViewHost;
  #form: UiFormElement | null = null;
  #record: UiRecord | null = null;
  #request = 0;
  #stopLive: () => void = () => {};

  constructor(host: UiRecordViewHost, className: string) {
    this.#h = host;
    const id = uid("ui-record");
    this.title = el("h3", { class: `${className}-title`, id: `${id}-title` });
    this.notice = el("div", { class: "ui-page__notice", hidden: true });
    this.notice.setAttribute("role", "alert");
    this.body = el("div", { class: `${className}-body` });
    this.remove = localize(el("button", { type: "button", class: "ui-page__delete", hidden: true }), "ui.action.delete", null, host.element);
    this.remove.addEventListener("click", () => {
      if (this.#record) void this.delete(this.#record, true);
    });
    this.actions = el("span", { class: "ui-page__record-actions", hidden: true });
    this.element = el("section", { class: `ui-surface ${className}` }, el("div", { class: `${className}-head` }, host.back, this.title, this.actions, this.remove), this.notice, this.body);
    this.element.setAttribute("aria-labelledby", this.title.id);
  }

  /** The form shown (null while loading or empty). */
  get form(): UiFormElement | null {
    return this.#form;
  }

  /** The record as last loaded or saved (null for a new one). */
  get record(): UiRecord | null {
    return this.#record;
  }

  /** Whether the form has unsaved changes. */
  get dirty(): boolean {
    return !!this.#form?.form.dirty.peek();
  }

  /**
   * Shows record `id` (null: a new one), reading it through the client. Resolves to whether it is
   * shown (false when the schema or client is missing, the read failed, or another open came after).
   */
  async open(id: UiId | null, options: UiOpenOptions = {}): Promise<boolean> {
    const schema = this.#h.schema();
    const data = this.#h.data();
    const resource = resourceOf(schema);
    if (!schema || !data || !resource) return false;
    const locale = localeOf(this.#h.element);
    const request = ++this.#request;
    this.#stopLive();
    this.#form = null;
    this.#record = null;
    this.notice.hidden = true;
    this.remove.hidden = true;
    this.title.textContent = id === null ? t(locale, "ui.page.newRecord") : t(locale, "ui.page.loading");
    this.body.replaceChildren(el("p", { class: "ui-page__loading" }, t(locale, "ui.page.loading")));
    let record = { ...((defaultsOf(schema) ?? {}) as UiRecord), ...(id === null ? options.preset : undefined) };
    const read = id ?? options.copy ?? null;
    if (read !== null) {
      try {
        record = await data.get(resource, read);
        if (id === null) record = copyOf(schema, record);
      } catch {
        if (request !== this.#request) return false;
        const retry = el("button", { type: "button", class: "ui-button ui-form__button" }, t(locale, "ui.table.retry"));
        retry.addEventListener("click", () => void this.open(id, options));
        this.title.textContent = t(locale, "ui.page.failed");
        this.body.replaceChildren(retry);
        return false;
      }
    }
    if (request !== this.#request) return false;
    this.#show(schema, data, resource, record);
    return true;
  }

  /** Empties the view (a later open's read is dropped). */
  clear(): void {
    this.#request++;
    this.#stopLive();
    this.#form = null;
    this.#record = null;
    this.notice.hidden = true;
    this.body.replaceChildren();
  }

  #show(schema: UiSchema, data: UiDataClient, resource: string, record: UiRecord): void {
    const host = this.#h;
    const form = new UiFormElement();
    form.data = data;
    form.schema = schema;
    form.value = record;
    let current = record;
    const live: UiLiveRecord = {
      client: data,
      resource,
      schema,
      locale: () => localeOf(host.element),
      current: () => current,
      draft: () => form.form.value.peek() as UiRecord,
      dirty: () => form.form.dirty.peek(),
      take: (r) => {
        current = this.#record = r;
        form.value = r;
        this.title.textContent = this.label(r);
      },
      keep: (version) => (current = { ...current, version }),
      notice: this.notice,
      say: (text) => host.say(text),
    };
    this.#stopLive = followRecord(live);
    form.save = async (draft) => {
      try {
        return await data.save(resource, { ...(draft as UiRecord), ...(current["id"] !== undefined ? { id: current["id"], version: current["version"] } : {}) });
      } catch (err) {
        if (err instanceof UiProblem && err.status === 409 && current["id"] !== undefined) void newer(live);
        throw err;
      }
    };
    form.addEventListener("ui-submit", (e) => {
      const saved = (e as CustomEvent<{ result: UiRecord }>).detail.result;
      if (!saved) return;
      const created = current["id"] === undefined;
      current = saved;
      this.#record = saved;
      this.remove.hidden = !host.may("delete");
      this.#drawActions();
      form.value = saved;
      this.title.textContent = this.label(saved);
      this.notice.hidden = true;
      host.saved?.(saved, created);
    });
    form.addEventListener("input", () => (this.notice.hidden ||= this.notice.dataset["uiLive"] === undefined));
    this.#form = form;
    this.#record = record["id"] === undefined ? null : record;
    this.remove.hidden = this.#record === null || !host.may("delete");
    this.#drawActions();
    this.title.textContent = record["id"] === undefined ? t(localeOf(host.element), "ui.page.newRecord") : this.label(record);
    this.body.replaceChildren(form);
    form.querySelector<HTMLElement>("input:not([readonly]), textarea, [role='combobox']")?.focus();
  }

  /** After a change of language: the record's name and its own buttons written again (the form draws its fields itself). */
  relabel(): void {
    if (!this.#form) return;
    this.title.textContent = this.#record ? this.label(this.#record) : t(localeOf(this.#h.element), "ui.page.newRecord");
    this.#drawActions();
  }

  /** The record's own buttons: shown for a saved record only. */
  #drawActions(): void {
    const host = this.#h;
    const list = (((host.schema()?.["x-ui-page"] ?? {}) as { recordActions?: UiRowAction[] }).recordActions ?? []).filter((a) => a.type !== "separator" && a.name);
    const locale = localeOf(host.element);
    this.actions.replaceChildren(
      ...list.map((a) => {
        const label = a.label ? t(locale, a.label) : a.name!;
        const b = el("button", { type: "button", class: "ui-button ui-form__button ui-page__record-action" }, label);
        if (a.icon) b.dataset["uiIcon"] = a.icon;
        if (a.danger) b.dataset["uiDanger"] = "";
        b.addEventListener("click", () => void this.#run(a, label));
        return b;
      }),
    );
    this.actions.hidden = this.#record === null || list.length === 0;
  }

  async #run(action: UiRowAction, label: string): Promise<void> {
    const record = this.#record;
    if (!record) return;
    const at = this.#h.element;
    const locale = localeOf(at);
    if (action.confirm && !(await uiConfirm(at, { title: t(locale, "ui.table.confirm", { action: label, row: this.label(record) }), ...(action.danger ? { danger: true } : {}), confirm: label }))) return;
    at.dispatchEvent(new CustomEvent("ui-record-action", { bubbles: true, detail: { name: action.name, id: record["id"], record } }));
  }

  /**
   * Deletes `record` (with its version, so a record someone else changed is not lost). `ask`: confirm
   * first. Resolves to whether it was deleted.
   */
  async delete(record: UiRecord, ask: boolean): Promise<boolean> {
    const host = this.#h;
    const data = host.data();
    const resource = resourceOf(host.schema());
    const id = record["id"] as UiId | undefined;
    if (!data || !resource || id === undefined) return false;
    const locale = localeOf(host.element);
    const name = this.label(record);
    const label = t(locale, "ui.action.delete");
    if (ask && !(await uiConfirm(host.element, { title: t(locale, "ui.table.confirm", { action: label, row: name }), message: t(locale, "ui.confirm.irreversible"), confirm: label, danger: true }))) return false;
    try {
      await data.remove(resource, id, record["version"] as number);
    } catch (err) {
      const reason = err instanceof UiProblem && err.status === 409 ? t(locale, "ui.page.conflict") : err instanceof Error ? err.message : String(err);
      host.say(t(locale, "ui.page.deleteFailed", { row: name, reason }), "danger");
      return false;
    }
    if (this.#record && String(this.#record["id"]) === String(id)) {
      // The deleted record's form has nothing left to save.
      this.clear();
    }
    host.say(t(locale, "ui.page.deleted", { row: name }));
    host.deleted?.(id, name);
    return true;
  }

  /** A record's name: its first filled column, as the table shows it (a new record may have no code yet). */
  label(record: UiRecord): string {
    const schema = this.#h.schema();
    const at = this.#h.element;
    // The record's key names it only when nothing else does.
    const key = schema ? (tableSpec(schema).rowKey ?? "id") : "id";
    const all = schema ? columnsFrom(schema).filter((c) => c.field !== key) : [];
    const title = schema ? titleColumn(all, tableSpec(schema)) : undefined;
    for (const c of [...(title ? [title] : []), ...all.slice(0, 3)]) {
      const text = cellText(record[c.field], c, localeOf(at), undefined, numberLocaleOf(at));
      if (text) return text;
    }
    return String(record["id"] ?? "");
  }
}

/** A new record from `record`: without its key, version and read-only fields (the server sets them). */
export function copyOf(schema: UiSchema, record: UiRecord): UiRecord {
  const rowKey = ((schema["x-ui-table"] ?? {}) as { rowKey?: string }).rowKey ?? "id";
  const props = (schema.properties ?? {}) as Record<string, { readOnly?: boolean }>;
  return Object.fromEntries(Object.entries(record).filter(([k]) => k !== rowKey && k !== "id" && k !== "version" && !props[k]?.readOnly));
}
