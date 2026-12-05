/**
 * <ui-page>: a whole CRUD screen from one schema (architecture.md 6.1, level 2).
 *
 *   page.data = client;        // a UiDataClient
 *   page.schema = orders;      // `resource`, `title`, properties, `x-ui-table`, `x-ui-page`
 *
 * Templates (`x-ui-page.template`, or the `template` property):
 * - "list": title, New, the table. Opening a row follows the table's `detailRoute`; New sends
 *   `ui-page-new` (the app routes it).
 * - "list-detail" (default): the record opens in a pane beside the table; in a narrow container the
 *   pane takes the table's place, with a way back. The form saves through the client, so the table
 *   re-reads on its own.
 * Moving to another row while the open one has unsaved changes is refused, with a message.
 * Delete: the open record's Delete button, or a row action named "delete" (the table asks first when
 * the action has `confirm`); a row action "open" or "edit" opens the record.
 * A fixed list (records that may be edited but not added or removed): `x-ui-page.create: false`
 * leaves out New, `x-ui-page.delete: false` leaves out Delete (and ignores a "delete" row action).
 * Several New buttons, each starting from its own values: `x-ui-page.create: [{ "label": "app.newService",
 * "icon": "+", "preset": { "kind": "service" } }, …]` (the preset over the schema's defaults; with
 * "list", `ui-page-new` carries `{ preset }`).
 * A row action "duplicate" opens a new record filled from that row (not its key, version or
 * read-only fields); with "list", `ui-page-new` carries `{ copy: id }`.
 * `x-ui-page.toolbar: "inline"` puts New at the start of the table's toolbar (and the search at its
 * end) instead of a header of its own; `x-ui-page.title: false` keeps the title for screen readers
 * only (the app's header already shows it).
 * Someone else's change to the open record (real time, or a save refused with 409) is handled in
 * page-live.ts: an untouched form takes it, unsaved changes are kept and compared with it.
 * Events: `ui-page-open` { id } (null for a new record), `ui-page-close`, `ui-page-delete` { id }.
 */
import type { UiDataClient } from "../../data/client.ts";
import type { UiId, UiRecord } from "../../data/types.ts";
import { UiProblem } from "../../core/problem.ts";
import { uiConfirm } from "../confirm/ui-confirm.ts";
import type { UiSchema } from "../../schema/types.ts";
import { el, uid } from "../../dom/field-element.ts";
import { localeOf, numberLocaleOf, localize, t } from "../../dom/i18n.ts";
import { UiFormElement } from "../form/ui-form.ts";
import { UiTable } from "../table/ui-table.ts";
import { cellText, columnsFrom } from "../table/table-model.ts";
import { defaultsOf } from "../form/defaults.ts";
import { followRecord, newer, type UiLiveRecord } from "./page-live.ts";

type Template = "list" | "list-detail";

export class UiPage extends HTMLElement {
  readonly #id = uid("ui-page");
  #schema: UiSchema | null = null;
  #data: UiDataClient | null = null;
  #template: Template | null = null;
  #table = new UiTable();
  #title!: HTMLElement;
  #detail!: HTMLElement;
  #detailTitle!: HTMLElement;
  #detailBody!: HTMLElement;
  #notice!: HTMLElement;
  #message!: HTMLElement;
  #remove!: HTMLButtonElement;
  #add!: HTMLButtonElement;
  #head!: HTMLElement;
  #record: UiRecord | null = null;
  #form: UiFormElement | null = null;
  #open: { id: UiId | null } | null = null;
  #request = 0;
  #built = false;
  #stopLive: () => void = () => {};
  /** The New buttons of `x-ui-page.create` given as a list. */
  #creates: HTMLButtonElement[] = [];

  get schema(): UiSchema | null {
    return this.#schema;
  }
  set schema(s: UiSchema | null) {
    this.#schema = s;
    this.#table.schema = s;
    this.#close(false);
    if (this.#built) this.#heading();
  }

  get data(): UiDataClient | null {
    return this.#data;
  }
  set data(c: UiDataClient | null) {
    this.#data = c;
    this.#table.data = c;
  }

  get template(): Template {
    const fromSchema = (this.#schema?.["x-ui-page"] as { template?: Template } | undefined)?.template;
    return this.#template ?? fromSchema ?? "list-detail";
  }
  set template(v: Template) {
    this.#template = v;
    if (this.#built) this.dataset["uiTemplate"] = v;
  }

  /** The table inside (for its selection, `reload()`, events). */
  get table(): UiTable {
    return this.#table;
  }

  connectedCallback(): void {
    if (this.#built) return;
    this.#built = true;
    this.classList.add("ui-page");
    this.dataset["uiTemplate"] = this.template;
    const locale = localeOf(this);
    this.#title = el("h2", { class: "ui-page__title", id: `${this.#id}-title` });
    const add = (this.#add = localize(el("button", { type: "button", class: "ui-button ui-form__button" }), "ui.page.new", null, this));
    add.dataset["uiPrimary"] = "";
    add.addEventListener("click", () => this.open(null));
    const head = (this.#head = el("header", { class: "ui-page__head" }, this.#title, add));
    // Outcomes of actions on rows (a delete), read out without moving focus.
    this.#message = el("p", { class: "ui-page__message" });
    this.#message.setAttribute("role", "status");

    this.#table.addEventListener("ui-row-open", (e) => {
      if (this.template !== "list-detail") return;
      e.preventDefault();
      void this.open((e as CustomEvent<{ id: UiId }>).detail.id);
    });
    this.#table.addEventListener("ui-row-action", (e) => {
      const { name, id, row } = (e as CustomEvent<{ name?: string; id: UiId; row: UiRecord }>).detail;
      if (name === "delete") {
        if (this.#may("delete")) void this.#delete(row, false);
      }
      else if ((name === "open" || name === "edit") && this.template === "list-detail") void this.open(id);
      else if (name === "duplicate" && this.#may("create")) void this.open(null, { copy: id });
    });
    const list = el("div", { class: "ui-page__list" }, this.#table);

    this.#detailTitle = el("h3", { class: "ui-page__detail-title", id: `${this.#id}-detail` });
    const back = localize(el("button", { type: "button", class: "ui-button ui-page__back", "data-ui-quiet": "" }), "ui.page.back", null, this);
    back.addEventListener("click", () => this.close());
    this.#notice = el("div", { class: "ui-page__notice", hidden: true });
    this.#notice.setAttribute("role", "alert");
    this.#detailBody = el("div", { class: "ui-page__detail-body" });
    this.#remove = localize(el("button", { type: "button", class: "ui-page__delete", hidden: true }), "ui.action.delete", null, this);
    this.#remove.addEventListener("click", () => {
      if (this.#record) void this.#delete(this.#record, true);
    });
    this.#detail = el("section", { class: "ui-surface ui-page__detail", hidden: true }, el("div", { class: "ui-page__detail-head" }, back, this.#detailTitle, this.#remove), this.#notice, this.#detailBody);
    this.#detail.setAttribute("aria-labelledby", this.#detailTitle.id);
    this.#detail.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !e.defaultPrevented) this.close();
    });
    this.setAttribute("aria-labelledby", this.#title.id);
    this.setAttribute("role", "region");
    this.append(head, this.#message, el("div", { class: "ui-page__body" }, list, this.#detail));
    this.#heading();
  }

  /**
   * Opens record `id` (null: a new one) in the detail pane. Refused, with a message, while the record
   * already open has unsaved changes. Resolves to whether it opened. `copy`: a new record filled from
   * record `copy` (Duplicate).
   */
  async open(id: UiId | null, options: { copy?: UiId; preset?: UiRecord } = {}): Promise<boolean> {
    if (this.template !== "list-detail") {
      const detail = { ...(options.copy !== undefined ? { copy: options.copy } : {}), ...(options.preset ? { preset: options.preset } : {}) };
      if (id === null) this.dispatchEvent(new CustomEvent("ui-page-new", { bubbles: true, ...(Object.keys(detail).length ? { detail } : {}) }));
      return false;
    }
    const locale = localeOf(this);
    if (this.#open && this.#form?.form.dirty.peek() && !(this.#open.id !== null && id !== null && String(this.#open.id) === String(id))) {
      this.#notice.textContent = t(locale, "ui.page.unsaved");
      delete this.#notice.dataset["uiLive"];
      this.#notice.hidden = false;
      this.#form.querySelector<HTMLElement>("[data-ui-primary]")?.focus();
      return false;
    }
    const schema = this.#schema;
    const data = this.#data;
    const resource = (schema as Record<string, unknown> | null)?.["resource"] as string | undefined;
    if (!schema || !data || !resource) return false;
    const request = ++this.#request;
    this.#open = { id };
    this.#notice.hidden = true;
    this.#table.current = id;
    this.#detail.hidden = false;
    this.#record = null;
    this.#remove.hidden = true;
    this.#message.textContent = "";
    this.toggleAttribute("data-ui-open", true);
    this.#detailTitle.textContent = id === null ? t(locale, "ui.page.newRecord") : t(locale, "ui.page.loading");
    this.#detailBody.replaceChildren(el("p", { class: "ui-page__loading" }, t(locale, "ui.page.loading")));
    this.dispatchEvent(new CustomEvent("ui-page-open", { bubbles: true, detail: { id } }));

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
        this.#detailTitle.textContent = t(locale, "ui.page.failed");
        this.#detailBody.replaceChildren(retry);
        return false;
      }
    }
    if (request !== this.#request) return false;
    this.#show(record);
    return true;
  }

  /** Closes the detail pane (no unsaved-changes check: call `open` for that). */
  close(): void {
    this.#close(true);
  }

  #close(announce: boolean): void {
    if (!this.#built || !this.#open) return;
    const id = this.#open.id;
    this.#open = null;
    this.#request++;
    this.#stopLive();
    this.#form = null;
    this.#record = null;
    this.#detail.hidden = true;
    this.#detailBody.replaceChildren();
    this.toggleAttribute("data-ui-open", false);
    this.#table.current = null;
    if (announce) {
      this.dispatchEvent(new CustomEvent("ui-page-close", { bubbles: true, detail: { id } }));
      // Back where the person was: the row they opened, else the table.
      const row = [...this.#table.querySelectorAll<HTMLElement>("tbody tr")].find((r) => r.querySelector("a")?.getAttribute("href")?.endsWith(`/${String(id)}`));
      (row?.querySelector<HTMLElement>("a, input") ?? this.#table.querySelector<HTMLElement>("[tabindex='0']"))?.focus();
    }
  }

  #show(record: UiRecord): void {
    const schema = this.#schema as UiSchema;
    const data = this.#data as UiDataClient;
    const resource = (schema as Record<string, unknown>)["resource"] as string;
    const form = new UiFormElement();
    form.data = data;
    form.schema = schema;
    form.value = record;
    let current = record;
    const live: UiLiveRecord = {
      client: data,
      resource,
      schema,
      locale: () => localeOf(this),
      current: () => current,
      draft: () => form.form.value.peek() as UiRecord,
      dirty: () => form.form.dirty.peek(),
      take: (r) => {
        current = this.#record = r;
        form.value = r;
        this.#detailTitle.textContent = this.#label(r);
      },
      keep: (version) => (current = { ...current, version }),
      notice: this.#notice,
      say: (text) => (this.#message.textContent = text),
    };
    this.#stopLive();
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
      current = saved;
      this.#record = saved;
      this.#remove.hidden = !this.#may("delete");
      form.value = saved;
      if (this.#open) this.#open.id = saved["id"] as UiId;
      this.#table.current = saved["id"] as UiId;
      this.#detailTitle.textContent = this.#label(saved);
      this.#notice.hidden = true;
    });
    form.addEventListener("input", () => (this.#notice.hidden ||= this.#notice.dataset["uiLive"] === undefined));
    this.#form = form;
    this.#record = record["id"] === undefined ? null : record;
    this.#remove.hidden = this.#record === null || !this.#may("delete");
    this.#detailTitle.textContent = record["id"] === undefined ? t(localeOf(this), "ui.page.newRecord") : this.#label(record);
    this.#detailBody.replaceChildren(form);
    form.querySelector<HTMLElement>("input:not([readonly]), textarea, [role='combobox']")?.focus();
  }

  /**
   * Deletes `record` (with its version, so a record someone else changed is not lost). `ask`: confirm
   * here (the table already asked for a row action with `confirm`). The pane closes if it showed it;
   * the table re-reads through the client.
   */
  async #delete(record: UiRecord, ask: boolean): Promise<void> {
    const data = this.#data;
    const resource = (this.#schema as Record<string, unknown> | null)?.["resource"] as string | undefined;
    const id = record["id"] as UiId | undefined;
    if (!data || !resource || id === undefined) return;
    const locale = localeOf(this);
    const name = this.#label(record);
    const label = t(locale, "ui.action.delete");
    if (ask && !(await uiConfirm(this, { title: t(locale, "ui.table.confirm", { action: label, row: name }), message: t(locale, "ui.confirm.irreversible"), confirm: label, danger: true }))) return;
    try {
      await data.remove(resource, id, record["version"] as number);
    } catch (err) {
      const reason = err instanceof UiProblem && err.status === 409 ? t(locale, "ui.page.conflict") : err instanceof Error ? err.message : String(err);
      this.#message.textContent = t(locale, "ui.page.deleteFailed", { row: name, reason });
      this.#message.dataset["uiTone"] = "danger";
      return;
    }
    if (this.#open && this.#open.id !== null && String(this.#open.id) === String(id)) {
      // The deleted record's form has nothing left to save.
      this.#form = null;
      this.#close(false);
      this.#table.querySelector<HTMLElement>("[tabindex='0']")?.focus();
    }
    this.#message.textContent = t(locale, "ui.page.deleted", { row: name });
    delete this.#message.dataset["uiTone"];
    this.dispatchEvent(new CustomEvent("ui-page-delete", { bubbles: true, detail: { id } }));
  }

  /** A record's name: its first filled column, as the table shows it (a new record may have no code yet). */
  #label(record: UiRecord): string {
    for (const c of columnsFrom(this.#schema as UiSchema).slice(0, 3)) {
      const text = cellText(record[c.field], c, localeOf(this), undefined, numberLocaleOf(this));
      if (text) return text;
    }
    return String(record["id"] ?? "");
  }

  #heading(): void {
    const page = (this.#schema?.["x-ui-page"] ?? {}) as { toolbar?: string; title?: boolean };
    this.#title.textContent = this.#schema?.title ?? "";
    this.#title.classList.toggle("ui-visually-hidden", page.title === false);
    const creates = this.#createButtons();
    this.#add.hidden = !this.#may("create") || creates.length > 0;
    // Inline: New starts the table's toolbar, the search ends it; the header keeps only the title.
    const inline = page.toolbar === "inline";
    for (const b of this.#creates.splice(0)) b.remove();
    this.#creates = creates;
    if (inline) this.#table.lead.append(this.#add, ...creates);
    else this.#head.append(this.#add, ...creates);
    if (inline) this.#table.dataset["uiSearch"] = "end";
    else delete this.#table.dataset["uiSearch"];
    this.#head.classList.toggle("ui-visually-hidden", page.title === false && (inline || this.#add.hidden));
  }

  /** `x-ui-page.create` as a list: a New button per entry, each with its preset values. */
  #createButtons(): HTMLButtonElement[] {
    const create = (this.#schema?.["x-ui-page"] as { create?: unknown } | undefined)?.create;
    if (!Array.isArray(create)) return [];
    return (create as { label?: string; icon?: string; preset?: UiRecord }[]).map((c, i) => {
      const b = el("button", { type: "button", class: "ui-button ui-form__button ui-page__create" });
      if (c.label) localize(b, c.label, null, this);
      if (c.icon) b.dataset["uiIcon"] = c.icon;
      if (i === 0) b.dataset["uiPrimary"] = "";
      b.addEventListener("click", () => void this.open(null, c.preset ? { preset: c.preset } : {}));
      return b;
    });
  }

  /** Whether the schema allows adding (`create`) or removing (`delete`) records: yes unless `false`. */
  #may(what: "create" | "delete"): boolean {
    return (this.#schema?.["x-ui-page"] as { create?: unknown; delete?: unknown } | undefined)?.[what] !== false;
  }
}

if (!customElements.get("ui-page")) customElements.define("ui-page", UiPage);

/** A new record from `record`: without its key, version and read-only fields (the server sets them). */
function copyOf(schema: UiSchema, record: UiRecord): UiRecord {
  const rowKey = ((schema["x-ui-table"] ?? {}) as { rowKey?: string }).rowKey ?? "id";
  const props = (schema.properties ?? {}) as Record<string, { readOnly?: boolean }>;
  return Object.fromEntries(Object.entries(record).filter(([k]) => k !== rowKey && k !== "id" && k !== "version" && !props[k]?.readOnly));
}
