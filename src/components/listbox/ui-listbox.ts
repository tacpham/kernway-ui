/**
 * <ui-listbox path="/region">: a selection list that is always on screen (components.md 1.2), for a
 * choice people scan rather than open: a side filter, a short list of templates. One value, or
 * several when the schema is an array (`items.enum`).
 *
 * Options come from `enum` / `items.enum` (labels from `x-ui-options.labels`), or from the server
 * with `x-ui-options: { resource, filter, labelField }`; a `{ "$field": … }` in `filter` reloads the
 * list when that field changes (components.md 3.1).
 *
 * WAI-ARIA listbox: one tab stop; arrows, Home/End and typing a letter move; in a single list the
 * option moved to is chosen, in a multi list Space ticks it (Shift+arrow ticks while moving,
 * Ctrl/Cmd+A ticks all). A click chooses or ticks.
 */
import { effect, signal, untrack, type UiCleanup, type UiReadonlySignal } from "../../core/signal.ts";
import type { UiDataClient, UiOption } from "../../data/client.ts";
import { consume } from "../../dom/context.ts";
import { el, uid, UiFieldElement } from "../../dom/field-element.ts";
import { t, labelText } from "../../dom/i18n.ts";
import type { UiField, UiForm } from "../../form/form.ts";
import { jsonEqual } from "../../schema/condition.ts";
import type { UiSchema } from "../../schema/types.ts";
import { resolveFilter, type UiOptionsSpec } from "../select/ui-select.ts";

export class UiListbox extends UiFieldElement {
  protected list!: HTMLElement;
  #listId = uid("ui-listbox");
  #data: UiReadonlySignal<UiDataClient> | null = null;
  #stopData: UiCleanup = () => {};
  #remote = signal<UiOption[] | null>(null);
  #state: "idle" | "loading" | "failed" = "idle";
  #load: AbortController | null = null;
  #active = 0;
  #typed = "";
  #typedAt = 0;
  #locked = false;

  protected get control(): HTMLElement {
    return this.list;
  }

  get #multi(): boolean {
    const type = this.field?.schema?.type;
    return type === "array" || (Array.isArray(type) && type.includes("array"));
  }

  get #spec(): UiOptionsSpec {
    return (this.field?.schema?.["x-ui-options"] as UiOptionsSpec | undefined) ?? {};
  }

  #options(): UiOption[] {
    const s = this.field?.schema;
    const source = (this.#multi ? (s?.items as UiSchema | undefined) : s) ?? {};
    if (source.enum) {
      const labels = (source["x-ui-options"] as UiOptionsSpec | undefined)?.labels ?? this.#spec.labels ?? {};
      return source.enum.map((v) => ({ id: v as string, label: labelText(this.locale, labels, v) }));
    }
    return this.#remote.peek() ?? [];
  }

  protected build(): void {
    this.list = el("ul", { class: "ui-control ui-listbox", id: this.#listId, tabIndex: 0 });
    this.list.setAttribute("role", "listbox");
    this.list.setAttribute("aria-labelledby", this.labelEl.id);
    this.labelEl.addEventListener("click", () => this.list.focus());
    this.list.addEventListener("keydown", (e) => this.#key(e));
    this.list.addEventListener("click", (e) => {
      const li = (e.target as Element).closest<HTMLElement>("[role=option]");
      if (!li || this.#locked) return;
      this.#move(Number(li.dataset["index"]));
      this.#pick(this.#active, this.#multi ? "toggle" : "set");
    });
    this.frame(this.list);
  }

  override connectedCallback(): void {
    this.#stopData = consume<UiDataClient>(this, "data", (d) => {
      this.#data = d;
      if (this.field) void this.#fetch();
    });
    super.connectedCallback();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.#stopData();
    this.#load?.abort();
  }

  protected override bound(form: UiForm, field: UiField): UiCleanup[] {
    this.list.toggleAttribute("aria-multiselectable", this.#multi);
    if (this.#multi) this.list.setAttribute("aria-multiselectable", "true");
    let last: string | undefined;
    return [
      // Remote options: (re)load when the filter's $field values change.
      effect(() => {
        const filter = JSON.stringify(resolveFilter(this.#spec.filter, form.value.value));
        if (filter === last) return;
        last = filter;
        untrack(() => void this.#fetch());
      }),
      effect(() => {
        this.#remote.value;
        untrack(() => this.#draw(field.value.peek()));
      }),
    ];
  }

  async #fetch(): Promise<void> {
    const spec = this.#spec;
    const data = this.#data?.peek();
    if (!spec.resource || !data) return;
    this.#load?.abort(new Error("the filter changed"));
    const load = (this.#load = new AbortController());
    this.#state = "loading";
    this.#draw(this.field?.value.peek());
    try {
      const filter = resolveFilter(spec.filter, this.form?.value.peek());
      const opts = await data.options(spec.resource, { filter, signal: load.signal, ...(spec.labelField ? { labelField: spec.labelField } : {}), ...(spec.sort ? { sort: spec.sort } : {}) });
      if (load.signal.aborted) return;
      this.#state = "idle";
      this.#remote.value = opts;
    } catch {
      if (load.signal.aborted) return;
      this.#state = "failed";
      this.#draw(this.field?.value.peek());
    }
  }

  #chosen(value: unknown): unknown[] {
    if (this.#multi) return Array.isArray(value) ? value : [];
    return value === undefined || value === null ? [] : [value];
  }

  #draw(value: unknown): void {
    const locale = this.locale;
    const options = this.#options();
    const chosen = this.#chosen(value);
    this.list.replaceChildren();
    this.list.setAttribute("aria-busy", String(this.#state === "loading"));
    if (this.#state !== "idle" || options.length === 0) {
      const key = this.#state === "loading" ? "ui.select.loading" : this.#state === "failed" ? "ui.select.failed" : "ui.select.empty";
      this.list.append(el("li", { class: "ui-listbox__message" }, t(locale, key)));
      this.list.removeAttribute("aria-activedescendant");
      return;
    }
    options.forEach((o, i) => {
      const li = el("li", { class: "ui-list-item ui-listbox__option", id: `${this.#listId}-${i}` }, o.label);
      li.setAttribute("role", "option");
      li.setAttribute("aria-selected", String(chosen.some((c) => jsonEqual(c, o.id))));
      li.dataset["index"] = String(i);
      this.list.append(li);
    });
    if (this.#active >= options.length) this.#active = options.length - 1;
    this.#move(this.#active, false);
  }

  /** Marks option `i` as the one the keyboard is on (and scrolls to it). */
  #move(i: number, scroll = true): void {
    const items = this.list.querySelectorAll<HTMLElement>("[role=option]");
    if (items.length === 0) return;
    this.#active = Math.max(0, Math.min(items.length - 1, i));
    items.forEach((li, j) => li.toggleAttribute("data-ui-active", j === this.#active));
    const li = items[this.#active] as HTMLElement;
    this.list.setAttribute("aria-activedescendant", li.id);
    if (scroll) li.scrollIntoView({ block: "nearest" });
  }

  #pick(i: number, how: "set" | "toggle" | "add"): void {
    const option = this.#options()[i];
    if (!option || this.#locked) return;
    if (!this.#multi) {
      this.commit(option.id);
      return;
    }
    const options = this.#options();
    const chosen = this.#chosen(this.field?.value.peek());
    const has = chosen.some((c) => jsonEqual(c, option.id));
    const next = how === "toggle" && has ? chosen.filter((c) => !jsonEqual(c, option.id)) : has ? chosen : [...chosen, option.id];
    // Keep the list's order, whatever order they were ticked in.
    const ordered = options.map((o) => o.id).filter((id) => next.some((c) => jsonEqual(c, id)));
    this.commit(ordered.length ? ordered : undefined);
  }

  #key(e: KeyboardEvent): void {
    const count = this.#options().length;
    if (count === 0) return;
    const go = (i: number): void => {
      e.preventDefault();
      this.#move(i);
      if (!this.#multi) this.#pick(this.#active, "set");
      else if (e.shiftKey) this.#pick(this.#active, "add");
    };
    switch (e.key) {
      case "ArrowDown":
        return go(this.#active + 1);
      case "ArrowUp":
        return go(this.#active - 1);
      case "Home":
        return go(0);
      case "End":
        return go(count - 1);
      case " ":
        e.preventDefault();
        this.#pick(this.#active, this.#multi ? "toggle" : "set");
        return;
      case "a":
      case "A":
        if (this.#multi && (e.ctrlKey || e.metaKey)) {
          e.preventDefault();
          if (!this.#locked) {
            const all = this.#options().map((o) => o.id);
            this.commit(this.#chosen(this.field?.value.peek()).length === all.length ? undefined : all);
          }
          return;
        }
    }
    // Type-ahead: letters typed within half a second find the next option starting with them.
    if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const now = Date.now();
      this.#typed = now - this.#typedAt < 500 ? this.#typed + e.key.toLowerCase() : e.key.toLowerCase();
      this.#typedAt = now;
      const options = this.#options();
      const start = this.#typed.length === 1 ? this.#active + 1 : this.#active;
      for (let k = 0; k < count; k++) {
        const i = (start + k) % count;
        if (options[i]?.label.toLowerCase().startsWith(this.#typed)) return go(i);
      }
    }
  }

  protected show(value: unknown): void {
    this.#draw(value);
  }

  protected lock(locked: boolean): void {
    this.#locked = locked;
    if (locked) this.list.setAttribute("aria-readonly", "true");
    else this.list.removeAttribute("aria-readonly");
  }
}

if (!customElements.get("ui-listbox")) customElements.define("ui-listbox", UiListbox);
