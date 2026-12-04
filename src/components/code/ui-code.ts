/**
 * <ui-code path="/query">: code in a field (components.md 14.3): `x-ui-options.language` (js, ts,
 * json, css, html, xml, sql, python; else plain) coloured as typed, line numbers in the margin, no
 * wrapping (it scrolls across). The text is a real textarea over the coloured copy, so typing,
 * selection, undo, spelling off and screen readers are the browser's own.
 *
 * Keys: Tab indents (the selected lines, or at the caret) and Shift + Tab outdents; Enter keeps the
 * line's indent. So that Tab never traps the keyboard, Escape then Tab leaves the field (said in
 * the field's hint). `x-ui-options.indent` sets the indent (default 2 spaces).
 */
import { el, UiFieldElement } from "../../dom/field-element.ts";
import { t } from "../../dom/i18n.ts";
import { tokenize } from "./highlight.ts";

interface UiCodeOptions {
  language?: string;
  indent?: number;
}

export class UiCode extends UiFieldElement {
  protected area!: HTMLTextAreaElement;
  #view!: HTMLElement;
  #gutter!: HTMLElement;
  #leave = false;

  protected get control(): HTMLElement {
    return this.area;
  }

  get #options(): UiCodeOptions {
    return (this.field?.schema?.["x-ui-options"] ?? {}) as UiCodeOptions;
  }

  protected build(): void {
    this.area = el("textarea", { class: "ui-code__input", id: `${this.id_}-input`, spellcheck: false, wrap: "off" });
    this.area.setAttribute("autocapitalize", "off");
    this.area.setAttribute("autocomplete", "off");
    this.area.setAttribute("aria-describedby", `${this.id_}-keys`);
    (this.labelEl as HTMLLabelElement).htmlFor = this.area.id;
    this.#view = el("pre", { class: "ui-code__view" });
    this.#view.setAttribute("aria-hidden", "true");
    this.#gutter = el("div", { class: "ui-code__gutter" });
    this.#gutter.setAttribute("aria-hidden", "true");
    const keys = el("p", { class: "ui-visually-hidden", id: `${this.id_}-keys` }, t(this.locale, "ui.code.keys"));
    const stack = el("div", { class: "ui-code__stack" }, this.#view, this.area);
    const box = el("div", { class: "ui-code__box" }, this.#gutter, stack);
    this.area.addEventListener("input", () => {
      this.commit(this.area.value || undefined);
      this.#paint();
    });
    this.area.addEventListener("keydown", (e) => this.#key(e));
    this.frame(box);
    this.append(keys);
  }

  #paint(): void {
    const text = this.area.value;
    const lines = text.split("\n");
    this.#view.replaceChildren(
      ...tokenize(text, this.#options.language ?? "text").map((tk) => (tk.kind === "text" ? tk.text : el("span", { class: `ui-code__t ui-code__t--${tk.kind}` }, tk.text))),
      // A last empty line still takes a line's height.
      "\n",
    );
    if (this.#gutter.childElementCount !== lines.length) this.#gutter.replaceChildren(...lines.map((_, i) => el("span", {}, String(i + 1))));
    this.area.rows = Math.max(3, lines.length);
    this.area.style.setProperty("--_cols", String(Math.max(20, ...lines.map((l) => l.length)) + 2));
  }

  /** Replaces [start, end) with `text` through the editing commands (so Undo works), then selects [s, e). */
  #replace(start: number, end: number, text: string, s: number, e: number): void {
    this.area.setSelectionRange(start, end);
    if (!document.execCommand("insertText", false, text)) this.area.setRangeText(text, start, end, "end");
    this.area.setSelectionRange(s, e);
    this.commit(this.area.value || undefined);
    this.#paint();
  }

  #key(e: KeyboardEvent): void {
    if (this.area.readOnly) return;
    if (e.key === "Escape") {
      this.#leave = true;
      return;
    }
    if (e.key === "Tab" && this.#leave) {
      this.#leave = false;
      return;
    }
    this.#leave = false;
    const unit = " ".repeat(Math.max(1, Math.min(8, this.#options.indent ?? 2)));
    const v = this.area.value;
    const { selectionStart: s, selectionEnd: en } = this.area;
    if (e.key === "Tab" && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      const from = v.lastIndexOf("\n", s - 1) + 1;
      if (s === en && !e.shiftKey) return this.#replace(s, s, unit, s + unit.length, s + unit.length);
      const stop = v.indexOf("\n", en - (en > s && v[en - 1] === "\n" ? 1 : 0));
      const to = stop < 0 ? v.length : stop;
      const lines = v.slice(from, to).split("\n");
      const out = lines.map((l) => (e.shiftKey ? l.replace(new RegExp(`^ {1,${unit.length}}`), "") : unit + l)).join("\n");
      const firstShift = e.shiftKey ? -(lines[0]!.length - lines[0]!.replace(new RegExp(`^ {1,${unit.length}}`), "").length) : unit.length;
      return this.#replace(from, to, out, s === en ? Math.max(from, s + firstShift) : from, s === en ? Math.max(from, s + firstShift) : from + out.length);
    }
    if (e.key === "Enter" && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const from = v.lastIndexOf("\n", s - 1) + 1;
      const indent = /^[ \t]*/.exec(v.slice(from, s))![0];
      const opens = /[{[(:]\s*$/.test(v.slice(from, s));
      const add = `\n${indent}${opens ? unit : ""}`;
      e.preventDefault();
      this.#replace(s, en, add, s + add.length, s + add.length);
    }
  }

  protected show(value: unknown): void {
    const text = typeof value === "string" ? value : value === undefined || value === null ? "" : JSON.stringify(value, null, 2);
    if (this.area.value !== text) this.area.value = text;
    this.dataset["uiLanguage"] = this.#options.language ?? "text";
    this.#paint();
  }

  protected lock(locked: boolean): void {
    this.area.readOnly = locked;
  }
}

if (!customElements.get("ui-code")) customElements.define("ui-code", UiCode);
