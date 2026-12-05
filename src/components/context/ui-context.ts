/**
 * <ui-context>: what an app gives every screen below it once (architecture.md 4.3), instead of
 * setting it on each element. It shows its children as they are.
 *
 *   const ctx = document.querySelector("ui-context");
 *   ctx.data = new UiDataClient(new UiRestAdapter({ baseUrl: "/api" }));
 *   ctx.registry = { computes: { lineTotal: (qty, price) => qty * price } };
 *   ctx.roles = ["manager"];
 *
 * - `data`: the data client of the tables, pages, records and fields inside that were given none.
 * - `registry`: the named functions schemas call (`x-ui-compute`, `x-ui-validate`, `{ "fn": … }`),
 *   for every `ui-form` inside that was given none (the forms of `ui-page` and `ui-record` too).
 * - `roles`: the person's roles, for `x-ui-roles`; changing them hides and locks fields at once.
 * - `form`: a form state of the page's own (`createForm`, with or without a schema) for the fields
 *   inside: a screen written by hand (roadmap F5) lays out `<ui-number path="/qty">` and the like
 *   where it wants, and they bind, validate and show errors as in a generated form. Another form
 *   set later replaces it for them.
 * - Another `<ui-context>` further down overrides what it sets for its branch.
 */
import { computed, signal } from "../../core/signal.ts";
import type { UiDataClient } from "../../data/client.ts";
import { provide } from "../../dom/context.ts";
import type { UiForm } from "../../form/form.ts";
import type { UiRegistry } from "../../schema/types.ts";

export class UiContext extends HTMLElement {
  readonly #data = signal<UiDataClient | null>(null);
  readonly #registry = signal<UiRegistry | null>(null);
  readonly #roles = signal<readonly string[] | null>(null);
  readonly #form = signal<UiForm | null>(null);
  readonly #given = new Set<string>();

  #give(key: string, value: () => unknown): void {
    if (this.#given.has(key)) return;
    this.#given.add(key);
    provide(this, key, computed(value));
  }

  get data(): UiDataClient | null {
    return this.#data.peek();
  }
  set data(c: UiDataClient | null) {
    this.#data.value = c;
    this.#give("data", () => this.#data.value);
  }

  get registry(): UiRegistry | null {
    return this.#registry.peek();
  }
  set registry(r: UiRegistry | null) {
    this.#registry.value = r;
    this.#give("registry", () => this.#registry.value);
  }

  get roles(): readonly string[] {
    return this.#roles.peek() ?? [];
  }
  set roles(r: readonly string[]) {
    this.#roles.value = [...r];
    this.#give("roles", () => this.#roles.value);
  }

  get form(): UiForm | null {
    return this.#form.peek();
  }
  set form(f: UiForm) {
    this.#form.value = f;
    this.#give("form", () => this.#form.value);
  }
}

if (!customElements.get("ui-context")) customElements.define("ui-context", UiContext);
