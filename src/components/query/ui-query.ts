/**
 * <ui-query id="orders" resource="orders" sort="-createdAt" size="50"></ui-query>: a named, shared
 * query for one screen (architecture.md 4.4). Components with `query="orders"` follow it: a change
 * one makes (a filter, the sort, the page) reaches the others, with no wiring code. It shows nothing.
 *
 * - `resource` names the records; `sort` ("-createdAt,name"), `size`, `q` set where it starts.
 * - It lives while it is in the page and goes away with the screen.
 * - From code: `el.store` (a UiQueryStore: `state`, `patch`, `selected`).
 * - Commands: `--clear` empties the search and filters.
 */
import { uiCommands } from "../../dom/command.ts";
import { parseSort, registerQuery, UiQueryStore } from "../../data/query-store.ts";

export class UiQuery extends HTMLElement {
  static readonly commands = ["clear"];
  #store: UiQueryStore | null = null;
  #drop: () => void = () => {};

  /** The store (made on first use, from the attributes then). */
  get store(): UiQueryStore {
    if (!this.#store) {
      const size = Number(this.getAttribute("size"));
      this.#store = new UiQueryStore(this.id, this.getAttribute("resource") ?? "", {
        sort: parseSort(this.getAttribute("sort")),
        q: this.getAttribute("q") ?? "",
        ...(size > 0 ? { size } : {}),
      });
    }
    return this.#store;
  }

  connectedCallback(): void {
    this.hidden = true;
    if (!this.id) throw new Error("UI1204: <ui-query> needs an id, the name components refer to");
    if (!this.#store) uiCommands(this, { clear: () => this.store.patch({ q: "", filters: {} }) });
    this.#drop = registerQuery(this.store);
  }

  disconnectedCallback(): void {
    this.#drop();
  }
}

if (!customElements.get("ui-query")) customElements.define("ui-query", UiQuery);
