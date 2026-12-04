/**
 * <ui-rich-text path="/description">: rich text (components.md 14.1), the field's value an HTML
 * string with only the tags of `sanitize.ts`. A toolbar (one tab stop, arrows between its controls)
 * sets the block (paragraph, headings, quote, code), marks (bold, italic, underline, strike),
 * lists, links, pictures and tables; Ctrl/Cmd + B, I, U and K work in the text. Pasted or dropped
 * content is cleaned to the allowed HTML (Word's markup included) before it goes in; pasted
 * pictures are uploaded through `uploadImage` when the app sets it, otherwise left out. Links and
 * pictures are asked for in a small panel under the toolbar, never in a browser dialog.
 */
import { el, UiFieldElement } from "../../dom/field-element.ts";
import { t } from "../../dom/i18n.ts";
import { richCommands, type UiRichBlock, type UiRichMark } from "./commands.ts";
import { richTextToPlain, safeUrl, sanitizeHtml } from "./sanitize.ts";

const MARKS: [UiRichMark, string, string][] = [
  ["bold", "B", "Control+B"],
  ["italic", "I", "Control+I"],
  ["underline", "U", "Control+U"],
  ["strikeThrough", "S", ""],
];
const BLOCKS: UiRichBlock[] = ["p", "h2", "h3", "h4", "blockquote", "pre"];

const escape = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Plain text as paragraphs (blank lines part them, single breaks stay). */
export function textToHtml(text: string): string {
  return text
    .replace(/\r\n?/g, "\n")
    .split(/\n{2,}/)
    .filter((p) => p.trim())
    .map((p) => `<p>${escape(p).replace(/\n/g, "<br>")}</p>`)
    .join("");
}

export class UiRichText extends UiFieldElement {
  protected area!: HTMLDivElement;
  #toolbar!: HTMLElement;
  #block!: HTMLSelectElement;
  #panel!: HTMLElement;
  #count!: HTMLElement;
  #saved: Range | null = null;
  #last = "";

  /** Uploads a pasted or dropped picture and returns its URL (else pictures are left out). */
  uploadImage: ((file: File) => Promise<string>) | null = null;

  protected get control(): HTMLElement {
    return this.area;
  }

  protected build(): void {
    const locale = this.locale;
    const label = (key: string): string => t(locale, `ui.richText.${key}`);
    this.area = el("div", { class: "ui-control ui-rich-text__area", id: `${this.id_}-input` });
    this.area.contentEditable = "true";
    this.area.setAttribute("role", "textbox");
    this.area.setAttribute("aria-multiline", "true");
    this.area.setAttribute("aria-labelledby", this.labelEl.id || `${this.id_}-label`);
    if (!this.labelEl.id) this.labelEl.id = `${this.id_}-label`;
    this.#toolbar = el("div", { class: "ui-rich-text__toolbar" });
    this.#toolbar.setAttribute("role", "toolbar");
    this.#toolbar.setAttribute("aria-label", label("toolbar"));
    this.#toolbar.setAttribute("aria-controls", this.area.id);
    this.#block = el("select", { class: "ui-control ui-rich-text__block" });
    this.#block.setAttribute("aria-label", label("block"));
    for (const b of BLOCKS) this.#block.append(el("option", { value: b }, label(`block.${b}`)));
    this.#block.addEventListener("change", () => this.#do(() => richCommands.block(this.#block.value as UiRichBlock)));
    const button = (key: string, text: string, run: () => void, keys = ""): HTMLButtonElement => {
      const b = el("button", { class: "ui-button ui-rich-text__tool", type: "button", "data-ui-size": "small", "data-ui-tool": key }, text);
      b.setAttribute("aria-label", label(key));
      if (keys) b.setAttribute("aria-keyshortcuts", keys);
      // Keep the selection in the text while the button is pressed.
      b.addEventListener("pointerdown", (e) => e.preventDefault());
      b.addEventListener("click", run);
      return b;
    };
    const group = (...items: HTMLElement[]): HTMLElement => el("span", { class: "ui-rich-text__group" }, ...items);
    this.#toolbar.append(
      group(this.#block),
      group(...MARKS.map(([m, text, keys]) => button(m, text, () => this.#do(() => richCommands.mark(m)), keys))),
      group(button("bullets", "•", () => this.#do(() => richCommands.list(false))), button("numbers", "1.", () => this.#do(() => richCommands.list(true)))),
      group(button("link", "🔗", () => this.#ask("link"), "Control+K"), button("image", "🖼", () => this.#ask("image")), button("table", "▦", () => this.#insert(this.#table()))),
      group(button("clear", "⌫", () => this.#do(() => richCommands.clear())), button("undo", "↶", () => this.#do(() => richCommands.undo())), button("redo", "↷", () => this.#do(() => richCommands.redo()))),
    );
    for (const s of this.#toolbar.querySelectorAll<HTMLElement>("button, select")) s.tabIndex = -1;
    this.#block.tabIndex = 0;
    this.#toolbar.addEventListener("keydown", (e) => this.#roam(e));
    this.#panel = el("div", { class: "ui-rich-text__panel", hidden: true });
    this.#count = el("p", { class: "ui-rich-text__count", hidden: true });
    this.#count.setAttribute("aria-live", "polite");
    this.area.addEventListener("input", () => this.#changed());
    this.area.addEventListener("focus", () => richCommands.prepare());
    this.area.addEventListener("keydown", (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        this.#ask("link");
      }
    });
    this.area.addEventListener("paste", (e) => this.#paste(e, e.clipboardData));
    this.area.addEventListener("drop", (e) => this.#paste(e, e.dataTransfer));
    const box = el("div", { class: "ui-rich-text__box" }, this.#toolbar, this.#panel, this.area);
    this.frame(box);
    this.insertBefore(this.#count, this.hintEl);
  }

  #onSelection = (): void => this.#states();

  override connectedCallback(): void {
    super.connectedCallback();
    document.addEventListener("selectionchange", this.#onSelection);
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    document.removeEventListener("selectionchange", this.#onSelection);
  }

  protected show(value: unknown): void {
    const html = typeof value === "string" ? sanitizeHtml(value) : "";
    if (html === this.#last) return;
    this.#last = html;
    this.area.innerHTML = html;
    this.#counted();
  }

  protected lock(locked: boolean): void {
    this.area.contentEditable = locked ? "false" : "true";
    this.area.setAttribute("aria-readonly", String(locked));
    for (const c of this.#toolbar.querySelectorAll<HTMLButtonElement | HTMLSelectElement>("button, select")) c.disabled = locked;
  }

  /** The value: the allowed HTML, or nothing when there is no text, picture or table. */
  #changed(): void {
    const html = sanitizeHtml(this.area.innerHTML);
    const empty = !richTextToPlain(html) && !/<(img|table|hr)\b/.test(html);
    this.#last = empty ? "" : html;
    this.commit(empty ? undefined : html);
    this.#counted();
    this.#states();
  }

  #counted(): void {
    const max = this.field?.schema?.maxLength;
    this.#count.hidden = max === undefined;
    if (max !== undefined) {
      const n = richTextToPlain(this.#last).length;
      this.#count.textContent = t(this.locale, "ui.richText.count", { n, max });
      if (n > max) this.#count.dataset["uiOver"] = "";
      else delete this.#count.dataset["uiOver"];
    }
  }

  #do(run: () => unknown): void {
    if (this.area.contentEditable !== "true") return;
    if (!this.area.contains(document.getSelection()?.anchorNode ?? null)) {
      this.area.focus();
      if (this.#saved) this.#restore();
    }
    run();
    this.#changed();
  }

  /** Marks and the block of the selection, on the toolbar. */
  #states(): void {
    const sel = document.getSelection();
    if (!sel || !this.area.contains(sel.anchorNode)) return;
    for (const [m] of MARKS) this.#toolbar.querySelector(`[data-ui-tool="${m}"]`)?.setAttribute("aria-pressed", String(richCommands.state(m)));
    this.#toolbar.querySelector('[data-ui-tool="bullets"]')?.setAttribute("aria-pressed", String(richCommands.state("insertUnorderedList")));
    this.#toolbar.querySelector('[data-ui-tool="numbers"]')?.setAttribute("aria-pressed", String(richCommands.state("insertOrderedList")));
    const block = richCommands.currentBlock();
    this.#block.value = BLOCKS.includes(block as UiRichBlock) ? block : "p";
  }

  /** Arrows, Home and End move between the toolbar's controls (one tab stop). */
  #roam(e: KeyboardEvent): void {
    const items = [...this.#toolbar.querySelectorAll<HTMLElement>("button, select")].filter((c) => !(c as HTMLButtonElement).disabled);
    const i = items.indexOf(document.activeElement as HTMLElement);
    if (i < 0) return;
    const rtl = getComputedStyle(this).direction === "rtl";
    const step = { ArrowRight: rtl ? -1 : 1, ArrowLeft: rtl ? 1 : -1 }[e.key];
    let to = step !== undefined ? (i + step + items.length) % items.length : e.key === "Home" ? 0 : e.key === "End" ? items.length - 1 : -1;
    // Up and down belong to the block list.
    if (to < 0 || (items[i] === this.#block && step === undefined)) return;
    e.preventDefault();
    items[i]!.tabIndex = -1;
    items[to]!.tabIndex = 0;
    items[to]!.focus();
  }

  #keep(): void {
    const sel = document.getSelection();
    this.#saved = sel && sel.rangeCount && this.area.contains(sel.anchorNode) ? sel.getRangeAt(0).cloneRange() : null;
  }

  #restore(): void {
    const sel = document.getSelection();
    if (!sel) return;
    sel.removeAllRanges();
    if (this.#saved) sel.addRange(this.#saved);
    else {
      const r = document.createRange();
      r.selectNodeContents(this.area);
      r.collapse(false);
      sel.addRange(r);
    }
  }

  /** The panel for a link or a picture: fields, Apply, Remove (links), Cancel; Escape cancels. */
  #ask(kind: "link" | "image"): void {
    if (this.area.contentEditable !== "true") return;
    this.#keep();
    const locale = this.locale;
    const label = (key: string): string => t(locale, `ui.richText.${key}`);
    const field = (key: string, type: string, value = ""): [HTMLElement, HTMLInputElement] => {
      const input = el("input", { class: "ui-control", type, id: `${this.id_}-${key}`, value });
      return [el("label", { class: "ui-rich-text__panel-field", htmlFor: input.id }, label(key), input), input];
    };
    const current = kind === "link" ? this.#saved?.commonAncestorContainer : null;
    const anchor = current ? (current instanceof Element ? current : current.parentElement)?.closest("a") : null;
    const [urlBox, url] = field(kind === "link" ? "url" : "imageUrl", "url", anchor?.getAttribute("href") ?? "");
    const parts: HTMLElement[] = [urlBox];
    let alt: HTMLInputElement | null = null;
    let file: HTMLInputElement | null = null;
    if (kind === "image") {
      const [altBox, altInput] = field("alt", "text");
      alt = altInput;
      parts.push(altBox);
      if (this.uploadImage) {
        const [fileBox, fileInput] = field("file", "file");
        fileInput.accept = "image/png,image/jpeg,image/gif,image/webp";
        file = fileInput;
        parts.push(fileBox);
      }
    }
    const error = el("p", { class: "ui-rich-text__panel-error", hidden: true });
    error.setAttribute("role", "alert");
    const close = (): void => {
      this.#panel.hidden = true;
      this.#panel.replaceChildren();
      this.area.focus();
      this.#restore();
    };
    const apply = async (): Promise<void> => {
      let href = url.value.trim();
      if (file?.files?.[0] && this.uploadImage) {
        try {
          href = await this.uploadImage(file.files[0]);
        } catch {
          error.textContent = label("uploadFailed");
          error.hidden = false;
          return;
        }
      }
      if (href && !safeUrl(href, kind === "image")) {
        error.textContent = label("badUrl");
        error.hidden = false;
        url.setAttribute("aria-invalid", "true");
        url.focus();
        return;
      }
      close();
      if (kind === "link") {
        if (href) richCommands.link(href);
        else richCommands.unlink();
      } else if (href) richCommands.insertHtml(sanitizeHtml(`<img src="${escape(href)}" alt="${escape(alt?.value ?? "")}">`));
      this.#changed();
    };
    const buttons = el("span", { class: "ui-rich-text__panel-actions" });
    const ok = el("button", { class: "ui-button", type: "button", "data-ui-variant": "primary", "data-ui-size": "small" }, label("apply"));
    ok.addEventListener("click", () => void apply());
    buttons.append(ok);
    if (anchor) {
      const remove = el("button", { class: "ui-button", type: "button", "data-ui-size": "small" }, label("unlink"));
      remove.addEventListener("click", () => {
        close();
        richCommands.unlink();
        this.#changed();
      });
      buttons.append(remove);
    }
    const cancel = el("button", { class: "ui-button", type: "button", "data-ui-size": "small" }, label("cancel"));
    cancel.addEventListener("click", close);
    buttons.append(cancel);
    this.#panel.replaceChildren(...parts, buttons, error);
    this.#panel.setAttribute("role", "group");
    this.#panel.setAttribute("aria-label", label(kind));
    this.#panel.onkeydown = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        close();
      } else if (e.key === "Enter" && e.target instanceof HTMLInputElement && e.target.type !== "file") {
        e.preventDefault();
        void apply();
      }
    };
    this.#panel.hidden = false;
    url.focus();
  }

  #table(): string {
    const label = (key: string): string => escape(t(this.locale, `ui.richText.${key}`));
    return `<table><thead><tr><th>${label("column")} 1</th><th>${label("column")} 2</th></tr></thead><tbody><tr><td><br></td><td><br></td></tr></tbody></table><p><br></p>`;
  }

  #insert(html: string): void {
    this.#do(() => richCommands.insertHtml(html));
  }

  /** Paste and drop: only the allowed HTML goes in; pictures through `uploadImage`. */
  #paste(e: Event, data: DataTransfer | null): void {
    if (!data || this.area.contentEditable !== "true") return;
    const files = [...data.files].filter((f) => /^image\/(png|jpeg|gif|webp)$/.test(f.type));
    const html = data.getData("text/html");
    const text = data.getData("text/plain");
    if (!html && !text && !files.length) return;
    e.preventDefault();
    if (e.type === "drop") {
      const pos = (document as Document & { caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null }).caretPositionFromPoint?.((e as DragEvent).clientX, (e as DragEvent).clientY);
      if (pos) {
        const r = document.createRange();
        r.setStart(pos.offsetNode, pos.offset);
        document.getSelection()?.removeAllRanges();
        document.getSelection()?.addRange(r);
      }
    }
    // Pictures pasted inside HTML as files of the system are uploaded; ones by URL stay as URLs.
    const clean = html ? sanitizeHtml(html.replace(/<img\b[^>]*\bsrc=["']?(?:file|blob|cid):[^>]*>/gi, "")) : textToHtml(text);
    if (clean) richCommands.insertHtml(clean);
    this.#changed();
    const upload = this.uploadImage;
    if (!upload) return;
    for (const f of files) {
      void upload(f).then((src) => {
        if (!safeUrl(src, true)) return;
        this.area.focus();
        richCommands.insertHtml(sanitizeHtml(`<img src="${escape(src)}" alt="">`));
        this.#changed();
      });
    }
  }
}

if (!customElements.get("ui-rich-text")) customElements.define("ui-rich-text", UiRichText);
