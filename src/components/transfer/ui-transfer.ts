/**
 * <ui-transfer path="/members">: two lists, the options left and the chosen ones right, moved back
 * and forth (components.md 1.2). The value is an array of ids, in the order they were chosen.
 *
 * Options: `items.enum` (labels from `x-ui-options.labels`), or a resource
 * (`x-ui-options: { resource, filter, labelField }`) read a block of 100 at a time as the left list
 * is scrolled, searched on the server (`q`); a `{ "$field": … }` in `filter` reloads it when that field
 * changes. Chosen ids show their labels at once, asked for by id in one batch.
 *
 * Each side: a search box and a virtual multi-select listbox (transfer-panel.ts). The buttons between
 * move the ticked rows; Enter or a double click moves one. Side by side when there is room, one
 * above the other in a narrow container.
 */
import { effect, untrack, type UiCleanup, type UiReadonlySignal } from "../../core/signal.ts";
import type { UiDataClient, UiOption } from "../../data/client.ts";
import type { UiId } from "../../data/types.ts";
import { consume } from "../../dom/context.ts";
import { el, uid, UiFieldElement } from "../../dom/field-element.ts";
import { t, labelText } from "../../dom/i18n.ts";
import type { UiField, UiForm } from "../../form/form.ts";
import type { UiSchema } from "../../schema/types.ts";
import { resolveFilter, type UiOptionsSpec } from "../select/ui-select.ts";
import { UiTransferPanel } from "./transfer-panel.ts";

const BLOCK = 100;
const key = (id: unknown): string => String(id);

export class UiTransfer extends UiFieldElement {
  protected box!: HTMLElement;
  #left!: UiTransferPanel;
  #right!: UiTransferPanel;
  #add!: HTMLButtonElement;
  #remove!: HTMLButtonElement;
  #data: UiReadonlySignal<UiDataClient> | null = null;
  #stopData: UiCleanup = () => {};
  /** Options read so far (remote), for the current search. */
  #options: UiOption[] = [];
  #total: number | null = null;
  #state: "idle" | "loading" | "failed" = "idle";
  #load: AbortController | null = null;
  #q = "";
  #rightQ = "";
  #labels = new Map<string, string>();
  #locked = false;

  protected get control(): HTMLElement {
    return this.#left.list;
  }

  get #spec(): UiOptionsSpec {
    return (this.field?.schema?.["x-ui-options"] as UiOptionsSpec | undefined) ?? {};
  }

  /** Options written in the schema, or null for a resource. */
  #enum(): UiOption[] | null {
    const items = this.field?.schema?.items as UiSchema | undefined;
    if (!items?.enum) return null;
    const labels = (items["x-ui-options"] as UiOptionsSpec | undefined)?.labels ?? this.#spec.labels ?? {};
    return items.enum.map((v) => ({ id: v as UiId, label: labelText(this.locale, labels, v) }));
  }

  protected build(): void {
    const id = uid("ui-transfer");
    const locale = (): string => this.locale;
    this.#left = new UiTransferPanel(`${id}-from`, locale, {
      move: (ids) => this.#move(ids, true),
      query: (q) => {
        this.#q = q;
        void this.#fetch(true);
      },
      more: () => void this.#fetch(false),
      ticks: () => this.#buttons(),
    });
    this.#right = new UiTransferPanel(`${id}-to`, locale, {
      move: (ids) => this.#move(ids, false),
      query: (q) => {
        this.#rightQ = q.toLowerCase();
        this.#draw();
      },
      more: () => {},
      ticks: () => this.#buttons(),
    });
    this.#add = el("button", { type: "button", class: "ui-button ui-transfer__move", "data-ui-dir": "add" });
    this.#remove = el("button", { type: "button", class: "ui-button ui-transfer__move", "data-ui-dir": "remove" });
    this.#add.addEventListener("click", () => this.#move([...this.#left.ticked.values()], true));
    this.#remove.addEventListener("click", () => this.#move([...this.#right.ticked.values()], false));
    const actions = el("div", { class: "ui-transfer__actions" }, this.#add, this.#remove);
    this.box = el("div", { class: "ui-transfer__box" }, this.#left.root, actions, this.#right.root);
    this.labelEl.addEventListener("click", () => this.#left.list.focus());
    this.frame(this.box);
  }

  override connectedCallback(): void {
    this.#stopData = consume<UiDataClient>(this, "data", (d) => {
      this.#data = d;
      if (this.field) void this.#fetch(true);
    });
    super.connectedCallback();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.#stopData();
    this.#load?.abort();
  }

  protected override bound(form: UiForm, field: UiField): UiCleanup[] {
    let last: string | undefined;
    return [
      effect(() => {
        const filter = JSON.stringify(resolveFilter(this.#spec.filter, form.value.value));
        if (filter === last) return;
        last = filter;
        untrack(() => void this.#fetch(true));
      }),
      effect(() => {
        field.value.value;
        untrack(() => this.#draw());
      }),
    ];
  }

  protected show(): void {
    this.#draw();
  }

  protected lock(locked: boolean): void {
    this.#locked = locked;
    this.#draw();
  }

  get #chosen(): UiId[] {
    const v = this.field?.value.peek();
    return Array.isArray(v) ? (v as UiId[]) : [];
  }

  /** Remote options: from the start (a new search or filter) or the next block. */
  async #fetch(fresh: boolean): Promise<void> {
    const spec = this.#spec;
    const data = this.#data?.peek();
    if (this.#enum() || !spec.resource || !data) return this.#draw();
    if (!fresh && (this.#state === "loading" || (this.#total !== null && this.#options.length >= this.#total))) return;
    if (fresh) {
      this.#load?.abort(new Error("a new search"));
      this.#options = [];
      this.#total = null;
    }
    const load = (this.#load = new AbortController());
    this.#state = "loading";
    this.#draw();
    const field = spec.labelField ?? "label";
    try {
      const filter = resolveFilter(spec.filter, this.form?.value.peek());
      const page = await data.list(
        spec.resource,
        { offset: this.#options.length, limit: BLOCK, fields: ["id", field], sort: field, ...(Object.keys(filter).length ? { filter } : {}), ...(this.#q ? { q: this.#q } : {}) },
        { signal: load.signal },
      );
      if (load.signal.aborted) return;
      const more = page.items.map((r) => ({ id: r["id"] as UiId, label: String(r[field] ?? r["label"] ?? r["name"] ?? r["id"]) }));
      for (const o of more) this.#labels.set(key(o.id), o.label);
      this.#options = [...this.#options, ...more];
      this.#total = page.total ?? (more.length < BLOCK ? this.#options.length : this.#options.length + BLOCK);
      this.#state = "idle";
    } catch {
      if (load.signal.aborted) return;
      this.#state = "failed";
    }
    this.#draw();
  }

  #label(id: UiId): string {
    const known = this.#labels.get(key(id)) ?? this.#enum()?.find((o) => key(o.id) === key(id))?.label;
    if (known !== undefined) return known;
    const spec = this.#spec;
    const data = this.#data?.peek();
    if (spec.resource && data) {
      this.#labels.set(key(id), String(id));
      void data.label(spec.resource, id, spec.labelField).then((l) => {
        this.#labels.set(key(id), l);
        this.#draw();
      });
    }
    return String(id);
  }

  #move(opts: UiOption[], add: boolean): void {
    if (this.#locked || !opts.length) return;
    const chosen = this.#chosen;
    const ids = new Set(opts.map((o) => key(o.id)));
    for (const o of opts) this.#labels.set(key(o.id), o.label);
    const next = add ? [...chosen, ...opts.map((o) => o.id).filter((id) => !chosen.some((c) => key(c) === key(id)))] : chosen.filter((c) => !ids.has(key(c)));
    (add ? this.#left : this.#right).ticked.clear();
    this.commit(next);
  }

  #buttons(): void {
    const locale = this.locale;
    const n = (p: UiTransferPanel): number => p.ticked.size;
    this.#add.textContent = `${t(locale, "ui.transfer.add")}${n(this.#left) ? ` (${n(this.#left)})` : ""}`;
    this.#remove.textContent = `${t(locale, "ui.transfer.remove")}${n(this.#right) ? ` (${n(this.#right)})` : ""}`;
    this.#add.disabled = this.#locked || !n(this.#left);
    this.#remove.disabled = this.#locked || !n(this.#right);
  }

  #draw(): void {
    if (!this.#left) return;
    const locale = this.locale;
    const chosen = this.#chosen;
    const taken = new Set(chosen.map(key));
    const fixed = this.#enum();
    const q = this.#q.toLowerCase();
    const options = fixed ? fixed.filter((o) => !q || o.label.toLowerCase().includes(q)) : this.#options;
    const left = options.filter((o) => !taken.has(key(o.id)));
    const right = chosen.map((id) => ({ id, label: this.#label(id) })).filter((o) => !this.#rightQ || o.label.toLowerCase().includes(this.#rightQ));
    // A remote total counts the chosen ones too (when they match the filter and search).
    const total = fixed || this.#total === null ? null : Math.max(left.length, this.#total - (this.#q || this.#spec.filter ? options.length - left.length : chosen.length));
    this.#left.locked = this.#right.locked = this.#locked;
    this.#left.set(t(locale, "ui.transfer.available"), left, total, fixed ? "idle" : this.#state);
    this.#right.set(t(locale, "ui.transfer.chosen"), right, null, "idle");
    this.#buttons();
  }
}

if (!customElements.get("ui-transfer")) customElements.define("ui-transfer", UiTransfer);
