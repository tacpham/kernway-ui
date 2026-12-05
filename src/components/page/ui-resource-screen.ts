/**
 * <ui-resource-screen>: a resource's screens by address (components.md 3.5), so an app needs no
 * router of its own for them:
 *
 *   screen.data = client; screen.schema = staff;   // x-ui-page.routes, or x-ui-table.detailRoute
 *
 * The list address shows a `ui-page` (template "list": a row opens the record's address, New the new
 * one); a record's or the new address shows a `ui-record`. The list is kept while a record is shown,
 * so coming back finds its page, sort, search and scroll as they were, and the record just edited
 * marked and focused. Leaving a record with unsaved changes by an address change (a link, Back) is
 * asked first; "Stay" puts the record's address back.
 * Hash routes follow `hashchange`; path routes follow `popstate` (and `uiNavigate`).
 */
import { consume } from "../../dom/context.ts";
import type { UiDataClient } from "../../data/client.ts";
import type { UiId } from "../../data/types.ts";
import type { UiSchema } from "../../schema/types.ts";
import { UiPage } from "./ui-page.ts";
import { UiRecordElement } from "./ui-record.ts";
import { uiNavigate } from "../../dom/navigate.ts";
import { matchRoute, pageRoutes, type UiRouteMatch } from "./routes.ts";

export class UiResourceScreen extends HTMLElement {
  #schema: UiSchema | null = null;
  #data: UiDataClient | null = null;
  #stopData: () => void = () => {};
  #page: UiPage | null = null;
  #record: UiRecordElement | null = null;
  /** The address shown, put back when leaving is refused. */
  #shown = "";
  #busy = false;
  #follow = (): void => void this.#route();
  /** A link to one of the resource's addresses moves here, without loading the page again. */
  #link = (e: MouseEvent): void => {
    const a = (e.target as Element).closest?.("a[href]") as HTMLAnchorElement | null;
    if (!a || !this.#schema || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || a.target || a.origin !== location.origin) return;
    if (!matchRoute(this.#schema, a.href)) return;
    e.preventDefault();
    const href = a.getAttribute("href")!;
    uiNavigate(a, href.startsWith("#") ? href : a.pathname + a.search + a.hash);
  };

  get schema(): UiSchema | null {
    return this.#schema;
  }
  set schema(s: UiSchema | null) {
    this.#schema = s;
    if (this.#page) this.#page.schema = s ? listSchema(s) : null;
    if (this.#record) this.#record.schema = s;
    void this.#route(true);
  }

  get data(): UiDataClient | null {
    return this.#data;
  }
  set data(c: UiDataClient | null) {
    this.#data = c;
    if (this.#page) this.#page.data = c;
    if (this.#record) this.#record.data = c;
    void this.#route(true);
  }

  /** What the address shows now (null: none of the resource's addresses). */
  get route(): UiRouteMatch | null {
    return this.#schema ? matchRoute(this.#schema, location.href) : null;
  }

  connectedCallback(): void {
    // No client given: the nearest <ui-context>'s.
    if (!this.#data) this.#stopData = consume<UiDataClient | null>(this, "data", (d) => this.#data || !d.peek() || (this.data = d.peek()));
    this.classList.add("ui-resource-screen");
    this.addEventListener("click", this.#link);
    addEventListener("hashchange", this.#follow);
    addEventListener("popstate", this.#follow);
    void this.#route(true);
  }

  disconnectedCallback(): void {
    this.#stopData();
    removeEventListener("hashchange", this.#follow);
    removeEventListener("popstate", this.#follow);
  }

  async #route(force = false): Promise<void> {
    if (!this.isConnected || !this.#schema || !this.#data || this.#busy) return;
    const href = location.href;
    if (!force && href === this.#shown) return;
    // A record with unsaved changes is left only when the person says so.
    if (this.#record && !this.#record.hidden && this.#shown && href !== this.#shown) {
      this.#busy = true;
      const ok = await this.#record.leave();
      this.#busy = false;
      if (!ok) {
        history.pushState(null, "", this.#shown);
        return;
      }
    }
    this.#shown = href;
    const m = matchRoute(this.#schema, href);
    if (!m) return;
    if (m.view === "list") return this.#showList();
    const record = (this.#record ??= this.#makeRecord());
    record.schema = this.#schema;
    record.data = this.#data;
    record.recordId = m.view === "detail" ? m.id : null;
    record.copy = m.view === "new" ? m.copy : undefined;
    record.preset = m.view === "new" ? m.preset : undefined;
    if (this.#page) this.#page.hidden = true;
    record.hidden = false;
  }

  #showList(): void {
    const page = (this.#page ??= this.#makePage());
    const last = this.#record && !this.#record.hidden ? this.#record.recordId : null;
    if (this.#record) {
      this.#record.hidden = true;
      // Left: its changes are dropped (asked before), so nothing holds the tab.
      this.#record.discard();
    }
    page.hidden = false;
    if (last !== null) this.#mark(page, last);
  }

  #makePage(): UiPage {
    const page = new UiPage();
    page.template = "list";
    page.schema = listSchema(this.#schema!);
    page.data = this.#data;
    this.append(page);
    return page;
  }

  #makeRecord(): UiRecordElement {
    const record = new UiRecordElement();
    this.append(record);
    return record;
  }

  /** The record just shown: marked in the list and focused there when its row is on the page. */
  #mark(page: UiPage, id: UiId): void {
    page.table.current = id;
    requestAnimationFrame(() => {
      const row = page.table.querySelector<HTMLElement>("tbody tr[aria-current='true']");
      row?.scrollIntoView({ block: "nearest" });
      row?.querySelector<HTMLElement>("a, [tabindex]")?.focus();
    });
  }
}

/** The schema for the list: rows open the record's own address. */
function listSchema(schema: UiSchema): UiSchema {
  const page = (schema["x-ui-page"] ?? {}) as Record<string, unknown>;
  const table = (schema["x-ui-table"] ?? {}) as Record<string, unknown>;
  const detail = pageRoutes(schema)?.detail;
  return { ...schema, "x-ui-page": { ...page, template: "list" }, "x-ui-table": { ...table, ...(detail && !table["detailRoute"] ? { detailRoute: detail } : {}) } } as UiSchema;
}

if (!customElements.get("ui-resource-screen")) customElements.define("ui-resource-screen", UiResourceScreen);
