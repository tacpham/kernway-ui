/**
 * <ui-cascader path="/ward">: a choice down a hierarchy in one field (components.md 1.2):
 * Province › District › Ward, each level read when the one above is chosen. A combobox trigger
 * showing the chosen path, and a popover of columns, one per level (on narrow or touch screens a
 * bottom sheet showing one level at a time, with Back).
 *
 * Levels: `x-ui-options: { levels: [{ resource, title }, { resource, parentField, title }, …] }`
 * (one resource per level), or a tree like `ui-tree-select`'s (`tree`, or a tree resource with
 * `parentField`). The value is the id chosen at the last level; `anyLevel: true` lets any level be
 * chosen. A `{ "$field": … }` in `filter` (applied to the first level) makes it depend on that field
 * as a select does (components.md 3.1).
 *
 * Keyboard: each column is a listbox; Up/Down/Home/End and letters move, Right or Enter opens the
 * next level, Left goes back a level, Enter on the last level chooses, Escape closes.
 */
import { effect, untrack, type UiCleanup, type UiReadonlySignal } from "../../core/signal.ts";
import type { UiDataClient } from "../../data/client.ts";
import { UiTreeSource, type UiTreeSpec } from "../../data/tree.ts";
import type { UiFilter, UiId } from "../../data/types.ts";
import { consume } from "../../dom/context.ts";
import { el, labelFromPath, uid, UiFieldElement } from "../../dom/field-element.ts";
import { t } from "../../dom/i18n.ts";
import { placeBelow } from "../../dom/popup.ts";
import type { UiField, UiForm } from "../../form/form.ts";
import { schemaAt } from "../../schema/at.ts";
import { jsonEqual } from "../../schema/condition.ts";
import { getAt } from "../../schema/pointer.ts";
import { parentsOf, resolveFilter } from "../select/ui-select.ts";
import { levelsCascade, treeCascade, type UiCascadeLevel, type UiCascadeNode, type UiCascadeSource } from "./cascade-source.ts";

export interface UiCascaderSpec extends Omit<UiTreeSpec, "filter"> {
  levels?: UiCascadeLevel[];
  filter?: Record<string, unknown>;
  anyLevel?: boolean;
}

interface Column {
  parent: UiCascadeNode | null;
  nodes: UiCascadeNode[] | "loading" | "failed";
  active: number;
}

const empty = (v: unknown): boolean => v === undefined || v === null || v === "";

export class UiCascader extends UiFieldElement {
  protected trigger!: HTMLElement;
  #text!: HTMLElement;
  #popup!: HTMLElement;
  #head!: HTMLElement;
  #back!: HTMLButtonElement;
  #where!: HTMLElement;
  #cols!: HTMLElement;
  #id = uid("ui-cascader");
  #data: UiReadonlySignal<UiDataClient> | null = null;
  #stopData: UiCleanup = () => {};
  #source: UiCascadeSource | null = null;
  #filter = "";
  #columns: Column[] = [];
  #focus = 0;
  #locked = false;
  #blockedBy = "";
  #shown = 0;
  #typed = "";
  #typedAt = 0;

  protected get control(): HTMLElement {
    return this.trigger;
  }

  get #spec(): UiCascaderSpec {
    return (this.field?.schema?.["x-ui-options"] as UiCascaderSpec | undefined) ?? {};
  }

  protected build(): void {
    this.trigger = el("div", { class: "ui-control ui-select__trigger", id: `${this.id_}-input`, tabIndex: 0 });
    for (const [k, v] of [["role", "combobox"], ["aria-haspopup", "dialog"], ["aria-expanded", "false"], ["aria-controls", this.#id], ["aria-labelledby", this.labelEl.id]]) this.trigger.setAttribute(k!, v!);
    this.#text = el("span", { class: "ui-select__value" });
    const chevron = el("span", { class: "ui-select__chevron" });
    chevron.setAttribute("aria-hidden", "true");
    this.trigger.append(this.#text, chevron);
    this.#back = el("button", { type: "button", class: "ui-button ui-cascader__back" });
    this.#back.addEventListener("click", () => this.#goBack());
    this.#where = el("span", { class: "ui-cascader__where" });
    this.#head = el("div", { class: "ui-cascader__head" }, this.#back, this.#where);
    this.#cols = el("div", { class: "ui-cascader__columns" });
    this.#popup = el("div", { class: "ui-surface ui-select__popup ui-cascader__popup", id: this.#id }, this.#head, this.#cols);
    this.#popup.setAttribute("popover", "auto");
    this.#popup.setAttribute("role", "dialog");
    this.#popup.setAttribute("aria-labelledby", this.labelEl.id);
    new ResizeObserver(() => this.#place()).observe(this.#popup);

    this.labelEl.addEventListener("click", () => this.trigger.focus());
    this.trigger.addEventListener("click", () => (this.#open ? this.#close() : void this.#show()));
    this.trigger.addEventListener("keydown", (e) => {
      if (["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key)) {
        e.preventDefault();
        void this.#show();
      }
    });
    this.#cols.addEventListener("keydown", (e) => this.#key(e));
    this.#cols.addEventListener("pointerdown", (e) => {
      if ((e.target as Element).closest("[role=option]")) e.preventDefault();
    });
    this.#cols.addEventListener("click", (e) => {
      const li = (e.target as Element).closest<HTMLElement>("[role=option]");
      if (!li) return;
      const c = Number(li.dataset["column"]);
      this.#columns[c]!.active = Number(li.dataset["index"]);
      this.#focus = c;
      void this.#pick(c, true);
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

  #sourceNow(): UiCascadeSource | null {
    const spec = this.#spec;
    const filter = resolveFilter(spec.filter, this.form?.value.peek()) as UiFilter;
    const key = JSON.stringify(filter);
    if (this.#source && key === this.#filter) return this.#source;
    const data = this.#data?.peek() ?? null;
    this.#filter = key;
    if (spec.levels?.length && data) this.#source = levelsCascade(spec.levels, data, spec.filter ? filter : undefined);
    else if (spec.tree || (spec.resource && data)) {
      const { levels: _l, anyLevel: _a, ...rest } = spec;
      this.#source = treeCascade(new UiTreeSource({ ...rest, ...(spec.filter ? { filter } : {}) } as UiTreeSpec, data));
    } else this.#source = null;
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

  #showValue(value: unknown): void {
    const locale = this.locale;
    const n = ++this.#shown;
    this.#text.classList.toggle("ui-select__placeholder", empty(value));
    if (empty(value)) {
      this.#text.textContent = this.#blockedBy ? t(locale, "ui.select.parentFirst", { parent: this.#blockedBy }) : t(locale, "ui.select.placeholder");
      return;
    }
    this.#text.textContent = String(value);
    const s = this.#sourceNow();
    if (!s) return;
    void s.path(value as UiId).then(
      (p) => {
        if (n === this.#shown && p.length) this.#text.textContent = p.map((x) => x.label).join(" › ");
      },
      () => {},
    );
  }

  /** Opens on the chosen path (each of its levels read side by side), or on the first level. */
  async #show(): Promise<void> {
    if (this.trigger.hasAttribute("aria-disabled") || this.#open) return;
    const s = this.#sourceNow();
    if (!s) return;
    this.#popup.showPopover();
    const value = this.field?.value.peek();
    this.#columns = [{ parent: null, nodes: "loading", active: 0 }];
    this.#focus = 0;
    this.#draw();
    const path = empty(value) ? [] : await s.path(value as UiId).catch(() => []);
    const parents = [null, ...path.slice(0, -1)];
    this.#columns = parents.map((parent) => ({ parent, nodes: "loading" as const, active: 0 }));
    this.#focus = this.#columns.length - 1;
    this.#draw();
    await Promise.all(this.#columns.map((c, i) => this.#fill(c, path[i]?.id)));
    this.#draw();
    this.#focusColumn();
  }

  async #fill(c: Column, chosen?: UiId): Promise<void> {
    try {
      c.nodes = await this.#source!.children(c.parent);
      c.active = Math.max(0, chosen === undefined ? 0 : c.nodes.findIndex((n) => jsonEqual(n.id, chosen)));
    } catch {
      c.nodes = "failed";
    }
  }

  /** Column `c`'s active node: a branch opens the next level; a leaf (or any node with anyLevel, on Enter) is chosen. */
  async #pick(c: number, choose: boolean): Promise<void> {
    const col = this.#columns[c];
    const node = Array.isArray(col?.nodes) ? col.nodes[col.active] : undefined;
    if (!node || node.disabled) return;
    this.#columns.length = c + 1;
    if (node.leaf === true) {
      this.commit(node.id);
      this.#close();
      return;
    }
    // anyLevel: a branch is chosen too, and its level opens.
    if (choose && this.#spec.anyLevel) this.commit(node.id);
    const next: Column = { parent: node, nodes: "loading", active: 0 };
    this.#columns.push(next);
    this.#focus = c + 1;
    this.#draw();
    await this.#fill(next);
    if (this.#columns[c + 1] !== next) return;
    if (Array.isArray(next.nodes) && next.nodes.length === 0) {
      // Not a branch after all: it is chosen.
      this.#columns.length = c + 1;
      this.commit(node.id);
      this.#close();
      return;
    }
    this.#draw();
    this.#focusColumn();
  }

  #goBack(): void {
    if (this.#focus === 0) return;
    this.#columns.length = this.#focus;
    this.#focus--;
    this.#draw();
    this.#focusColumn();
  }

  #focusColumn(): void {
    this.#cols.querySelectorAll<HTMLElement>("[role=listbox]")[this.#focus]?.focus({ preventScroll: true });
  }

  #draw(): void {
    const locale = this.locale;
    const value = this.field?.value.peek();
    const lists = this.#columns.map((col, c) => {
      const ul = el("ul", { class: "ui-cascader__column", id: `${this.#id}-c${c}`, tabIndex: c === this.#focus ? 0 : -1 });
      ul.setAttribute("role", "listbox");
      ul.setAttribute("aria-label", this.#source?.title(c) ?? col.parent?.label ?? (this.labelEl.textContent ?? ""));
      ul.addEventListener("focus", () => (this.#focus = c));
      ul.toggleAttribute("data-ui-current", c === this.#focus);
      if (!Array.isArray(col.nodes)) {
        ul.setAttribute("aria-busy", String(col.nodes === "loading"));
        ul.append(el("li", { class: "ui-select__message" }, t(locale, col.nodes === "loading" ? "ui.select.loading" : "ui.select.failed")));
        return ul;
      }
      if (!col.nodes.length) ul.append(el("li", { class: "ui-select__message" }, t(locale, "ui.select.empty")));
      col.nodes.forEach((n, i) => {
        const next = this.#columns[c + 1]?.parent;
        const on = next ? jsonEqual(next.id, n.id) : jsonEqual(n.id, value);
        const li = el("li", { class: "ui-list-item ui-cascader__option", id: `${this.#id}-c${c}-${i}` }, el("span", { class: "ui-cascader__label" }, n.label));
        li.setAttribute("role", "option");
        li.setAttribute("aria-selected", String(!!on));
        if (n.leaf !== true) li.setAttribute("aria-haspopup", "listbox");
        if (n.disabled) li.setAttribute("aria-disabled", "true");
        li.dataset["column"] = String(c);
        li.dataset["index"] = String(i);
        li.toggleAttribute("data-ui-active", i === col.active);
        ul.append(li);
      });
      const active = ul.children[col.active] as HTMLElement | undefined;
      if (active?.id) ul.setAttribute("aria-activedescendant", active.id);
      return ul;
    });
    const hadFocus = this.#cols.contains(document.activeElement);
    this.#cols.replaceChildren(...lists);
    for (const ul of lists) (ul.querySelector("[data-ui-active]") as HTMLElement | null)?.scrollIntoView({ block: "nearest" });
    // The sheet shows one level: Back and where it is.
    const up = this.#columns[this.#focus]?.parent;
    this.#back.hidden = this.#focus === 0;
    this.#back.textContent = `‹ ${t(locale, "ui.cascader.back")}`;
    this.#where.textContent = up ? this.#columns.slice(1, this.#focus + 1).map((c) => c.parent!.label).join(" › ") : "";
    this.#popup.toggleAttribute("data-ui-deep", this.#focus > 0);
    if (hadFocus) this.#focusColumn();
  }

  #key(e: KeyboardEvent): void {
    const c = this.#focus;
    const col = this.#columns[c];
    if (!col || !Array.isArray(col.nodes)) return;
    const n = col.nodes.length;
    const move = (i: number): void => {
      col.active = Math.max(0, Math.min(n - 1, i));
      this.#draw();
    };
    switch (e.key) {
      case "ArrowDown":
        move(col.active + 1);
        break;
      case "ArrowUp":
        move(col.active - 1);
        break;
      case "Home":
        move(0);
        break;
      case "End":
        move(n - 1);
        break;
      case "ArrowRight":
        if (col.nodes[col.active]?.leaf !== true) void this.#pick(c, false);
        break;
      case "Enter":
      case " ":
        void this.#pick(c, true);
        break;
      case "ArrowLeft":
        this.#goBack();
        break;
      case "Escape":
        return;
      default: {
        if (e.key.length !== 1 || e.ctrlKey || e.metaKey || e.altKey) return;
        const now = Date.now();
        this.#typed = (now - this.#typedAt < 700 ? this.#typed : "") + e.key.toLowerCase();
        this.#typedAt = now;
        const from = this.#typed.length === 1 ? col.active + 1 : col.active;
        for (let k = 0; k < n; k++) {
          const j = (from + k) % n;
          if (col.nodes[j]!.label.toLowerCase().startsWith(this.#typed)) {
            move(j);
            break;
          }
        }
      }
    }
    e.preventDefault();
  }

  #place(): void {
    if (!this.#open) return;
    const sheet = innerWidth < 480 || matchMedia("(pointer: coarse)").matches || !!this.closest('[data-ui-input="touch"]');
    this.#popup.toggleAttribute("data-ui-sheet", sheet);
    const s = this.#popup.style;
    if (sheet) {
      s.insetBlockStart = s.insetInlineStart = s.inlineSize = "";
      return;
    }
    placeBelow(this.#popup, this.trigger, innerHeight);
    // As wide as its columns, kept inside the window.
    s.inlineSize = "";
    const r = this.#popup.getBoundingClientRect();
    if (getComputedStyle(this).direction !== "rtl" && r.right > innerWidth - 8) s.insetInlineStart = `${Math.max(8, innerWidth - r.width - 8)}px`;
  }

  #close(): void {
    if (this.#open) this.#popup.hidePopover();
  }
}

if (!customElements.get("ui-cascader")) customElements.define("ui-cascader", UiCascader);
