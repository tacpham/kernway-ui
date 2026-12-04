/**
 * <ui-playground>: type a schema, see the screen (components.md 10.3). A JSON editor and, beside it
 * (in a ui-split; stacked when narrow), the form the schema makes and the value it holds. While
 * typing, the text is re-read after a short pause: a JSON syntax error is shown with its line and
 * column; otherwise the schema goes through the meta-validator (`checkSchema`, the one the lint and
 * the server use) and its problems are listed, each a button that selects the place it names in the
 * text. The form shows the last schema that parsed. Tab indents. `schema` sets the text (an object or
 * JSON), `registry` the app's named rules (also checked by name), `samples` a list to start from.
 * `ui-change` tells `{ schema, problems }` after each read.
 */
import { el } from "../../dom/field-element.ts";
import { localeOf, localize, t } from "../../dom/i18n.ts";
import { checkSchema, type UiSchemaProblem } from "../../schema/check.ts";
import type { UiRegistry, UiSchema } from "../../schema/types.ts";
import { UiFormElement } from "../form/ui-form.ts";
import { UiSplit } from "../split/ui-split.ts";
import { lineColumn, placeOf, placesOf, syntaxPlace } from "./json-places.ts";

export interface UiPlaygroundSample {
  name: string;
  schema: UiSchema;
}

const WAIT_MS = 300;

export class UiPlayground extends HTMLElement {
  #editor: HTMLTextAreaElement | null = null;
  #report!: HTMLElement;
  #form!: UiFormElement;
  #value!: HTMLElement;
  #samples!: HTMLSelectElement;
  #text = "{\n  \"type\": \"object\",\n  \"properties\": {}\n}";
  #registry: UiRegistry | undefined;
  #list: UiPlaygroundSample[] = [];
  #timer = 0;
  #problems: UiSchemaProblem[] = [];

  get schema(): string {
    return this.#editor?.value ?? this.#text;
  }
  set schema(s: string | UiSchema) {
    this.#text = typeof s === "string" ? s : JSON.stringify(s, null, 2);
    if (this.#editor) {
      this.#editor.value = this.#text;
      this.#read();
    }
  }

  get registry(): UiRegistry | undefined {
    return this.#registry;
  }
  set registry(r: UiRegistry | undefined) {
    this.#registry = r;
    if (this.#editor) {
      if (r) this.#form.registry = r;
      this.#read();
    }
  }

  get samples(): UiPlaygroundSample[] {
    return this.#list;
  }
  set samples(list: UiPlaygroundSample[]) {
    this.#list = [...list];
    if (this.#editor) this.#fillSamples();
  }

  /** The meta-validate problems of the last read (a syntax error is one with code "json"). */
  get problems(): UiSchemaProblem[] {
    return this.#problems;
  }

  connectedCallback(): void {
    if (this.#editor) return;
    const locale = localeOf(this);
    this.classList.add("ui-playground");
    const id = `ui-playground-${Math.random().toString(36).slice(2, 8)}`;
    this.#editor = el("textarea", { class: "ui-control ui-playground__editor", id: `${id}-text`, spellcheck: false, autocomplete: "off", wrap: "off" });
    this.#editor.setAttribute("autocapitalize", "off");
    this.#editor.value = this.#text;
    const head = localize(el("label", { class: "ui-playground__title", htmlFor: this.#editor.id }), "ui.playground.schema", null, this);
    this.#samples = el("select", { class: "ui-control ui-playground__samples" });
    localize(this.#samples, "ui.playground.samples", "aria-label", this);
    this.#samples.addEventListener("change", () => {
      const s = this.#list[Number(this.#samples.value)];
      if (s) this.schema = s.schema;
    });
    const format = localize(el("button", { class: "ui-button", type: "button", "data-ui-size": "small" }), "ui.playground.format", null, this);
    format.addEventListener("click", () => {
      try {
        this.schema = JSON.parse(this.#editor!.value) as UiSchema;
      } catch {
        this.#read();
      }
    });
    this.#report = el("div", { class: "ui-playground__report", id: `${id}-report` });
    this.#report.setAttribute("role", "status");
    this.#editor.setAttribute("aria-describedby", this.#report.id);
    this.#editor.addEventListener("input", () => {
      clearTimeout(this.#timer);
      this.#timer = window.setTimeout(() => this.#read(), WAIT_MS);
    });
    this.#editor.addEventListener("keydown", (e) => this.#key(e));
    const source = el("section", { class: "ui-playground__source" }, el("div", { class: "ui-playground__bar" }, head, this.#samples, format), this.#editor, this.#report);
    this.#form = new UiFormElement();
    if (this.#registry) this.#form.registry = this.#registry;
    this.#value = el("pre", { class: "ui-playground__value" });
    this.#form.addEventListener("ui-change", () => this.#showValue());
    const preview = el(
      "section",
      { class: "ui-playground__preview" },
      localize(el("h3", { class: "ui-playground__title" }), "ui.playground.preview", null, this),
      this.#form,
      localize(el("h3", { class: "ui-playground__title" }), "ui.playground.value", null, this),
      this.#value,
    );
    localize(source, "ui.playground.schema", "aria-label", this);
    localize(preview, "ui.playground.preview", "aria-label", this);
    const split = new UiSplit();
    split.className = "ui-playground__split";
    split.append(source, preview);
    split.setAttribute("label", t(locale, "ui.playground.schema"));
    split.setAttribute("at", "45");
    split.setAttribute("min", "25");
    split.setAttribute("max", "75");
    this.append(split);
    this.#fillSamples();
    this.#read();
  }

  disconnectedCallback(): void {
    clearTimeout(this.#timer);
  }

  #fillSamples(): void {
    this.#samples.hidden = this.#list.length === 0;
    this.#samples.replaceChildren(
      el("option", { value: "", disabled: true, selected: true }, t(localeOf(this), "ui.playground.samples")),
      ...this.#list.map((s, i) => el("option", { value: String(i) }, s.name)),
    );
  }

  /** Tab / Shift+Tab indent and outdent the lines; Escape leaves the editor (no keyboard trap). */
  #key(e: KeyboardEvent): void {
    const ed = this.#editor!;
    if (e.key === "Escape") {
      ed.blur();
      return;
    }
    if (e.key !== "Tab" || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    const { selectionStart: a, selectionEnd: b, value } = ed;
    const from = value.lastIndexOf("\n", a - 1) + 1;
    if (!e.shiftKey && a === b) {
      ed.setRangeText("  ", a, b, "end");
    } else {
      const lines = value.slice(from, b).split("\n");
      const changed = lines.map((l) => (e.shiftKey ? l.replace(/^ {1,2}/, "") : `  ${l}`)).join("\n");
      ed.setRangeText(changed, from, b, "select");
    }
    ed.dispatchEvent(new Event("input"));
  }

  #read(): void {
    clearTimeout(this.#timer);
    const locale = localeOf(this);
    const text = this.#editor!.value;
    let schema: unknown;
    try {
      schema = JSON.parse(text);
    } catch (err) {
      const at = syntaxPlace(text, err);
      const where = at === null ? "" : t(locale, "ui.playground.at", lineColumn(text, at));
      const reason = err instanceof Error ? err.message.replace(/\s*\(line \d+ column \d+\)|\s*at position \d+/g, "") : String(err);
      this.#problems = [{ path: "", code: "json", message: reason }];
      this.#report.replaceChildren(el("p", { class: "ui-playground__error" }, `${t(locale, "ui.playground.syntax")}${where}: ${reason}`));
      if (at !== null) this.#report.append(this.#jump(at, t(locale, "ui.playground.show")));
      this.#editor!.setAttribute("aria-invalid", "true");
      this.#tell(null);
      return;
    }
    this.#problems = checkSchema(schema, this.#registry ? { registry: this.#registry } : {});
    this.#editor!.setAttribute("aria-invalid", String(this.#problems.length > 0));
    if (!this.#problems.length) {
      this.#report.replaceChildren(localize(el("p", { class: "ui-playground__ok" }), "ui.playground.ok", null, this));
    } else {
      const places = placesOf(text);
      this.#report.replaceChildren(
        el("p", { class: "ui-playground__error" }, t(locale, "ui.playground.problems", { n: this.#problems.length })),
        el(
          "ul",
          { class: "ui-playground__problems" },
          ...this.#problems.map((p) => {
            const at = placeOf(places, p.path);
            const { line } = lineColumn(text, at);
            return el("li", {}, this.#jump(at, `${t(locale, "ui.playground.line", { line })} · ${p.path || "/"}`), ` ${p.message} `, el("code", {}, p.code));
          }),
        ),
      );
    }
    if (schema && typeof schema === "object" && !Array.isArray(schema)) {
      // What was typed into the form stays across edits of the schema; a new form starts from its defaults.
      const before = this.#form.value as Record<string, unknown> | undefined;
      this.#form.schema = schema as UiSchema;
      if (before && typeof before === "object" && Object.keys(before).length) this.#form.value = before;
      this.#showValue();
    }
    this.#tell(schema as UiSchema);
  }

  /** A button that selects the text at `at` (to the end of that line) and scrolls it into view. */
  #jump(at: number, label: string): HTMLButtonElement {
    const b = el("button", { class: "ui-playground__jump", type: "button" }, label);
    b.addEventListener("click", () => {
      const ed = this.#editor!;
      const end = ed.value.indexOf("\n", at);
      ed.focus();
      ed.setSelectionRange(at, end < 0 ? ed.value.length : end);
      const { line } = lineColumn(ed.value, at);
      const lineHeight = parseFloat(getComputedStyle(ed).lineHeight) || 20;
      ed.scrollTop = Math.max(0, (line - 3) * lineHeight);
    });
    return b;
  }

  #showValue(): void {
    this.#value.textContent = JSON.stringify(this.#form.value ?? {}, null, 2);
  }

  #tell(schema: UiSchema | null): void {
    this.dispatchEvent(new CustomEvent("ui-change", { detail: { schema, problems: this.#problems }, bubbles: true }));
  }
}

if (!customElements.get("ui-playground")) customElements.define("ui-playground", UiPlayground);
