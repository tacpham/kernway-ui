/**
 * <ui-markdown path="/description">: Markdown text with its preview (components.md 14.2). The value is
 * the Markdown itself. On a wide container the text and the preview sit side by side; on a narrow
 * one, Write and Preview tabs. A small toolbar (bold, italic, heading, lists, quote, code, link) edits
 * the text around the selection; Ctrl/Cmd + B, I, K too. Read only shows the preview alone. The
 * preview is `markdownToHtml`: the rich-text allowlist, raw HTML shown as text.
 */
import { el, UiFieldElement } from "../../dom/field-element.ts";
import { t } from "../../dom/i18n.ts";
import { link, prefixLines, wrap, type UiTextEdit } from "./edit.ts";
import { markdownToHtml } from "./markdown.ts";

export class UiMarkdown extends UiFieldElement {
  protected area!: HTMLTextAreaElement;
  #preview!: HTMLElement;
  #tabs!: HTMLElement;
  #toolbar!: HTMLElement;
  #timer = 0;

  protected get control(): HTMLElement {
    return this.area;
  }

  protected build(): void {
    const locale = this.locale;
    const label = (key: string): string => t(locale, `ui.markdown.${key}`);
    this.area = el("textarea", { class: "ui-control ui-markdown__input", id: `${this.id_}-input`, rows: 10, spellcheck: true });
    (this.labelEl as HTMLLabelElement).htmlFor = this.area.id;
    this.#preview = el("div", { class: "ui-markdown__preview", id: `${this.id_}-preview` });
    this.#preview.setAttribute("aria-label", label("preview"));
    this.#preview.setAttribute("role", "region");
    this.#preview.tabIndex = 0;
    const tab = (key: "write" | "preview", controls: string): HTMLButtonElement => {
      const b = el("button", { class: "ui-markdown__tab", type: "button", id: `${this.id_}-tab-${key}`, "data-ui-tab": key }, label(key));
      b.setAttribute("role", "tab");
      b.setAttribute("aria-controls", controls);
      b.addEventListener("click", () => this.#show(key));
      return b;
    };
    this.#tabs = el("div", { class: "ui-markdown__tabs" }, tab("write", `${this.id_}-write`), tab("preview", this.#preview.id));
    this.#tabs.setAttribute("role", "tablist");
    this.#tabs.addEventListener("keydown", (e) => {
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      e.preventDefault();
      const next = (e.target as HTMLElement).dataset["uiTab"] === "write" ? "preview" : "write";
      this.#show(next);
      this.#tabs.querySelector<HTMLElement>(`[data-ui-tab="${next}"]`)?.focus();
    });
    this.#toolbar = el("div", { class: "ui-markdown__toolbar" });
    this.#toolbar.setAttribute("role", "toolbar");
    this.#toolbar.setAttribute("aria-label", label("toolbar"));
    this.#toolbar.setAttribute("aria-controls", this.area.id);
    const tools: [string, string, (e: UiTextEdit) => UiTextEdit, string?][] = [
      ["bold", "B", (e) => wrap(e, "**", label("boldText")), "Control+B"],
      ["italic", "I", (e) => wrap(e, "*", label("italicText")), "Control+I"],
      ["heading", "H", (e) => prefixLines(e, "## ")],
      ["bullets", "•", (e) => prefixLines(e, "- ")],
      ["numbers", "1.", (e) => prefixLines(e, "1. ")],
      ["quote", "❝", (e) => prefixLines(e, "> ")],
      ["code", "</>", (e) => wrap(e, "`", label("codeText"))],
      ["link", "🔗", (e) => link(e, label("linkText")), "Control+K"],
    ];
    for (const [key, text, edit, keys] of tools) {
      const b = el("button", { class: "ui-button ui-markdown__tool", type: "button", "data-ui-size": "small", "data-ui-tool": key, tabIndex: -1 }, text);
      b.setAttribute("aria-label", label(key));
      if (keys) b.setAttribute("aria-keyshortcuts", keys);
      b.addEventListener("click", () => this.#edit(edit));
      this.#toolbar.append(b);
    }
    (this.#toolbar.firstElementChild as HTMLElement).tabIndex = 0;
    this.#toolbar.addEventListener("keydown", (e) => {
      const items = [...this.#toolbar.querySelectorAll<HTMLButtonElement>("button")];
      const i = items.indexOf(document.activeElement as HTMLButtonElement);
      const rtl = getComputedStyle(this).direction === "rtl";
      const step = { ArrowRight: rtl ? -1 : 1, ArrowLeft: rtl ? 1 : -1 }[e.key];
      const to = step !== undefined ? (i + step + items.length) % items.length : e.key === "Home" ? 0 : e.key === "End" ? items.length - 1 : -1;
      if (i < 0 || to < 0) return;
      e.preventDefault();
      items[i]!.tabIndex = -1;
      items[to]!.tabIndex = 0;
      items[to]!.focus();
    });
    this.area.addEventListener("input", () => {
      this.commit(this.area.value || undefined);
      clearTimeout(this.#timer);
      this.#timer = window.setTimeout(() => this.#render(), 150);
    });
    this.area.addEventListener("keydown", (e) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const key = { b: "bold", i: "italic", k: "link" }[e.key.toLowerCase()];
      if (!key) return;
      e.preventDefault();
      this.#toolbar.querySelector<HTMLButtonElement>(`[data-ui-tool="${key}"]`)?.click();
    });
    const write = el("div", { class: "ui-markdown__write" }, this.#toolbar, this.area);
    write.id = `${this.id_}-write`;
    const box = el("div", { class: "ui-markdown__box" }, this.#tabs, write, this.#preview);
    this.frame(box);
    this.#show("write");
  }

  #show(which: "write" | "preview"): void {
    this.dataset["uiTab"] = which;
    for (const b of this.#tabs.querySelectorAll<HTMLElement>("[role=tab]")) {
      const on = b.dataset["uiTab"] === which;
      b.setAttribute("aria-selected", String(on));
      b.tabIndex = on ? 0 : -1;
    }
    if (which === "preview") this.#render();
  }

  #edit(fn: (e: UiTextEdit) => UiTextEdit): void {
    if (this.area.readOnly) return;
    const next = fn({ text: this.area.value, start: this.area.selectionStart, end: this.area.selectionEnd });
    this.area.focus();
    // Through the editing commands where they exist, so Undo takes the change back.
    this.area.select();
    if (!document.execCommand("insertText", false, next.text)) this.area.value = next.text;
    this.area.setSelectionRange(next.start, next.end);
    this.commit(this.area.value || undefined);
    this.#render();
  }

  #render(): void {
    const html = markdownToHtml(this.area.value);
    this.#preview.innerHTML = html || `<p class="ui-markdown__empty">${t(this.locale, "ui.markdown.empty")}</p>`;
  }

  protected show(value: unknown): void {
    const text = typeof value === "string" ? value : "";
    if (this.area.value !== text) {
      this.area.value = text;
      this.#render();
    }
  }

  protected lock(locked: boolean): void {
    this.area.readOnly = locked;
    if (locked) this.dataset["uiReadonly"] = "";
    else delete this.dataset["uiReadonly"];
    for (const b of this.#toolbar.querySelectorAll<HTMLButtonElement>("button")) b.disabled = locked;
    this.#render();
  }
}

if (!customElements.get("ui-markdown")) customElements.define("ui-markdown", UiMarkdown);
