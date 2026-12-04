/**
 * <ui-json path="/settings">: a JSON value edited as a tree or as text (components.md 14.4). The
 * field's value is the JSON value itself. `x-ui-options.schema` (a JSON schema) checks it as it
 * changes, with the framework's own validator; problems are listed by place under the editor and
 * the place is marked in the tree. `x-ui-options.mode` starts in "tree" (default) or "text".
 *
 * Tree: each member or item on a row, its name (members), its kind (string, number, true/false,
 * null, object, list) and its value; objects and lists open and close (`aria-expanded`), and have Add;
 * every row but the top has Remove, items have Up and Down. Text: the JSON typed out; while it is not
 * JSON the value stays as it was and the place it stops being JSON is said (line and column);
 * Format lays it out again.
 */
import { el, UiFieldElement } from "../../dom/field-element.ts";
import { errorText, t } from "../../dom/i18n.ts";
import type { UiError, UiSchema } from "../../schema/types.ts";
import { validate } from "../../schema/validate.ts";
import { add, convert, jsonErrorAt, kindOf, put, remove, rename, shift, type UiJsonKind } from "./json-model.ts";

const KINDS: UiJsonKind[] = ["string", "number", "boolean", "null", "object", "array"];

export class UiJson extends UiFieldElement {
  #doc: unknown = {};
  #mode: "tree" | "text" = "tree";
  #tree!: HTMLElement;
  #text!: HTMLTextAreaElement;
  #textBox!: HTMLElement;
  #where!: HTMLElement;
  #problems!: HTMLElement;
  #tabs!: HTMLElement;
  #closed = new Set<string>();
  #locked = false;
  #shown = "";

  protected get control(): HTMLElement {
    return this.#mode === "tree" ? this.#tree : this.#text;
  }

  get #options(): { schema?: UiSchema; mode?: "tree" | "text" } {
    return (this.field?.schema?.["x-ui-options"] ?? {}) as { schema?: UiSchema; mode?: "tree" | "text" };
  }

  protected build(): void {
    const label = (key: string): string => t(this.locale, `ui.json.${key}`);
    this.labelEl.id ||= `${this.id_}-label`;
    this.#tree = el("div", { class: "ui-json__tree", id: `${this.id_}-tree` });
    this.#tree.setAttribute("role", "group");
    this.#tree.setAttribute("aria-labelledby", this.labelEl.id);
    this.#text = el("textarea", { class: "ui-control ui-json__text", id: `${this.id_}-input`, rows: 12, spellcheck: false, wrap: "off" });
    (this.labelEl as HTMLLabelElement).htmlFor = this.#text.id;
    this.#where = el("p", { class: "ui-json__where", id: `${this.id_}-where`, hidden: true });
    this.#where.setAttribute("role", "status");
    this.#text.setAttribute("aria-describedby", this.#where.id);
    const format = el("button", { class: "ui-button", type: "button", "data-ui-size": "small" }, label("format"));
    format.addEventListener("click", () => this.#format());
    this.#textBox = el("div", { class: "ui-json__textbox", id: `${this.id_}-textbox` }, this.#text, el("div", { class: "ui-json__text-actions" }, format), this.#where);
    this.#text.addEventListener("input", () => this.#typed());
    const tab = (key: "tree" | "text"): HTMLButtonElement => {
      const b = el("button", { class: "ui-json__tab", type: "button", "data-ui-tab": key, id: `${this.id_}-tab-${key}` }, label(key));
      b.setAttribute("role", "tab");
      b.setAttribute("aria-controls", key === "tree" ? this.#tree.id : this.#textBox.id);
      b.addEventListener("click", () => this.#switch(key));
      return b;
    };
    this.#tabs = el("div", { class: "ui-json__tabs" }, tab("tree"), tab("text"));
    this.#tabs.setAttribute("role", "tablist");
    this.#tabs.setAttribute("aria-label", label("view"));
    this.#tabs.addEventListener("keydown", (e) => {
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      e.preventDefault();
      const next = this.#mode === "tree" ? "text" : "tree";
      this.#switch(next);
      this.#tabs.querySelector<HTMLElement>(`[data-ui-tab="${next}"]`)?.focus();
    });
    this.#problems = el("ul", { class: "ui-json__problems", hidden: true });
    this.#problems.setAttribute("aria-live", "polite");
    this.frame(el("div", { class: "ui-json__box" }, this.#tabs, this.#tree, this.#textBox));
    this.insertBefore(this.#problems, this.hintEl);
  }

  protected show(value: unknown): void {
    const doc = value === undefined ? {} : value;
    const text = JSON.stringify(doc);
    if (text === this.#shown) return;
    this.#shown = text;
    this.#doc = doc;
    if (!this.#tabs.querySelector("[aria-selected]")) this.#mode = this.#options.mode === "text" ? "text" : "tree";
    // Typed text that means the same is left as typed.
    if (this.#parse(this.#text.value) !== text) this.#text.value = JSON.stringify(doc, null, 2);
    this.#paint();
  }

  #parse(text: string): string | null {
    try {
      return JSON.stringify(JSON.parse(text));
    } catch {
      return null;
    }
  }

  protected lock(locked: boolean): void {
    this.#locked = locked;
    this.#text.readOnly = locked;
    this.#paint();
  }

  #switch(mode: "tree" | "text"): void {
    this.#mode = mode;
    if (mode === "text" && this.#parse(this.#text.value) !== JSON.stringify(this.#doc)) this.#text.value = JSON.stringify(this.#doc, null, 2);
    this.#paint();
  }

  /** A change from the tree: the new document, then where to put the focus. */
  #set(doc: unknown, focus?: string): void {
    this.#doc = doc;
    this.#shown = JSON.stringify(doc);
    this.#text.value = JSON.stringify(doc, null, 2);
    this.commit(doc);
    this.#paint();
    if (focus) this.#tree.querySelector<HTMLElement>(focus)?.focus();
  }

  #typed(): void {
    const at = jsonErrorAt(this.#text.value);
    this.#where.hidden = !at;
    this.#text.setAttribute("aria-invalid", String(!!at));
    if (at) {
      this.#where.textContent = t(this.locale, "ui.json.notJson", at);
      return;
    }
    const doc = JSON.parse(this.#text.value) as unknown;
    this.#doc = doc;
    this.#shown = JSON.stringify(doc);
    this.commit(doc);
    this.#check();
  }

  #format(): void {
    if (jsonErrorAt(this.#text.value) || this.#locked) return;
    this.#text.value = JSON.stringify(JSON.parse(this.#text.value), null, 2);
  }

  /** Problems against `x-ui-options.schema`, listed by place. */
  #check(): UiError[] {
    const schema = this.#options.schema;
    const errors = schema ? validate(schema, this.#doc) : [];
    this.#problems.hidden = !errors.length;
    this.#problems.replaceChildren(...errors.map((e) => el("li", {}, `${e.path || "/"}: ${errorText(this.locale, e)}`)));
    return errors;
  }

  #paint(): void {
    if (!this.#tree) return;
    for (const b of this.#tabs.querySelectorAll<HTMLElement>("[role=tab]")) {
      const on = b.dataset["uiTab"] === this.#mode;
      b.setAttribute("aria-selected", String(on));
      b.tabIndex = on ? 0 : -1;
    }
    this.#tree.hidden = this.#mode !== "tree";
    this.#textBox.hidden = this.#mode !== "text";
    const errors = this.#check();
    const bad = new Set(errors.map((e) => e.path));
    const focused = (document.activeElement as HTMLElement | null)?.closest<HTMLElement>("[data-ui-pointer]");
    const keep = focused && this.#tree.contains(document.activeElement) ? `[data-ui-pointer="${CSS.escape(focused.dataset["uiPointer"]!)}"] [data-ui-part="${(document.activeElement as HTMLElement).dataset["uiPart"]}"]` : null;
    if (this.#mode === "tree") {
      this.#tree.replaceChildren(el("ul", { class: "ui-json__list" }, this.#row("", undefined, this.#doc, bad)));
      if (keep) this.#tree.querySelector<HTMLElement>(keep)?.focus();
    }
  }

  /** One row (a member, an item or the top) and, open, its children. */
  #row(pointer: string, name: string | number | undefined, value: unknown, bad: Set<string>): HTMLElement {
    const label = (key: string, params: Record<string, unknown> = {}): string => t(this.locale, `ui.json.${key}`, params);
    const kind = kindOf(value);
    const place = pointer || "/";
    const row = el("div", { class: "ui-json__row" });
    const li = el("li", { class: "ui-json__item", "data-ui-pointer": pointer }, row);
    if (bad.has(pointer)) li.dataset["uiBad"] = "";
    const container = kind === "object" || kind === "array";
    const open = container && !this.#closed.has(pointer);
    const part = (n: HTMLElement, p: string): HTMLElement => ((n.dataset["uiPart"] = p), n);
    if (container) {
      const toggle = part(el("button", { class: "ui-json__toggle", type: "button" }, open ? "▾" : "▸"), "toggle");
      toggle.setAttribute("aria-expanded", String(open));
      toggle.setAttribute("aria-label", label(open ? "close" : "open", { place }));
      toggle.addEventListener("click", () => {
        if (open) this.#closed.add(pointer);
        else this.#closed.delete(pointer);
        this.#paint();
        this.#tree.querySelector<HTMLElement>(`[data-ui-pointer="${CSS.escape(pointer)}"] > .ui-json__row [data-ui-part="toggle"]`)?.focus();
      });
      row.append(toggle);
    } else row.append(el("span", { class: "ui-json__spacer" }));
    const parentPointer = pointer.slice(0, pointer.lastIndexOf("/"));
    if (typeof name === "string") {
      const key = part(el("input", { class: "ui-control ui-json__key", type: "text", value: name, readOnly: this.#locked }), "key");
      key.setAttribute("aria-label", label("name", { place }));
      key.addEventListener("change", () => {
        const next = rename(this.#doc, pointer, (key as HTMLInputElement).value);
        if (next === null) {
          (key as HTMLInputElement).value = name;
          key.setAttribute("aria-invalid", "true");
          return;
        }
        const moved = `${parentPointer}/${(key as HTMLInputElement).value.replace(/~/g, "~0").replace(/\//g, "~1")}`;
        this.#set(next, `[data-ui-pointer="${CSS.escape(moved)}"] [data-ui-part="key"]`);
      });
      row.append(key);
    } else if (typeof name === "number") row.append(el("span", { class: "ui-json__index" }, String(name)));
    const kindSelect = part(el("select", { class: "ui-control ui-json__kind", disabled: this.#locked }), "kind") as HTMLSelectElement;
    kindSelect.setAttribute("aria-label", label("kind", { place }));
    for (const k of KINDS) kindSelect.append(el("option", { value: k, selected: k === kind }, label(`kind.${k}`)));
    kindSelect.addEventListener("change", () => this.#set(put(this.#doc, pointer, convert(value, kindSelect.value as UiJsonKind)), `[data-ui-pointer="${CSS.escape(pointer)}"] [data-ui-part="kind"]`));
    row.append(kindSelect);
    if (kind === "string" || kind === "number") {
      const input = part(el("input", { class: "ui-control ui-json__value", type: kind === "number" ? "number" : "text", value: String(value), readOnly: this.#locked }), "value") as HTMLInputElement;
      if (kind === "number") input.step = "any";
      input.setAttribute("aria-label", label("value", { place }));
      if (bad.has(pointer)) input.setAttribute("aria-invalid", "true");
      input.addEventListener("change", () => {
        const v = kind === "number" ? Number(input.value) : input.value;
        if (kind === "number" && (input.value === "" || !Number.isFinite(v))) return void input.setAttribute("aria-invalid", "true");
        this.#set(put(this.#doc, pointer, v));
      });
      row.append(input);
    } else if (kind === "boolean") {
      const box = part(el("input", { class: "ui-choice__input ui-json__bool", type: "checkbox", checked: value === true, disabled: this.#locked }), "value") as HTMLInputElement;
      box.setAttribute("aria-label", label("value", { place }));
      box.addEventListener("change", () => this.#set(put(this.#doc, pointer, box.checked), `[data-ui-pointer="${CSS.escape(pointer)}"] [data-ui-part="value"]`));
      row.append(box);
    } else if (container) {
      row.append(el("span", { class: "ui-json__count" }, label(kind === "array" ? "items" : "members", { n: Object.keys(value as object).length })));
    }
    if (!this.#locked) {
      const button = (key: string, text: string, run: () => void): HTMLButtonElement => {
        const b = part(el("button", { class: "ui-button ui-json__action", type: "button", "data-ui-size": "small" }, text), key) as HTMLButtonElement;
        b.setAttribute("aria-label", label(key, { place }));
        b.addEventListener("click", run);
        return b;
      };
      const actions = el("span", { class: "ui-json__actions" });
      if (container)
        actions.append(
          button("add", "+", () => {
            this.#closed.delete(pointer);
            const r = add(this.#doc, pointer);
            this.#set(r.doc, `[data-ui-pointer="${CSS.escape(r.added)}"] [data-ui-part="${kind === "array" ? "value" : "key"}"]`);
          }),
        );
      if (typeof name === "number") {
        actions.append(
          button("up", "↑", () => {
            const next = shift(this.#doc, pointer, -1);
            if (next !== null) this.#set(next, `[data-ui-pointer="${CSS.escape(`${parentPointer}/${name - 1}`)}"] [data-ui-part="up"]`);
          }),
          button("down", "↓", () => {
            const next = shift(this.#doc, pointer, 1);
            if (next !== null) this.#set(next, `[data-ui-pointer="${CSS.escape(`${parentPointer}/${name + 1}`)}"] [data-ui-part="down"]`);
          }),
        );
      }
      if (pointer)
        actions.append(
          button("remove", "×", () => {
            this.#set(remove(this.#doc, pointer));
            this.#tree.querySelector<HTMLElement>(`[data-ui-pointer="${CSS.escape(parentPointer)}"] [data-ui-part="add"]`)?.focus();
          }),
        );
      row.append(actions);
    }
    if (open) {
      const entries: [string | number, unknown][] = Array.isArray(value) ? value.map((v, i) => [i, v]) : Object.entries(value as Record<string, unknown>);
      const ul = el("ul", { class: "ui-json__list" }, ...entries.map(([k, v]) => this.#row(`${pointer}/${String(k).replace(/~/g, "~0").replace(/\//g, "~1")}`, k, v, bad)));
      ul.setAttribute("role", "group");
      li.append(ul);
    }
    return li;
  }
}

if (!customElements.get("ui-json")) customElements.define("ui-json", UiJson);
