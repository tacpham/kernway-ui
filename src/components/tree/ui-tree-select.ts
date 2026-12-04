/**
 * <ui-tree-select path="/category">: choose in a tree, in one field (components.md 1.2). A combobox
 * trigger like `ui-select`'s, and a `ui-tree` with a search box in a popover (a bottom sheet on
 * narrow or touch screens).
 *
 * Options: `x-ui-options: { tree: [{ id, label, children }] }`, or a tree resource
 * `{ resource, parentField, childrenField, labelField, filter }` read level by level
 * (backend-contract.md 2); a `{ "$field": … }` in `filter` makes it depend on that field as a
 * select does (components.md 3.1: disabled while it is empty, cleared when it changes).
 *
 * One node (the trigger shows its path, "Food › Dairy › Cheese"), or ticks when the schema is an
 * array: `check: "branch"` (default: a whole branch is one id) or `"independent"`.
 */
import { effect, untrack, type UiCleanup, type UiReadonlySignal } from "../../core/signal.ts";
import type { UiDataClient } from "../../data/client.ts";
import { UiTreeSource, type UiTreeSpec } from "../../data/tree.ts";
import type { UiId } from "../../data/types.ts";
import { consume } from "../../dom/context.ts";
import { el, labelFromPath, UiFieldElement } from "../../dom/field-element.ts";
import { t } from "../../dom/i18n.ts";
import { placeBelow } from "../../dom/popup.ts";
import type { UiField, UiForm } from "../../form/form.ts";
import { schemaAt } from "../../schema/at.ts";
import { getAt } from "../../schema/pointer.ts";
import { parentsOf, resolveFilter } from "../select/ui-select.ts";
import "./ui-tree.ts";
import type { UiTree } from "./ui-tree.ts";

export interface UiTreeOptionsSpec extends Omit<UiTreeSpec, "filter"> {
  filter?: Record<string, unknown>;
  check?: "branch" | "independent";
}

const empty = (v: unknown): boolean => v === undefined || v === null || v === "" || (Array.isArray(v) && v.length === 0);

export class UiTreeSelect extends UiFieldElement {
  protected trigger!: HTMLElement;
  #text!: HTMLElement;
  #popup!: HTMLElement;
  #tree!: UiTree;
  #data: UiReadonlySignal<UiDataClient> | null = null;
  #stopData: UiCleanup = () => {};
  #source: UiTreeSource | null = null;
  #filter = "";
  #locked = false;
  #blockedBy = "";
  #shown = 0;

  protected get control(): HTMLElement {
    return this.trigger;
  }

  get #spec(): UiTreeOptionsSpec {
    return (this.field?.schema?.["x-ui-options"] as UiTreeOptionsSpec | undefined) ?? {};
  }

  get #multi(): boolean {
    const type = this.field?.schema?.type;
    return type === "array" || (Array.isArray(type) && type.includes("array"));
  }

  protected build(): void {
    this.trigger = el("div", { class: "ui-control ui-select__trigger", id: `${this.id_}-input`, tabIndex: 0 });
    for (const [k, v] of [["role", "combobox"], ["aria-haspopup", "tree"], ["aria-expanded", "false"], ["aria-labelledby", this.labelEl.id]]) this.trigger.setAttribute(k!, v!);
    this.#text = el("span", { class: "ui-select__value" });
    const chevron = el("span", { class: "ui-select__chevron" });
    chevron.setAttribute("aria-hidden", "true");
    this.trigger.append(this.#text, chevron);
    this.#tree = document.createElement("ui-tree") as UiTree;
    this.trigger.setAttribute("aria-controls", this.#tree.treeId);
    this.#tree.toggleAttribute("searchable", true);
    this.#popup = el("div", { class: "ui-surface ui-select__popup ui-tree-select__popup" }, this.#tree);
    this.#popup.setAttribute("popover", "auto");
    // Placed again as the tree fills in (its levels come later), above the field when there is more room there.
    new ResizeObserver(() => this.#place()).observe(this.#popup);

    this.labelEl.addEventListener("click", () => this.trigger.focus());
    this.trigger.addEventListener("click", () => (this.#open ? this.#close() : this.#show()));
    this.trigger.addEventListener("keydown", (e) => {
      if (["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key)) {
        e.preventDefault();
        this.#show();
      }
    });
    this.#tree.addEventListener("ui-change", (e) => {
      e.stopPropagation();
      const v = (e as CustomEvent<{ value: UiId | UiId[] | null }>).detail.value;
      this.commit(this.#multi ? v : (v ?? undefined));
      if (!this.#multi) this.#close();
    });
    this.#tree.addEventListener("ui-activate", (e) => {
      e.stopPropagation();
      this.#close();
    });
    this.#popup.addEventListener("keydown", (e) => {
      if (e.key === "Tab") this.#close();
    });
    this.#popup.addEventListener("toggle", (e) => {
      const open = (e as ToggleEvent).newState === "open";
      this.trigger.setAttribute("aria-expanded", String(open));
      if (!open && (this.contains(document.activeElement) || document.activeElement === document.body)) this.trigger.focus();
    });
    this.frame(this.trigger);
    this.append(this.#popup);
  }

  override connectedCallback(): void {
    this.#stopData = consume<UiDataClient>(this, "data", (d) => {
      this.#data = d;
      this.#source = null;
      if (this.field) this.#showValue(this.field.value.peek());
    });
    super.connectedCallback();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.#stopData();
  }

  protected override bound(form: UiForm, field: UiField): UiCleanup[] {
    const parents = parentsOf(this.#spec.filter);
    let last: string | undefined;
    return [
      effect(() => {
        const root = form.value.value;
        const blocked = parents.find((p) => empty(getAt(root, p)));
        const filter = JSON.stringify(resolveFilter(this.#spec.filter, root));
        untrack(() => {
          this.#blockedBy = blocked === undefined ? "" : (schemaAt(this.form?.schema ?? {}, blocked)?.title ?? labelFromPath(blocked));
          this.#applyLock();
          if (last !== undefined && filter !== last) {
            this.#source = null;
            if (!empty(field.value.peek())) {
              field.set(undefined);
              form.untouch(field.path);
            }
          }
          last = filter;
          this.#showValue(field.value.peek());
        });
      }),
    ];
  }

  /** The tree's nodes, made again when the filter (its parents' values) changes. */
  #sourceNow(): UiTreeSource | null {
    const spec = this.#spec;
    const filter = resolveFilter(spec.filter, this.form?.value.peek());
    const key = JSON.stringify(filter);
    if (this.#source && key === this.#filter) return this.#source;
    const data = this.#data?.peek() ?? null;
    if (!spec.tree && !(spec.resource && data)) return null;
    this.#filter = key;
    const { check: _check, ...rest } = spec;
    this.#source = new UiTreeSource({ ...rest, ...(spec.filter ? { filter: filter as UiTreeSpec["filter"] } : {}) } as UiTreeSpec, data);
    return this.#source;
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
  }

  get #open(): boolean {
    return this.#popup.matches(":popover-open");
  }

  /** The chosen node's path (single), or the chosen labels (multi); read upwards when unknown. */
  #showValue(value: unknown): void {
    const locale = this.locale;
    const n = ++this.#shown;
    this.#text.classList.toggle("ui-select__placeholder", empty(value));
    this.#text.removeAttribute("title");
    if (empty(value)) {
      this.#text.textContent = this.#blockedBy ? t(locale, "ui.select.parentFirst", { parent: this.#blockedBy }) : t(locale, "ui.select.placeholder");
      return;
    }
    const ids = (Array.isArray(value) ? value : [value]) as UiId[];
    this.#text.textContent = ids.map(String).join(", ");
    const s = this.#sourceNow();
    if (!s) return;
    void Promise.all(ids.map((id) => s.path(id).catch(() => []))).then((paths) => {
      if (n !== this.#shown) return;
      const labels = paths.map((p, i) => (p.length ? p[p.length - 1]!.label : String(ids[i])));
      const full = paths.map((p, i) => (p.length ? p.map((x) => x.label).join(" › ") : String(ids[i])));
      this.#text.textContent = this.#multi ? labels.join(", ") : full[0]!;
      this.#text.title = full.join("\n");
    });
  }

  #show(): void {
    if (this.trigger.hasAttribute("aria-disabled") || this.#open) return;
    const s = this.#sourceNow();
    const tree = this.#tree;
    tree.setAttribute("label", this.labelEl.textContent ?? "");
    tree.setAttribute("selection", this.#multi ? "multi" : "single");
    if (this.#spec.check) tree.setAttribute("check", this.#spec.check);
    if (s && tree.source !== s) tree.source = s;
    tree.value = (this.field?.value.peek() ?? null) as UiId | UiId[] | null;
    this.#popup.showPopover();
    this.#place();
    tree.querySelector<HTMLElement>(".ui-tree__search")?.focus({ preventScroll: true });
  }

  #place(): void {
    if (!this.#open) return;
    const sheet = innerWidth < 480 || matchMedia("(pointer: coarse)").matches || !!this.closest('[data-ui-input="touch"]');
    this.#popup.toggleAttribute("data-ui-sheet", sheet);
    if (!sheet) placeBelow(this.#popup, this.trigger, innerHeight);
    else this.#popup.style.insetBlockStart = this.#popup.style.insetInlineStart = this.#popup.style.inlineSize = "";
  }

  #close(): void {
    if (this.#open) this.#popup.hidePopover();
  }
}

if (!customElements.get("ui-tree-select")) customElements.define("ui-tree-select", UiTreeSelect);
