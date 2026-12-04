/**
 * <ui-designer> (components.md 18): build a form by picking fields, get plain JSON schema.
 * - Kinds of field on the left (designer-model KINDS): a click adds one after the selected field.
 * - The fields in the middle, in order: select one to edit it; drag its handle, or focus the handle
 *   and use Up/Down, to move it; Duplicate, Delete.
 * - The selected field's settings on the right: title, key (follows the title until edited), kind,
 *   help text, required, limits (length, value or count, by kind), options (value and label), and
 *   "show only when" another field has a value.
 * - Below: the form as people will see it (a real ui-form), and the schema as JSON with Copy. Problems
 *   (bad or repeated keys, a choice with no options, min over max, a condition on a missing field)
 *   and the meta-validator's (`checkSchema`) are listed.
 * - `schema` sets the form to edit (keywords the designer does not edit are kept) and reads the one
 *   made; each change fires `ui-schema-change` { schema, problems }.
 * Narrow boxes stack the parts; nothing needs a drag.
 */
import { el, uid } from "../../dom/field-element.ts";
import { sortable } from "../../dom/drag.ts";
import { localeOf, localize, t } from "../../dom/i18n.ts";
import { checkSchema } from "../../schema/check.ts";
import type { UiSchema } from "../../schema/types.ts";
import { UiFormElement } from "../form/ui-form.ts";
import { fromSchema, keyFrom, KINDS, kindOf, newField, problems, toSchema, type UiDesign, type UiDesignField } from "./designer-model.ts";

const LIMIT_WORDS = { text: "length", number: "value", items: "count" } as const;

export class UiDesigner extends HTMLElement {
  static readonly observedAttributes = ["lang"];
  #design: UiDesign = { fields: [] };
  #selected = -1;
  /** Keys typed by hand (no longer following the title). */
  #ownKeys = new WeakSet<UiDesignField>();
  #built = false;
  #palette!: HTMLElement;
  #list!: HTMLOListElement;
  #props!: HTMLElement;
  #formTitle!: HTMLInputElement;
  #preview!: UiFormElement;
  #json!: HTMLElement;
  #report!: HTMLElement;
  #live!: HTMLElement;
  readonly #id = uid("ui-designer");

  /** The schema made (set it to open one). */
  get schema(): UiSchema {
    return toSchema(this.#design);
  }
  set schema(s: UiSchema | null) {
    this.#design = s ? fromSchema(structuredClone(s)) : { fields: [] };
    this.#selected = this.#design.fields.length ? 0 : -1;
    if (this.#built) this.#all();
  }

  connectedCallback(): void {
    if (!this.#built) this.#build();
  }

  attributeChangedCallback(): void {
    // Another language: every text is drawn again.
    if (this.#built) this.#build();
  }

  #build(): void {
    this.#built = true;
    const locale = localeOf(this);
    this.classList.add("ui-designer");
    this.setAttribute("role", "region");
    localize(this, "ui.designer.label", "aria-label", this);
    this.#palette = el("div", { class: "ui-designer__palette" });
    this.#palette.setAttribute("role", "group");
    this.#palette.setAttribute("aria-labelledby", `${this.#id}-palette`);
    for (const k of KINDS) {
      const b = localize(el("button", { type: "button", class: "ui-button", "data-ui-quiet": "", "data-ui-kind": k.kind }), `ui.designer.kind.${k.kind}`, null, this);
      b.addEventListener("click", () => this.#add(k.kind));
      this.#palette.append(b);
    }
    this.#formTitle = el("input", { class: "ui-control", id: `${this.#id}-title` });
    this.#formTitle.addEventListener("input", () => {
      if (this.#formTitle.value) this.#design.title = this.#formTitle.value;
      else delete this.#design.title;
      this.#commit();
    });
    this.#list = el("ol", { class: "ui-designer__fields" });
    this.#list.setAttribute("aria-labelledby", `${this.#id}-fields`);
    this.#list.addEventListener("click", (e) => this.#listClick(e));
    this.#list.addEventListener("keydown", (e) => this.#listKey(e));
    sortable(this.#list, { item: ".ui-designer__field", handle: ".ui-designer__handle", onDrop: (from, to) => this.#move(from, to) });
    this.#props = el("div", { class: "ui-designer__props" });
    this.#preview = new UiFormElement();
    this.#preview.setAttribute("lang", this.getAttribute("lang") ?? "");
    this.#json = el("pre", { class: "ui-designer__json", tabIndex: 0 });
    localize(this.#json, "ui.designer.json", "aria-label", this);
    const copy = localize(el("button", { type: "button", class: "ui-button" }), "ui.designer.copy", null, this);
    copy.addEventListener("click", () => {
      void navigator.clipboard?.writeText(JSON.stringify(this.schema, null, 2)).then(
        () => (this.#live.textContent = t(locale, "ui.designer.copied")),
        () => undefined,
      );
    });
    this.#report = el("ul", { class: "ui-designer__problems" });
    this.#live = el("p", { class: "ui-visually-hidden" });
    this.#live.setAttribute("aria-live", "polite");
    const heading = (id: string, key: string): HTMLElement => el("h3", { class: "ui-designer__heading", id: `${this.#id}-${id}` }, t(locale, key));
    this.replaceChildren(
      el("section", { class: "ui-designer__part ui-designer__add" }, heading("palette", "ui.designer.add"), this.#palette),
      el(
        "section",
        { class: "ui-designer__part ui-designer__form" },
        localize(el("label", { class: "ui-designer__row", htmlFor: this.#formTitle.id }), "ui.designer.formTitle", null, this),
        this.#formTitle,
        heading("fields", "ui.designer.fields"),
        this.#list,
      ),
      el("section", { class: "ui-designer__part ui-designer__settings" }, heading("settings", "ui.designer.settings"), this.#props),
      el("section", { class: "ui-designer__part ui-designer__preview" }, heading("preview", "ui.designer.preview"), this.#preview),
      el("section", { class: "ui-designer__part ui-designer__output" }, heading("schema", "ui.designer.schema"), copy, this.#report, this.#json),
      this.#live,
    );
    this.#all();
  }

  #all(): void {
    this.#formTitle.value = this.#design.title ?? "";
    this.#drawList();
    this.#drawProps();
    this.#output();
  }

  get #field(): UiDesignField | undefined {
    return this.#design.fields[this.#selected];
  }

  #name(f: UiDesignField): string {
    return f.title || f.key;
  }

  #drawList(focus?: { index: number; part: string }): void {
    const locale = localeOf(this);
    const items = this.#design.fields.map((f, i) => {
      const pick = el("button", { type: "button", class: "ui-designer__pick", "data-ui-index": String(i), ariaPressed: String(i === this.#selected) }, el("span", { class: "ui-designer__name" }, this.#name(f) + (f.required ? " *" : "")), el("span", { class: "ui-designer__kind" }, kindOf(f.kind) ? t(locale, `ui.designer.kind.${f.kind}`) : t(locale, "ui.designer.kind.custom")));
      const tool = (part: string, text: string, label: string): HTMLButtonElement => {
        const b = el("button", { type: "button", class: `ui-button ui-designer__${part}`, "data-ui-quiet": "", "data-ui-index": String(i), "data-ui-part": part }, text);
        b.setAttribute("aria-label", t(locale, label, { name: this.#name(f) }));
        return b;
      };
      const handle = tool("handle", "⠿", "ui.designer.move");
      handle.setAttribute("aria-keyshortcuts", "ArrowUp ArrowDown");
      return el("li", { class: "ui-designer__field" }, handle, pick, tool("copy", "⧉", "ui.designer.duplicate"), tool("remove", "×", "ui.designer.remove"));
    });
    this.#list.replaceChildren(...items);
    if (!items.length) this.#list.append(localize(el("li", { class: "ui-designer__empty" }), "ui.designer.empty", null, this));
    if (focus) this.#list.querySelector<HTMLElement>(`[data-ui-index="${focus.index}"].ui-designer__${focus.part}`)?.focus();
  }

  #select(i: number): void {
    this.#selected = i;
    this.#drawList();
    this.#drawProps();
  }

  #add(kind: string): void {
    const locale = localeOf(this);
    const f = newField(kind, t(locale, `ui.designer.kind.${kind}`), this.#design.fields.map((x) => x.key));
    const at = this.#selected < 0 ? this.#design.fields.length : this.#selected + 1;
    this.#design.fields.splice(at, 0, f);
    this.#selected = at;
    this.#drawList();
    this.#drawProps();
    this.#commit();
    this.#props.querySelector<HTMLInputElement>("input")?.select();
    this.#props.querySelector<HTMLInputElement>("input")?.focus();
    this.#live.textContent = t(locale, "ui.designer.added", { name: this.#name(f) });
  }

  #move(from: number, to: number): void {
    const list = this.#design.fields;
    const sel = list[this.#selected];
    const [f] = list.splice(from, 1);
    list.splice(to, 0, f!);
    this.#selected = sel ? list.indexOf(sel) : -1;
    this.#drawList({ index: to, part: "handle" });
    this.#commit();
    this.#live.textContent = t(localeOf(this), "ui.designer.moved", { name: this.#name(f!), n: to + 1, count: list.length });
  }

  #listClick(e: Event): void {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button[data-ui-index]");
    if (!b) return;
    const i = Number(b.dataset["uiIndex"]);
    const part = b.dataset["uiPart"];
    const locale = localeOf(this);
    if (!part) return this.#select(i);
    if (part === "copy") {
      const f = structuredClone(this.#design.fields[i]!);
      f.key = keyFrom(f.title || f.key, this.#design.fields.map((x) => x.key));
      this.#design.fields.splice(i + 1, 0, f);
      this.#selected = i + 1;
      this.#drawList({ index: i + 1, part: "copy" });
      this.#drawProps();
      this.#commit();
    } else if (part === "remove") {
      const [gone] = this.#design.fields.splice(i, 1);
      this.#selected = Math.min(this.#selected, this.#design.fields.length - 1);
      const n = this.#design.fields.length;
      this.#drawList(n ? { index: Math.min(i, n - 1), part: "remove" } : undefined);
      if (!n) this.#palette.querySelector<HTMLElement>("button")?.focus();
      this.#drawProps();
      this.#commit();
      this.#live.textContent = t(locale, "ui.designer.removed", { name: this.#name(gone!) });
    }
  }

  #listKey(e: KeyboardEvent): void {
    const handle = (e.target as HTMLElement).closest<HTMLElement>(".ui-designer__handle");
    if (!handle || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return;
    e.preventDefault();
    const i = Number(handle.dataset["uiIndex"]);
    const to = i + (e.key === "ArrowUp" ? -1 : 1);
    if (to < 0 || to >= this.#design.fields.length) return;
    this.#move(i, to);
  }

  /** The settings of the selected field. */
  #drawProps(): void {
    const locale = localeOf(this);
    const f = this.#field;
    if (!f) return void this.#props.replaceChildren(localize(el("p", { class: "ui-designer__hint" }), "ui.designer.noneSelected", null, this));
    const k = kindOf(f.kind);
    const id = (name: string): string => `${this.#id}-p-${name}`;
    const row = (name: string, label: string, control: HTMLElement): HTMLElement => {
      control.id = id(name);
      return el("div", { class: "ui-designer__row" }, el("label", { htmlFor: id(name) }, t(locale, label)), control);
    };
    const input = (value: string, on: (v: string) => void, type = "text"): HTMLInputElement => {
      const i = el("input", { class: "ui-control", type, value });
      i.addEventListener("input", () => on(i.value));
      return i;
    };
    const parts: HTMLElement[] = [];
    const key = input(f.key, (v) => {
      const old = f.key;
      f.key = v.trim();
      this.#ownKeys.add(f);
      this.#rekey(old, f.key);
      this.#changed();
    });
    key.spellcheck = false;
    parts.push(
      row("title", "ui.designer.title", input(f.title, (v) => {
        f.title = v;
        if (!this.#ownKeys.has(f)) {
          const old = f.key;
          f.key = keyFrom(v || "field", this.#design.fields.filter((x) => x !== f).map((x) => x.key));
          key.value = f.key;
          this.#rekey(old, f.key);
        }
        this.#changed();
      })),
      row("key", "ui.designer.key", key),
    );
    const kind = el("select", { class: "ui-control" });
    for (const x of KINDS) kind.append(localize(el("option", { value: x.kind, selected: x.kind === f.kind }), `ui.designer.kind.${x.kind}`, null, this));
    if (!k) kind.append(localize(el("option", { value: f.kind, selected: true }), "ui.designer.kind.custom", null, this));
    kind.addEventListener("change", () => {
      const next = kindOf(kind.value);
      f.kind = kind.value;
      // Settings that do not fit the new kind go.
      if (!next?.limits) {
        delete f.min;
        delete f.max;
      }
      if (next?.options && !f.options?.length) f.options = newField(kind.value, "x", []).options!;
      if (!next?.options) delete f.options;
      delete f.extra;
      this.#changed();
      this.#drawProps();
      this.#props.querySelector<HTMLElement>(`#${CSS.escape(id("kind"))}`)?.focus();
    });
    parts.push(row("kind", "ui.designer.kindLabel", kind));
    parts.push(row("help", "ui.designer.help", input(f.description ?? "", (v) => {
      if (v) f.description = v;
      else delete f.description;
      this.#changed();
    })));
    const req = el("input", { type: "checkbox", checked: !!f.required, id: id("required") });
    req.addEventListener("change", () => {
      if (req.checked) f.required = true;
      else delete f.required;
      this.#changed();
    });
    parts.push(el("div", { class: "ui-designer__row ui-designer__check" }, req, localize(el("label", { htmlFor: id("required") }), "ui.designer.required", null, this)));
    if (k?.limits) {
      const word = LIMIT_WORDS[k.limits];
      const num = (which: "min" | "max"): HTMLInputElement =>
        input(f[which] === undefined ? "" : String(f[which]), (v) => {
          const n = v === "" ? NaN : Number(v);
          if (Number.isFinite(n)) f[which] = n;
          else delete f[which];
          this.#changed();
        }, "number");
      parts.push(el("div", { class: "ui-designer__pair" }, row("min", `ui.designer.min.${word}`, num("min")), row("max", `ui.designer.max.${word}`, num("max"))));
    }
    if (k?.options) parts.push(this.#optionsEditor(f));
    // Show only when.
    const others = this.#design.fields.filter((x) => x !== f && x.key);
    if (others.length) {
      const which = el("select", { class: "ui-control" }, localize(el("option", { value: "" }), "ui.designer.always", null, this));
      for (const o of others) which.append(el("option", { value: o.key, selected: f.visibleWhen?.field === o.key }, this.#name(o)));
      const eq = input(f.visibleWhen ? String(f.visibleWhen.eq) : "", (v) => {
        if (f.visibleWhen) f.visibleWhen.eq = this.#typed(f.visibleWhen.field, v);
        this.#changed();
      });
      const eqRow = row("eq", "ui.designer.equals", eq);
      eqRow.hidden = !f.visibleWhen;
      which.addEventListener("change", () => {
        eqRow.hidden = !which.value;
        if (which.value) f.visibleWhen = { field: which.value, eq: this.#typed(which.value, eq.value) };
        else delete f.visibleWhen;
        this.#changed();
      });
      parts.push(row("when", "ui.designer.when", which), eqRow);
    }
    if (f.extra && Object.keys(f.extra).length) parts.push(el("p", { class: "ui-designer__hint" }, t(locale, "ui.designer.kept", { names: Object.keys(f.extra).join(", ") })));
    this.#props.replaceChildren(...parts);
  }

  /** A condition's value typed like the field it reads (booleans and numbers). */
  #typed(key: string, v: string): string | number | boolean {
    const k = kindOf(this.#design.fields.find((x) => x.key === key)?.kind ?? "")?.base.type;
    if (k === "boolean") return v === "true";
    if ((k === "number" || k === "integer") && v !== "" && Number.isFinite(Number(v))) return Number(v);
    return v;
  }

  #optionsEditor(f: UiDesignField): HTMLElement {
    const locale = localeOf(this);
    const box = el("fieldset", { class: "ui-designer__options" }, localize(el("legend", {}), "ui.designer.options", null, this));
    const draw = (focusRow?: number): void => {
      box.querySelectorAll(".ui-designer__option, .ui-designer__add-option").forEach((n) => n.remove());
      (f.options ?? []).forEach((o, i) => {
        const value = el("input", { class: "ui-control", value: o.value });
        value.setAttribute("aria-label", t(locale, "ui.designer.optionValue", { n: i + 1 }));
        value.addEventListener("input", () => {
          o.value = value.value;
          this.#changed();
        });
        const label = el("input", { class: "ui-control", value: o.label });
        label.setAttribute("aria-label", t(locale, "ui.designer.optionLabel", { n: i + 1 }));
        label.addEventListener("input", () => {
          o.label = label.value;
          this.#changed();
        });
        const remove = el("button", { type: "button", class: "ui-button", "data-ui-quiet": "" }, "×");
        remove.setAttribute("aria-label", t(locale, "ui.designer.removeOption", { n: i + 1 }));
        remove.addEventListener("click", () => {
          f.options!.splice(i, 1);
          this.#changed();
          draw(Math.min(i, f.options!.length - 1));
        });
        box.append(el("div", { class: "ui-designer__option" }, value, label, remove));
      });
      const add = localize(el("button", { type: "button", class: "ui-button ui-designer__add-option", "data-ui-quiet": "" }), "ui.designer.addOption", null, this);
      add.addEventListener("click", () => {
        const n = (f.options ??= []).length + 1;
        f.options.push({ value: `option${n}`, label: `Option ${n}` });
        this.#changed();
        draw(n - 1);
        box.querySelectorAll<HTMLInputElement>(".ui-designer__option input")[(n - 1) * 2]?.select();
      });
      box.append(add);
      if (focusRow !== undefined && focusRow >= 0) box.querySelectorAll<HTMLInputElement>(".ui-designer__option input")[focusRow * 2]?.focus();
      else if (focusRow !== undefined) add.focus();
    };
    draw();
    return box;
  }

  /** A key renamed: conditions that read it follow. */
  #rekey(old: string, now: string): void {
    for (const x of this.#design.fields) if (x.visibleWhen?.field === old) x.visibleWhen.field = now;
  }

  /** A setting changed: the list's names and the output follow. */
  #changed(): void {
    const focus = document.activeElement;
    this.#drawList();
    if (focus instanceof HTMLElement && this.contains(focus)) focus.focus();
    this.#commit();
  }

  #commit(): void {
    this.#output();
    this.dispatchEvent(new CustomEvent("ui-schema-change", { detail: { schema: this.schema, problems: this.#problems() }, bubbles: true }));
  }

  #problems(): string[] {
    const locale = localeOf(this);
    const own = problems(this.#design).map((p) => t(locale, `ui.designer.problem.${p.code}`, { key: p.key }));
    return [...own, ...(own.length ? [] : checkSchema(this.schema).map((p) => `${p.path || "/"}: ${p.message}`))];
  }

  #output(): void {
    const schema = this.schema;
    this.#json.textContent = JSON.stringify(schema, null, 2);
    const list = this.#problems();
    this.#report.replaceChildren(...list.map((p) => el("li", {}, p)));
    this.#report.setAttribute("role", list.length ? "alert" : "none");
    // The preview shows the last schema without problems.
    if (!list.length) this.#preview.schema = schema;
  }
}

if (!customElements.get("ui-designer")) customElements.define("ui-designer", UiDesigner);
