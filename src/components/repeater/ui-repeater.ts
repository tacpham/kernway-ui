/**
 * <ui-repeater path="/lines">: the rows of an array of objects in a form (components.md 5, field
 * array), such as the lines of an order. The default for an array whose `items` is an object.
 *
 * - Each row is a group of the item's fields, named "Line 2" (the item `title`, or the array's
 *   label in the singular, then its place).
 * - Add puts a new row (the item's defaults) at the end and moves focus into it; `minItems` and
 *   `maxItems` turn Remove and Add off at the limits.
 * - Rows move by dragging their grip, by Alt+Arrow up/down on the grip, or from the row's ⋯ menu
 *   (Move up, Move down, Duplicate, Remove). Each move is read out.
 * - Rows are keyed: a moved row keeps its elements (and focus), its fields follow their new paths, and
 *   errors stay with the row they belong to (acceptance C5).
 */
import { effect, untrack, type UiCleanup, type UiReadonlySignal } from "../../core/signal.ts";
import { consume } from "../../dom/context.ts";
import { sortable } from "../../dom/drag.ts";
import { el, labelFromPath, uid } from "../../dom/field-element.ts";
import { localeOf, t } from "../../dom/i18n.ts";
import { renderFields } from "../../dom/render.ts";
import type { UiArrayField, UiForm } from "../../form/form.ts";
import { deref, schemaAt } from "../../schema/at.ts";
import type { UiSchema } from "../../schema/types.ts";
import { openMenu } from "../menu/ui-menu.ts";

export class UiRepeater extends HTMLElement {
  static readonly observedAttributes = ["path"];
  #stopForm: () => void = () => {};
  #cleanups: UiCleanup[] = [];
  #rows = new Map<number, HTMLElement>();
  #list!: HTMLElement;
  #add!: HTMLButtonElement;
  #live!: HTMLElement;
  #title!: HTMLElement;
  #empty!: HTMLElement;
  #built = false;

  get path(): string {
    return this.getAttribute("path") ?? "";
  }

  connectedCallback(): void {
    if (!this.#built) this.#build();
    this.#stopForm = consume<UiForm>(this, "form", (form) => this.#bind(form));
  }

  disconnectedCallback(): void {
    this.#stopForm();
    this.#unbind();
  }

  attributeChangedCallback(_name: string, before: string | null, after: string | null): void {
    if (!this.isConnected || !this.#built || before === after) return;
    this.#stopForm();
    this.#unbind();
    // Rows keep their keys; their fields get paths under the new array path.
    for (const row of this.#rows.values()) this.#repath(row, before ?? "", after ?? "");
    this.#stopForm = consume<UiForm>(this, "form", (form) => this.#bind(form));
  }

  #build(): void {
    this.classList.add("ui-repeater");
    const locale = localeOf(this);
    this.#title = el("legend", { class: "ui-field__label ui-repeater__title" });
    this.#list = el("div", { class: "ui-repeater__rows" });
    this.#empty = el("p", { class: "ui-repeater__empty" });
    this.#add = el("button", { type: "button", class: "ui-button ui-repeater__add" }, `+ ${t(locale, "ui.repeater.add")}`);
    this.#live = el("p", { class: "ui-visually-hidden" });
    this.#live.setAttribute("aria-live", "polite");
    const group = el("fieldset", { class: "ui-choices ui-repeater__group" }, this.#title, this.#list, this.#empty, this.#add, this.#live);
    this.append(group);
    this.#built = true;
  }

  #unbind(): void {
    this.#cleanups.splice(0).forEach((c) => c());
  }

  #bind(formSignal: UiReadonlySignal<UiForm>): void {
    this.#cleanups.push(
      effect(() => {
        const form = formSignal.value;
        const path = this.path;
        const array = untrack(() => form.array(path));
        const root = form.schema ?? {};
        const s = deref(root, schemaAt(root, path)) ?? {};
        const item = deref(root, s.items as UiSchema | undefined) ?? {};
        const locale = localeOf(this);
        const label = this.getAttribute("label") ?? s.title ?? labelFromPath(path);
        const one = (item.title as string | undefined) ?? (s["x-ui-item"] as string | undefined) ?? label;
        this.#title.textContent = label;
        this.#empty.textContent = t(locale, "ui.repeater.empty");
        const add = (): void => {
          array.add();
          queueMicrotask(() => [...this.#rows.values()].at(-1)?.querySelector<HTMLElement>(".ui-repeater__body :is(input, select, textarea, [tabindex='0'])")?.focus());
        };
        this.#add.onclick = add;
        const stopSort = sortable(this.#list, { item: ".ui-repeater__row", handle: ".ui-repeater__grip", onDrop: (from, to) => this.#move(array, from, to, one) });
        const stopDraw = effect(() => {
          const keys = array.keys.value;
          untrack(() => this.#draw(form, array, root, item, keys, one, s));
        });
        return () => {
          stopSort();
          stopDraw();
        };
      }),
    );
  }

  #draw(form: UiForm, array: UiArrayField, root: UiSchema, item: UiSchema, keys: readonly number[], one: string, s: UiSchema): void {
    const locale = localeOf(this);
    const path = this.path;
    const count = keys.length;
    const min = typeof s.minItems === "number" ? s.minItems : 0;
    const max = typeof s.maxItems === "number" ? s.maxItems : Infinity;
    const locked = untrack(() => form.field(path).readonly.value);
    // Drop rows whose key is gone.
    for (const [k, row] of this.#rows) {
      if (!keys.includes(k)) {
        row.remove();
        this.#rows.delete(k);
      }
    }
    keys.forEach((k, i) => {
      let row = this.#rows.get(k);
      const at = `${path}/${i}`;
      if (!row) {
        row = this.#row(form, array, root, item, k, at, one);
        this.#rows.set(k, row);
      } else if (row.dataset["uiPath"] !== at) this.#repath(row, row.dataset["uiPath"] ?? at, at);
      row.dataset["uiPath"] = at;
      const name = `${one} ${i + 1}`;
      (row.querySelector(".ui-repeater__name") as HTMLElement).textContent = name;
      row.querySelector(".ui-repeater__grip")?.setAttribute("aria-label", t(locale, "ui.repeater.move", { name }));
      row.querySelector(".ui-repeater__more")?.setAttribute("aria-label", t(locale, "ui.repeater.actions", { name }));
      if (this.#list.children[i] !== row) this.#list.insertBefore(row, this.#list.children[i] ?? null);
    });
    this.#empty.hidden = count > 0;
    this.#add.hidden = locked;
    this.#add.disabled = count >= max;
    this.dataset["uiCanRemove"] = String(count > min && !locked);
    this.toggleAttribute("data-ui-locked", locked);
  }

  #row(form: UiForm, array: UiArrayField, root: UiSchema, item: UiSchema, key: number, at: string, one: string): HTMLElement {
    const locale = localeOf(this);
    const id = uid("ui-repeater-row");
    const grip = el("button", { type: "button", class: "ui-button ui-repeater__grip", "data-ui-quiet": "", "data-ui-size": "small" }, "⠿");
    const name = el("span", { class: "ui-repeater__name", id: `${id}-name` });
    const more = el("button", { type: "button", class: "ui-button ui-repeater__more", "data-ui-quiet": "", "data-ui-size": "small" }, "⋯");
    more.setAttribute("aria-haspopup", "menu");
    const body = el("div", { class: "ui-form__fields ui-repeater__body" });
    body.append(renderFields(root, item, at));
    const row = el("section", { class: "ui-repeater__row", "data-ui-key": String(key) }, el("div", { class: "ui-repeater__head" }, grip, name, more), body);
    row.setAttribute("aria-labelledby", name.id);
    const index = (): number => [...this.#list.children].indexOf(row);
    grip.addEventListener("keydown", (e) => {
      if (!e.altKey || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return;
      e.preventDefault();
      const i = index();
      const to = e.key === "ArrowUp" ? i - 1 : i + 1;
      if (to >= 0 && to < this.#list.children.length) this.#move(array, i, to, one, grip);
    });
    more.addEventListener("click", () => {
      const i = index();
      const n = this.#list.children.length;
      const canRemove = this.dataset["uiCanRemove"] === "true";
      const locked = this.hasAttribute("data-ui-locked");
      openMenu({
        anchor: more,
        label: more.getAttribute("aria-label") ?? "",
        items: [
          { name: "up", label: t(locale, "ui.repeater.up"), disabled: locked || i === 0 },
          { name: "down", label: t(locale, "ui.repeater.down"), disabled: locked || i === n - 1 },
          { name: "duplicate", label: t(locale, "ui.repeater.duplicate"), disabled: locked || this.#add.disabled },
          { type: "separator" },
          { name: "remove", label: t(locale, "ui.repeater.remove"), danger: true, disabled: !canRemove },
        ],
        onPick: (picked) => {
          if (picked.name === "up") this.#move(array, i, i - 1, one, more);
          if (picked.name === "down") this.#move(array, i, i + 1, one, more);
          if (picked.name === "duplicate") array.duplicate(i);
          if (picked.name === "remove") {
            array.remove(i);
            this.#live.textContent = t(locale, "ui.repeater.removed", { name: `${one} ${i + 1}` });
            // Focus goes to the row that took its place, or to Add.
            queueMicrotask(() => ((this.#list.children[Math.min(i, this.#list.children.length - 1)] as HTMLElement | undefined)?.querySelector<HTMLElement>(".ui-repeater__more") ?? this.#add).focus());
          }
        },
      });
    });
    void form;
    return row;
  }

  #move(array: UiArrayField, from: number, to: number, one: string, keepFocus?: HTMLElement): void {
    array.move(from, to);
    this.#live.textContent = t(localeOf(this), "ui.repeater.moved", { name: `${one} ${from + 1}`, place: to + 1 });
    // The row element is the same one, moved: focus stays on the control that moved it.
    queueMicrotask(() => keepFocus?.focus());
  }

  /** Rewrites the paths under a row from `before` to `after` (its fields rebind). */
  #repath(row: HTMLElement, before: string, after: string): void {
    for (const f of row.querySelectorAll<HTMLElement>("[path]")) {
      const p = f.getAttribute("path") ?? "";
      if (p === before || p.startsWith(`${before}/`)) f.setAttribute("path", after + p.slice(before.length));
    }
    row.dataset["uiPath"] = after;
  }
}

if (!customElements.get("ui-repeater")) customElements.define("ui-repeater", UiRepeater);
