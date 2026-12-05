/**
 * <ui-select path="/district">: choose one value. Not the native <select> (roadmap F4): a combobox
 * button and a listbox in a popover (the top layer, so no overflow clips it), with a search box,
 * full keyboard use, and a bottom sheet on narrow or touch screens.
 *
 * Options come from the schema:
 *   - `enum` (labels from `x-ui-options.labels`), or
 *   - `x-ui-options: { resource, filter, labelField, onParentChange }` through the data client.
 * A `{ "$field": "/province" }` inside `filter` makes this select depend on that field (components.md 3.1):
 *   - while the parent is empty this select is disabled and says "Choose Province first";
 *   - when the parent changes, the value is cleared (or kept if still valid with
 *     `"onParentChange": "keep-if-valid"`), the running request is cancelled, and the clear goes
 *     on down to grandchildren on its own (their parent just changed);
 *   - options load only when the list opens, once per parent value (the client caches them);
 *   - an existing value shows its label at once, asked for by id, without loading the whole list.
 * `enum` options can depend on a field the same way (`filterBy`): `{ "$field": "/kind", "options":
 * { "drink": ["latte", "tea"], "food": ["cake"] } }` shows, of the enum, those listed under the
 * parent's value.
 */
import { effect, signal, untrack, type UiCleanup, type UiReadonlySignal } from "../../core/signal.ts";
import type { UiDataClient, UiOption } from "../../data/client.ts";
import type { UiField, UiForm } from "../../form/form.ts";
import { schemaAt } from "../../schema/at.ts";
import { jsonEqual } from "../../schema/condition.ts";
import { getAt } from "../../schema/pointer.ts";
import type { UiFieldRef } from "../../schema/types.ts";
import { consume } from "../../dom/context.ts";
import { el, labelFromPath, uid, UiFieldElement } from "../../dom/field-element.ts";
import { t, labelText } from "../../dom/i18n.ts";
import { placeBelow } from "../../dom/popup.ts";

export interface UiOptionsSpec {
  resource?: string;
  filter?: Record<string, unknown>;
  labelField?: string;
  /** The options' order from the server (`sort` of the list: "position", "-createdAt"); default the label. */
  sort?: string;
  labels?: Record<string, string>;
  onParentChange?: "clear" | "keep-if-valid";
  /** `enum` options by another field's value: the ones listed under it (components.md 3.1). */
  filterBy?: UiFieldRef & { options: Record<string, unknown[]> };
}

/** The enum values `filterBy` allows for the form value `root` (all of them without `filterBy`). */
export function enumFor(values: readonly unknown[], filterBy: UiOptionsSpec["filterBy"], root: unknown): unknown[] {
  if (!filterBy) return [...values];
  const parent = getAt(root, filterBy.$field);
  const allowed = filterBy.options[String(parent)] ?? [];
  return values.filter((v) => allowed.some((a) => jsonEqual(a, v)));
}

const isRef = (v: unknown): v is UiFieldRef => v !== null && typeof v === "object" && typeof (v as UiFieldRef).$field === "string";

/** The `$field` pointers a filter reads (the parents). */
export function parentsOf(filter: Record<string, unknown> = {}): string[] {
  const out: string[] = [];
  const walk = (v: unknown): void => {
    if (isRef(v)) out.push(v.$field);
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v !== null && typeof v === "object") Object.values(v).forEach(walk);
  };
  walk(filter);
  return out;
}

/** The filter with every `$field` replaced by its value in `root`. */
export function resolveFilter(filter: Record<string, unknown> = {}, root: unknown): Record<string, unknown> {
  const fill = (v: unknown): unknown => {
    if (isRef(v)) return getAt(root, v.$field);
    if (Array.isArray(v)) return v.map(fill);
    if (v !== null && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fill(x)]));
    return v;
  };
  return fill(filter) as Record<string, unknown>;
}

const empty = (v: unknown): boolean => v === undefined || v === null || v === "";

export class UiSelect extends UiFieldElement {
  protected trigger!: HTMLElement;
  #text!: HTMLElement;
  #popup!: HTMLElement;
  #search!: HTMLInputElement;
  #list!: HTMLElement;
  #listId = uid("ui-select-list");
  #data: UiReadonlySignal<UiDataClient> | null = null;
  #stopData: UiCleanup = () => {};
  #options = signal<UiOption[] | null>(null);
  #state = signal<"idle" | "loading" | "failed">("idle");
  #active = -1;
  #load: AbortController | null = null;
  #locked = false;
  #blockedBy = "";

  protected get control(): HTMLElement {
    return this.trigger;
  }

  get #spec(): UiOptionsSpec {
    return (this.field?.schema?.["x-ui-options"] as UiOptionsSpec | undefined) ?? {};
  }

  protected build(): void {
    this.trigger = el("div", { class: "ui-control ui-select__trigger", id: `${this.id_}-input`, tabIndex: 0 });
    this.trigger.setAttribute("role", "combobox");
    this.trigger.setAttribute("aria-haspopup", "listbox");
    this.trigger.setAttribute("aria-expanded", "false");
    this.trigger.setAttribute("aria-controls", this.#listId);
    this.trigger.setAttribute("aria-labelledby", this.labelEl.id);
    this.#text = el("span", { class: "ui-select__value" });
    const chevron = el("span", { class: "ui-select__chevron" });
    chevron.setAttribute("aria-hidden", "true");
    this.trigger.append(this.#text, chevron);

    this.#search = el("input", { class: "ui-control ui-select__search", type: "search", autocomplete: "off" });
    this.#search.setAttribute("aria-controls", this.#listId);
    this.#search.setAttribute("aria-autocomplete", "list");
    this.#list = el("ul", { class: "ui-select__list", id: this.#listId });
    this.#list.setAttribute("role", "listbox");
    this.#list.setAttribute("aria-labelledby", this.labelEl.id);
    this.#popup = el("div", { class: "ui-surface ui-select__popup" }, this.#search, this.#list);
    this.#popup.setAttribute("popover", "auto");

    this.labelEl.addEventListener("click", () => this.trigger.focus());
    this.trigger.addEventListener("click", () => (this.#open ? this.#close() : this.#show()));
    this.trigger.addEventListener("keydown", (e) => this.#key(e));
    this.#search.addEventListener("keydown", (e) => this.#key(e));
    this.#search.addEventListener("input", () => this.#draw());
    this.#list.addEventListener("pointerdown", (e) => e.preventDefault());
    this.#list.addEventListener("click", (e) => {
      const li = (e.target as Element).closest<HTMLElement>("[role=option]");
      if (li) this.#choose(Number(li.dataset["index"]));
    });
    this.#popup.addEventListener("toggle", (e) => {
      const open = (e as ToggleEvent).newState === "open";
      this.trigger.setAttribute("aria-expanded", String(open));
      if (!open) {
        this.trigger.removeAttribute("aria-activedescendant");
        if (this.contains(document.activeElement) || document.activeElement === document.body) this.trigger.focus();
      }
    });
    this.frame(this.trigger);
    this.append(this.#popup);
  }

  override connectedCallback(): void {
    // The data client first: binding to the form shows the value, which may need its label.
    this.#stopData = consume<UiDataClient>(this, "data", (d) => {
      this.#data = d;
      if (this.field) this.#showValue(this.field.value.peek());
    });
    super.connectedCallback();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.#stopData();
    this.#load?.abort();
  }

  protected override bound(form: UiForm, field: UiField): UiCleanup[] {
    const spec = this.#spec;
    const parents = [...parentsOf(spec.filter), ...(spec.filterBy ? [spec.filterBy.$field] : [])];
    let lastFilter: string | undefined;
    return [
      // Parents: disable while one is empty; on a change, drop the options and the value.
      effect(() => {
        const root = form.value.value;
        const blocked = parents.find((p) => empty(getAt(root, p)));
        const filter = JSON.stringify([resolveFilter(spec.filter, root), spec.filterBy ? getAt(root, spec.filterBy.$field) ?? null : null]);
        untrack(() => {
          this.#blockedBy = blocked === undefined ? "" : (schemaAt(this.form?.schema ?? {}, blocked)?.title ?? labelFromPath(blocked));
          this.#applyLock();
          if (lastFilter !== undefined && filter !== lastFilter) {
            this.#load?.abort(new Error("the parent changed"));
            this.#options.value = null;
            this.#state.value = "idle";
            if (!empty(field.value.peek())) {
              if (spec.onParentChange === "keep-if-valid" && blocked === undefined) void this.#keepIfValid(field);
              else {
                field.set(undefined);
                form.untouch(field.path);
              }
            }
          }
          lastFilter = filter;
          this.#showValue(field.value.peek());
        });
      }),
      effect(() => {
        this.#options.value;
        this.#state.value;
        untrack(() => this.#draw());
      }),
    ];
  }

  protected show(value: unknown): void {
    this.#showValue(value);
  }

  protected lock(locked: boolean): void {
    this.#locked = locked;
    this.#applyLock();
  }

  #applyLock(): void {
    const off = this.#locked || this.#blockedBy !== "";
    if (off) this.trigger.setAttribute("aria-disabled", "true");
    else this.trigger.removeAttribute("aria-disabled");
    if (this.#locked) this.trigger.setAttribute("aria-readonly", "true");
    else this.trigger.removeAttribute("aria-readonly");
    if (off && this.#open) this.#close();
    if (this.field) this.#showValue(this.field.value.peek());
  }

  get #open(): boolean {
    return this.#popup.matches(":popover-open");
  }

  /** Static options (enum) at once; remote ones from the client. */
  /** Options known without the server (`enum`), or null to read them from `x-ui-options.resource`. */
  protected staticOptions(): UiOption[] | null {
    const s = this.field?.schema;
    if (!s?.enum) return null;
    const labels = this.#spec.labels ?? {};
    return enumFor(s.enum, this.#spec.filterBy, this.form?.value.peek()).map((v) => ({ id: v as string, label: labelText(this.locale, labels, v) }));
  }

  async #ensureOptions(): Promise<UiOption[]> {
    const known = this.staticOptions() ?? this.#options.peek();
    if (known) return known;
    const spec = this.#spec;
    const data = this.#data?.peek();
    if (!spec.resource || !data) return [];
    this.#load?.abort();
    const load = (this.#load = new AbortController());
    this.#state.value = "loading";
    try {
      const filter = resolveFilter(spec.filter, this.form?.value.peek());
      const opts = await data.options(spec.resource, { filter, signal: load.signal, ...(spec.labelField ? { labelField: spec.labelField } : {}), ...(spec.sort ? { sort: spec.sort } : {}) });
      if (load.signal.aborted) return [];
      this.#options.value = opts;
      this.#state.value = "idle";
      return opts;
    } catch (err) {
      if (!load.signal.aborted) this.#state.value = "failed";
      return [];
    }
  }

  async #keepIfValid(field: UiField): Promise<void> {
    const value = field.value.peek();
    const opts = await this.#ensureOptions();
    if (!opts.some((o) => jsonEqual(o.id, value))) {
      field.set(undefined);
      this.form?.untouch(field.path);
    }
  }

  #showValue(value: unknown): void {
    const locale = this.locale;
    this.#text.classList.toggle("ui-select__placeholder", empty(value));
    if (empty(value)) {
      this.#text.textContent = this.#blockedBy ? t(locale, "ui.select.parentFirst", { parent: this.#blockedBy }) : t(locale, "ui.select.placeholder");
      return;
    }
    const known = (this.staticOptions() ?? this.#options.peek() ?? []).find((o) => jsonEqual(o.id, value));
    if (known) {
      this.#text.textContent = known.label;
      return;
    }
    const spec = this.#spec;
    const data = this.#data?.peek();
    this.#text.textContent = String(value);
    if (spec.resource && data) {
      void data.label(spec.resource, value as string, spec.labelField).then((label) => {
        if (jsonEqual(this.field?.value.peek(), value)) this.#text.textContent = label;
      });
    }
  }

  #visible(): { option: UiOption | null; index: number }[] {
    const opts = this.staticOptions() ?? this.#options.peek() ?? [];
    const q = this.#search.value.trim().toLowerCase();
    const rows = opts.map((option, index) => ({ option: option as UiOption | null, index })).filter((r) => !q || (r.option?.label.toLowerCase().includes(q) ?? false));
    if (!q && !this.field?.required.peek()) rows.unshift({ option: null, index: -1 });
    return rows;
  }

  #draw(): void {
    if (!this.#list) return;
    const locale = this.locale;
    const state = this.#state.peek();
    const value = this.field?.value.peek();
    this.#list.replaceChildren();
    this.#list.setAttribute("aria-busy", String(state === "loading"));
    if (state !== "idle") {
      const li = el("li", { class: "ui-select__message" }, t(locale, state === "loading" ? "ui.select.loading" : "ui.select.failed"));
      this.#list.append(li);
      return;
    }
    const rows = this.#visible();
    if (rows.length === 0 || (rows.length === 1 && rows[0]?.option === null && this.#search.value)) {
      this.#list.append(el("li", { class: "ui-select__message" }, t(locale, "ui.select.empty")));
    }
    rows.forEach((r, i) => {
      const selected = r.option ? jsonEqual(r.option.id, value) : empty(value);
      const li = el("li", { class: "ui-list-item ui-select__option", id: `${this.#listId}-${i}` }, r.option ? r.option.label : t(locale, "ui.select.none"));
      li.setAttribute("role", "option");
      li.setAttribute("aria-selected", String(selected));
      li.dataset["index"] = String(i);
      this.#list.append(li);
    });
    this.#search.hidden = (this.staticOptions()?.length ?? 99) <= 7;
    this.#search.setAttribute("aria-label", t(locale, "ui.select.search"));
    this.#activate(Math.min(Math.max(this.#active, 0), rows.length - 1));
  }

  #activate(i: number): void {
    const items = this.#list.querySelectorAll<HTMLElement>("[role=option]");
    items.forEach((li, j) => li.toggleAttribute("data-ui-active", j === i));
    this.#active = i;
    const target = this.#search.hidden ? this.trigger : this.#search;
    const li = items[i];
    if (li) {
      target.setAttribute("aria-activedescendant", li.id);
      li.scrollIntoView({ block: "nearest" });
    } else target.removeAttribute("aria-activedescendant");
  }

  async #show(): Promise<void> {
    if (this.trigger.hasAttribute("aria-disabled") || this.#open) return;
    this.#search.value = "";
    const rows = (): { option: UiOption | null }[] => this.#visible();
    this.#active = 0;
    this.#popup.showPopover();
    this.#place();
    this.#draw();
    if (!this.#search.hidden) this.#search.focus();
    await this.#ensureOptions();
    const value = this.field?.value.peek();
    const at = rows().findIndex((r) => (r.option ? jsonEqual(r.option.id, value) : empty(value)));
    this.#draw();
    this.#activate(Math.max(at, 0));
    if (!this.#search.hidden && this.#open) this.#search.focus();
  }

  #close(): void {
    if (this.#open) this.#popup.hidePopover();
  }

  /** Below the trigger (above when there is no room); a bottom sheet on narrow or touch screens. */
  #place(): void {
    const sheet = innerWidth < 480 || matchMedia("(pointer: coarse)").matches || !!this.closest('[data-ui-input="touch"]');
    this.#popup.toggleAttribute("data-ui-sheet", sheet);
    const s = this.#popup.style;
    if (sheet) {
      s.insetBlockStart = s.insetInlineStart = s.inlineSize = "";
      return;
    }
    placeBelow(this.#popup, this.trigger);
  }

  #choose(i: number): void {
    const row = this.#visible()[i];
    if (!row) return;
    this.commit(row.option ? row.option.id : undefined);
    this.#close();
    this.trigger.focus();
  }

  #key(e: KeyboardEvent): void {
    const open = this.#open;
    const count = this.#list.querySelectorAll("[role=option]").length;
    switch (e.key) {
      case "ArrowDown":
      case "ArrowUp":
        e.preventDefault();
        if (!open) void this.#show();
        else this.#activate(Math.min(count - 1, Math.max(0, this.#active + (e.key === "ArrowDown" ? 1 : -1))));
        break;
      case "Home":
      case "End":
        if (open) {
          e.preventDefault();
          this.#activate(e.key === "Home" ? 0 : count - 1);
        }
        break;
      case "Enter":
      case " ":
        if (e.key === " " && e.target === this.#search) break;
        e.preventDefault();
        if (open) this.#choose(this.#active);
        else void this.#show();
        break;
      case "Escape":
        if (open) {
          e.preventDefault();
          this.#close();
        }
        break;
      case "Tab":
        if (open) this.#close();
        break;
    }
  }
}

if (!customElements.get("ui-select")) customElements.define("ui-select", UiSelect);
