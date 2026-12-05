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
 * - "report": a period, key figures and charts above the table, on one shared query (`x-ui-report`,
 *   page-report.ts, loaded only for it); rows open as with "list".
 * `x-ui-page.toolbar: "inline"` puts New at the start of the table's toolbar (and the search at its
 * end) instead of a header of its own; `x-ui-page.title: false` keeps the title for screen readers
 * only (the app's header already shows it).
 * Someone else's change to the open record (real time, or a save refused with 409) is handled in
 * page-live.ts: an untouched form takes it, unsaved changes are kept and compared with it.
 * Events: `ui-page-open` { id } (null for a new record), `ui-page-close`, `ui-page-delete` { id }.
 */
import { consume } from "../../dom/context.ts";
import type { UiDataClient } from "../../data/client.ts";
import type { UiId, UiRecord, UiSelectionRequest } from "../../data/types.ts";
import type { UiSchema } from "../../schema/types.ts";
import { el, uid } from "../../dom/field-element.ts";
import { localeOf, localize, t, onLocaleChange } from "../../dom/i18n.ts";
import { uiNavigate } from "../../dom/navigate.ts";
import { UiTable } from "../table/ui-table.ts";
import { resourceOf, UiRecordView, type UiOpenOptions } from "./record-view.ts";
import { detailUrl, newUrl, pageRoutes } from "./routes.ts";

type Template = "list" | "list-detail" | "report";
type Report = import("./page-report.ts").UiReport;

export class UiPage extends HTMLElement {
  readonly #id = uid("ui-page");
  #schema: UiSchema | null = null;
  #data: UiDataClient | null = null;
  #stopData: () => void = () => {};
  #template: Template | null = null;
  #table = new UiTable();
  #title!: HTMLElement;
  #detail!: HTMLElement;
  #view!: UiRecordView;
  #stopLocale: () => void = () => {};

  disconnectedCallback(): void {
    this.#stopData();
    this.#stopLocale();
  }
  #message!: HTMLElement;
  #add!: HTMLButtonElement;
  #head!: HTMLElement;
  #open: { id: UiId | null } | null = null;
  #built = false;
  /** The New buttons of `x-ui-page.create` given as a list. */
  #creates: HTMLButtonElement[] = [];
  /** The "report" template's period, figures and charts, and the schema they were made for. */
  #report: { for: UiSchema; parts: Report | null } | null = null;

  get schema(): UiSchema | null {
    return this.#schema;
  }
  set schema(s: UiSchema | null) {
    this.#schema = s;
    this.#table.schema = s;
    this.#close(false);
    if (this.#built) {
      this.#heading();
      this.#reportParts();
    }
  }

  get data(): UiDataClient | null {
    return this.#data;
  }
  set data(c: UiDataClient | null) {
    this.#data = c;
    this.#table.data = c;
    this.#report?.parts?.data(c);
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
    // No client given: the nearest <ui-context>'s.
    if (!this.#data) this.#stopData = consume<UiDataClient | null>(this, "data", (d) => this.#data || !d.peek() || (this.data = d.peek()));
    // Another language: the title, the New buttons and the open record's name and buttons again.
    this.#stopLocale = onLocaleChange(() => {
      if (!this.#built) return;
      this.#heading();
      this.#view.relabel();
    });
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
        if (this.#may("delete")) void this.#view.delete(row, false);
      } else if (name === "open" || name === "edit") {
        if (this.template === "list-detail") void this.open(id);
        else this.#go(id);
      } else if (name === "duplicate" && this.#may("create")) void this.open(null, { copy: id });
    });
    // A bulk action the app did not take (preventDefault) goes to the server: POST /{resource}/actions/{name}.
    this.#table.addEventListener("ui-bulk-action", (e) => {
      const { name, request } = (e as CustomEvent<{ name: string; request: UiSelectionRequest }>).detail;
      if (name !== "export" && (name !== "delete" || this.#may("delete"))) queueMicrotask(() => e.defaultPrevented || void this.#bulk(name, request));
    });
    const list = el("div", { class: "ui-page__list" }, this.#table);

    const back = localize(el("button", { type: "button", class: "ui-button ui-page__back", "data-ui-quiet": "" }), "ui.page.back", null, this);
    back.addEventListener("click", () => this.close());
    this.#view = new UiRecordView(
      {
        element: this,
        schema: () => this.#schema,
        data: () => this.#data,
        may: (what) => this.#may(what),
        back,
        say: (text, tone) => {
          this.#message.textContent = text;
          if (tone) this.#message.dataset["uiTone"] = tone;
          else delete this.#message.dataset["uiTone"];
        },
        saved: (record) => {
          if (this.#open) this.#open.id = record["id"] as UiId;
          this.#table.current = record["id"] as UiId;
        },
        deleted: (id) => {
          if (this.#open && this.#open.id !== null && String(this.#open.id) === String(id)) {
            this.#close(false);
            this.#table.querySelector<HTMLElement>("[tabindex='0']")?.focus();
          }
          this.dispatchEvent(new CustomEvent("ui-page-delete", { bubbles: true, detail: { id } }));
        },
      },
      "ui-page__detail",
    );
    this.#detail = this.#view.element;
    this.#detail.hidden = true;
    this.#detail.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !e.defaultPrevented) this.close();
    });
    this.setAttribute("aria-labelledby", this.#title.id);
    this.setAttribute("role", "region");
    this.append(head, this.#message, el("div", { class: "ui-page__body" }, list, this.#detail));
    this.#heading();
    this.#reportParts();
  }

  /** The "report" template: its parts above the table, the table on their shared query. */
  #reportParts(): void {
    const schema = this.#schema;
    if (this.#report?.for === schema) return;
    this.#report?.parts?.stop();
    this.#report?.parts?.element.remove();
    this.#report = null;
    if (!schema || this.template !== "report") {
      this.#table.removeAttribute("query");
      return;
    }
    const mine = (this.#report = { for: schema, parts: null as Report | null });
    void import("./page-report.ts").then(({ UiReport }) => {
      if (this.#report !== mine) return;
      const parts = (mine.parts = new UiReport({ element: this, schema, resource: resourceOf(schema) ?? "", data: () => this.#data }));
      this.#table.before(parts.element);
      this.#table.setAttribute("query", parts.query);
    });
  }

  /**
   * Opens record `id` (null: a new one) in the detail pane. Refused, with a message, while the record
   * already open has unsaved changes. Resolves to whether it opened. `copy`: a new record filled from
   * record `copy` (Duplicate).
   */
  async open(id: UiId | null, options: UiOpenOptions = {}): Promise<boolean> {
    if (this.template !== "list-detail") {
      if (id !== null) {
        this.#go(id);
        return false;
      }
      const detail = { ...(options.copy !== undefined ? { copy: options.copy } : {}), ...(options.preset ? { preset: options.preset } : {}) };
      const asked = new CustomEvent("ui-page-new", { bubbles: true, cancelable: true, ...(Object.keys(detail).length ? { detail } : {}) });
      // Not answered by the app: the new record's own address, when the schema has routes.
      const routes = this.#schema ? pageRoutes(this.#schema) : null;
      if (this.dispatchEvent(asked) && routes) uiNavigate(this, newUrl(routes, options));
      return false;
    }
    if (this.#open && this.#view.dirty && !(this.#open.id !== null && id !== null && String(this.#open.id) === String(id))) {
      const notice = this.#view.notice;
      notice.textContent = t(localeOf(this), "ui.page.unsaved");
      delete notice.dataset["uiLive"];
      notice.hidden = false;
      this.#view.form?.querySelector<HTMLElement>("[data-ui-primary]")?.focus();
      return false;
    }
    if (!this.#schema || !this.#data) return false;
    this.#open = { id };
    this.#table.current = id;
    this.#detail.hidden = false;
    this.#message.textContent = "";
    this.toggleAttribute("data-ui-open", true);
    const shown = this.#view.open(id, options);
    this.dispatchEvent(new CustomEvent("ui-page-open", { bubbles: true, detail: { id } }));
    return shown;
  }

  /** To record `id`'s own address (template "list" with routes). */
  #go(id: UiId): void {
    const routes = this.#schema ? pageRoutes(this.#schema) : null;
    if (routes) uiNavigate(this, detailUrl(routes, id));
  }

  /** Closes the detail pane (no unsaved-changes check: call `open` for that). */
  close(): void {
    this.#close(true);
  }

  #close(announce: boolean): void {
    if (!this.#built || !this.#open) return;
    const id = this.#open.id;
    this.#open = null;
    this.#view.clear();
    this.#detail.hidden = true;
    this.toggleAttribute("data-ui-open", false);
    this.#table.current = null;
    if (announce) {
      this.dispatchEvent(new CustomEvent("ui-page-close", { bubbles: true, detail: { id } }));
      // Back where the person was: the row they opened, else the table.
      const row = [...this.#table.querySelectorAll<HTMLElement>("tbody tr")].find((r) => r.querySelector("a")?.getAttribute("href")?.endsWith(`/${String(id)}`));
      (row?.querySelector<HTMLElement>("a, input") ?? this.#table.querySelector<HTMLElement>("[tabindex='0']"))?.focus();
    }
  }

  #heading(): void {
    const page = (this.#schema?.["x-ui-page"] ?? {}) as { toolbar?: string; title?: boolean };
    this.#title.textContent = t(localeOf(this), this.#schema?.title ?? "");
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
    return (create as { label?: string; icon?: string; preset?: UiRecord; variant?: "primary" | "secondary" }[]).map((c, i) => {
      const b = el("button", { type: "button", class: "ui-button ui-form__button ui-page__create" });
      if (c.label) localize(b, c.label, null, this);
      if (c.icon) b.dataset["uiIcon"] = c.icon;
      // The first is the primary one, unless a variant says which.
      if (c.variant === "primary" || (i === 0 && c.variant === undefined)) b.dataset["uiPrimary"] = "";
      b.addEventListener("click", () => void this.open(null, c.preset ? { preset: c.preset } : {}));
      return b;
    });
  }

  /** Whether the schema allows adding (`create`) or removing (`delete`) records: yes unless `false`. */
  async #bulk(name: string, selection: UiSelectionRequest): Promise<void> {
    const resource = resourceOf(this.#schema);
    if (!resource || !this.#data) return;
    const locale = localeOf(this);
    const say = (text: string, tone?: string): void => {
      this.#message.textContent = text;
      if (tone) this.#message.dataset["uiTone"] = tone;
      else delete this.#message.dataset["uiTone"];
    };
    try {
      const r = await this.#data.action(resource, name, selection);
      if (!r) return;
      this.#table.clearSelection();
      const failed = r.failed?.length ?? 0;
      say(r.jobId ? t(locale, "ui.page.bulkStarted") : t(locale, failed ? "ui.page.bulkPartly" : "ui.page.bulkDone", { done: r.done, failed }), failed ? "danger" : undefined);
    } catch (e) {
      say(t(locale, "ui.page.bulkFailed", { reason: e instanceof Error ? e.message : String(e) }), "danger");
    }
  }

  #may(what: "create" | "delete"): boolean {
    return (this.#schema?.["x-ui-page"] as { create?: unknown; delete?: unknown } | undefined)?.[what] !== false;
  }
}

if (!customElements.get("ui-page")) customElements.define("ui-page", UiPage);
