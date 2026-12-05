/**
 * <ui-record>: one record on a screen of its own, with its own address (components.md 3.5), the
 * other half of `ui-page` with template "list":
 *
 *   record.data = client; record.schema = staff;
 *   record.recordId = "42";      // or null for a new record
 *   record.copy = "7";           // a new record filled from record 7 (Duplicate)
 *   record.preset = { role: "manager" };   // a new record's values over the defaults
 *
 * The head has the way back to the list (a link to `routes.list`), the record's name ("New record"
 * for a new one) and Delete (asked first; left out with `x-ui-page.delete: false`); the form under it
 * spans the screen (its columns from `x-ui-layout`) and saves through the client, a refused save
 * showing on its fields. A new record, once saved, takes its own address in place of the "new" one
 * (`x-ui-page.afterSave: "list"` goes back to the list instead); a deleted one goes back to the list.
 * Leaving with unsaved changes (the way back, the browser's Back, another address, closing the tab)
 * is asked first (`leave()`).
 * Events: `ui-record-open` { id }, `ui-record-save` { record, created }, `ui-record-delete` { id }.
 */
import { consume } from "../../dom/context.ts";
import type { UiDataClient } from "../../data/client.ts";
import type { UiId, UiRecord } from "../../data/types.ts";
import type { UiSchema } from "../../schema/types.ts";
import { el } from "../../dom/field-element.ts";
import { localeOf, localize, t, onLocaleChange } from "../../dom/i18n.ts";
import { uiNavigate } from "../../dom/navigate.ts";
import { uiConfirm } from "../confirm/ui-confirm.ts";
import { UiRecordView } from "./record-view.ts";
import { detailUrl, pageRoutes } from "./routes.ts";

export class UiRecordElement extends HTMLElement {
  #schema: UiSchema | null = null;
  #data: UiDataClient | null = null;
  #stopData: () => void = () => {};
  #id: UiId | null = null;
  #copy: UiId | undefined;
  #preset: UiRecord | undefined;
  #view!: UiRecordView;
  #stopLocale: () => void = () => {};
  #back!: HTMLAnchorElement;
  #message!: HTMLElement;
  #built = false;
  #queued = false;
  #unload = (e: BeforeUnloadEvent): void => {
    // Only the record on screen holds the tab (a hidden one was left, its changes dropped).
    if (this.isConnected && !this.hidden && this.#view?.dirty) e.preventDefault();
  };

  get schema(): UiSchema | null {
    return this.#schema;
  }
  set schema(s: UiSchema | null) {
    this.#schema = s;
    this.#later();
  }

  get data(): UiDataClient | null {
    return this.#data;
  }
  set data(c: UiDataClient | null) {
    this.#data = c;
    this.#later();
  }

  /** The record shown; null: a new one (`id` stays the element's own). */
  get recordId(): UiId | null {
    return this.#id;
  }
  set recordId(v: UiId | null) {
    this.#id = v === "" ? null : v;
    this.#later();
  }

  /** A new record filled from this record (not its key, version or read-only fields). */
  get copy(): UiId | undefined {
    return this.#copy;
  }
  set copy(v: UiId | undefined) {
    this.#copy = v;
    this.#later();
  }

  /** A new record's values over the schema's defaults. */
  get preset(): UiRecord | undefined {
    return this.#preset;
  }
  set preset(v: UiRecord | undefined) {
    this.#preset = v;
    this.#later();
  }

  /** The form shown (null while loading). */
  get form(): HTMLElement | null {
    return this.#view?.form ?? null;
  }

  /** Whether the form has unsaved changes. */
  get dirty(): boolean {
    return !!this.#view?.dirty;
  }

  connectedCallback(): void {
    // No client given: the nearest <ui-context>'s.
    if (!this.#data) this.#stopData = consume<UiDataClient | null>(this, "data", (d) => this.#data || !d.peek() || (this.data = d.peek()));
    addEventListener("beforeunload", this.#unload);
    this.#stopLocale = onLocaleChange(() => this.#view?.relabel());
    if (this.#built) return;
    this.#built = true;
    this.classList.add("ui-record");
    this.#back = localize(el("a", { class: "ui-button ui-page__back ui-record__back", "data-ui-quiet": "" }), "ui.record.back", null, this);
    this.#back.addEventListener("click", (e) => {
      e.preventDefault();
      void this.#toList();
    });
    this.#message = el("p", { class: "ui-page__message" });
    this.#message.setAttribute("role", "status");
    this.#view = new UiRecordView(
      {
        element: this,
        schema: () => this.#schema,
        data: () => this.#data,
        may: (what) => ((this.#schema?.["x-ui-page"] ?? {}) as Record<string, unknown>)[what] !== false,
        back: this.#back,
        say: (text, tone) => {
          this.#message.textContent = text;
          if (tone) this.#message.dataset["uiTone"] = tone;
          else delete this.#message.dataset["uiTone"];
        },
        saved: (record, created) => {
          this.#id = record["id"] as UiId;
          this.dispatchEvent(new CustomEvent("ui-record-save", { bubbles: true, detail: { record, created } }));
          const routes = this.#routes();
          if (!routes) return;
          if (((this.#schema?.["x-ui-page"] ?? {}) as { afterSave?: string }).afterSave === "list") void this.#toList(true);
          else if (created) uiNavigate(this, detailUrl(routes, record["id"] as UiId), { replace: true, quiet: true });
        },
        deleted: (id) => {
          this.dispatchEvent(new CustomEvent("ui-record-delete", { bubbles: true, detail: { id } }));
          void this.#toList(true);
        },
      },
      "ui-record__view",
    );
    this.append(this.#message, this.#view.element);
    this.#later();
  }

  disconnectedCallback(): void {
    this.#stopData();
    removeEventListener("beforeunload", this.#unload);
    this.#stopLocale();
  }

  /**
   * Whether the screen may be left: yes when nothing is unsaved, else asked (ui-confirm). For a router
   * before it shows another screen; ui-resource-screen asks it.
   */
  async leave(): Promise<boolean> {
    if (!this.dirty) return true;
    const locale = localeOf(this);
    const ok = await uiConfirm(this, { title: t(locale, "ui.record.leaveTitle"), message: t(locale, "ui.record.leave"), confirm: t(locale, "ui.record.discard"), danger: true });
    // Leaving drops the changes: nothing holds the tab or asks again.
    if (ok) this.discard();
    return ok;
  }

  /** Drops the form and its unsaved changes (the record is shown again by setting `recordId`). */
  discard(): void {
    this.#view?.clear();
  }

  #routes(): ReturnType<typeof pageRoutes> {
    return this.#schema ? pageRoutes(this.#schema) : null;
  }

  async #toList(done = false): Promise<void> {
    const routes = this.#routes();
    if (!routes) return;
    if (!done && !(await this.leave())) return;
    // Nothing to keep now: the screen's own leave check passes.
    this.#view.clear();
    uiNavigate(this, routes.list);
  }

  /** Several properties set together open once. */
  #later(): void {
    if (!this.#built || this.#queued) return;
    this.#queued = true;
    queueMicrotask(() => {
      this.#queued = false;
      void this.#open();
    });
  }

  async #open(): Promise<void> {
    const routes = this.#routes();
    if (routes) this.#back.href = routes.list;
    this.#back.hidden = !routes;
    this.#message.textContent = "";
    if (!this.#schema || !this.#data) return;
    const id = this.#id;
    this.dispatchEvent(new CustomEvent("ui-record-open", { bubbles: true, detail: { id } }));
    await this.#view.open(id, { ...(this.#copy !== undefined ? { copy: this.#copy } : {}), ...(this.#preset ? { preset: this.#preset } : {}) });
  }
}

if (!customElements.get("ui-record")) customElements.define("ui-record", UiRecordElement);
