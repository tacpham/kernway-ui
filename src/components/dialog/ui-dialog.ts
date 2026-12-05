/**
 * <ui-dialog heading="Edit customer">…</ui-dialog>, <ui-drawer side="end">…</ui-drawer>: content
 * over the page in a modal native <dialog> (components.md 1.9).
 *
 *   const d = document.querySelector("ui-dialog");
 *   d.show();                         // opens; focus moves inside
 *   const value = await d.closed;     // what close(value) gave, or "" (Escape, ×, backdrop)
 *
 * - Children are the body; children with `data-ui-slot="footer"` are the actions under it.
 * - The header has the heading (it names the dialog) and a close button. Escape closes, and so does a
 *   click on the backdrop unless `persistent` is set (a form with unsaved changes).
 * - Focus goes to the first field or button of the body (or `autofocus`), back to where it was on
 *   close. Behind it the page is inert (the platform's modal dialog).
 * - `size` small | medium (default) | large; on a narrow screen a dialog fills it.
 * - ui-drawer slides in from a side: `side` end (default), start or bottom.
 * - The close button is named "Close" in the page's language (`ui.dialog.close`, following a change
 *   of language); `close-label="text"` shows that word beside the ×, for the app to style.
 * - Events: `ui-open`, `ui-close` { value }.
 * - Commands: `<button commandfor="edit" command="--open">` opens it, `--close` closes it.
 */
import { el, uid } from "../../dom/field-element.ts";
import { localize } from "../../dom/i18n.ts";
import { uiCommands } from "../../dom/command.ts";

const FOCUSABLE = "[autofocus], input:not([type=hidden]):not([disabled]), select:not([disabled]), textarea:not([disabled]), button:not([disabled]), a[href], [tabindex]:not([tabindex='-1'])";

export class UiDialog extends HTMLElement {
  static readonly observedAttributes = ["heading"];
  /** Commands it answers to (architecture.md 4.5). */
  static readonly commands = ["open", "close"];
  protected box: HTMLDialogElement | null = null;
  #heading: HTMLElement | null = null;
  #close: HTMLButtonElement | null = null;
  #back: HTMLElement | null = null;
  #value = "";
  #done: ((v: string) => void) | null = null;
  #closed: Promise<string> = Promise.resolve("");
  readonly #id = uid("ui-dialog");

  protected get kind(): "dialog" | "drawer" {
    return "dialog";
  }

  /** Resolves with the close value when the dialog closes. */
  get closed(): Promise<string> {
    return this.#closed;
  }

  get isOpen(): boolean {
    return this.box?.open ?? false;
  }

  connectedCallback(): void {
    if (this.box) return;
    this.classList.add("ui-dialog");
    uiCommands(this, { open: () => this.show(), close: () => this.close() });
    const kids = [...this.childNodes];
    const footer = el("div", { class: "ui-dialog__footer" }, ...kids.filter((k) => k instanceof HTMLElement && k.dataset["uiSlot"] === "footer"));
    footer.hidden = footer.childElementCount === 0;
    const body = el("div", { class: "ui-dialog__body" }, ...this.childNodes);
    this.#heading = el("h2", { class: "ui-dialog__heading", id: `${this.#id}-heading` });
    // The × is a sign; the name is the word, also shown with close-label="text" (hidden from the name twice).
    const sign = el("span", { class: "ui-dialog__close-sign" }, "×");
    const word = localize(el("span", { class: "ui-dialog__close-text" }), "ui.dialog.close", null, this);
    sign.setAttribute("aria-hidden", "true");
    word.setAttribute("aria-hidden", "true");
    this.#close = localize(el("button", { type: "button", class: "ui-button ui-dialog__close", "data-ui-quiet": "" }, sign, word), "ui.dialog.close", "aria-label", this);
    this.#close.addEventListener("click", () => this.close());
    const header = el("div", { class: "ui-dialog__header" }, this.#heading, this.#close);
    const box = (this.box = el("dialog", { class: `ui-surface ui-dialog__box ui-${this.kind}__box` }, header, body, footer));
    this.box.setAttribute("aria-labelledby", this.#heading.id);
    this.box.addEventListener("close", () => this.#finish());
    this.box.addEventListener("cancel", (e) => {
      // Escape: a persistent dialog asks the app (ui-close-request) instead of closing.
      if (this.hasAttribute("persistent")) {
        e.preventDefault();
        this.dispatchEvent(new CustomEvent("ui-close-request", { bubbles: true }));
      }
    });
    this.box.addEventListener("click", (e) => {
      if (e.target !== box || this.hasAttribute("persistent")) return;
      const r = box.getBoundingClientRect();
      const inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
      if (!inside) this.close();
    });
    this.append(this.box);
    this.attributeChangedCallback();
  }

  attributeChangedCallback(): void {
    if (!this.#heading || !this.#close) return;
    this.#heading.textContent = this.getAttribute("heading") ?? "";
  }

  /** Opens it as a modal; resolves (like `closed`) with the close value. */
  show(): Promise<string> {
    if (!this.box) this.connectedCallback();
    const box = this.box as HTMLDialogElement;
    if (box.open) return this.#closed;
    this.#value = "";
    this.#back = document.activeElement as HTMLElement | null;
    this.#closed = new Promise((resolve) => (this.#done = resolve));
    box.showModal();
    const first = box.querySelector<HTMLElement>(`.ui-dialog__body :is(${FOCUSABLE})`) ?? box.querySelector<HTMLElement>(`.ui-dialog__footer :is(${FOCUSABLE})`) ?? this.#close;
    first?.focus();
    this.dispatchEvent(new CustomEvent("ui-open", { bubbles: true }));
    return this.#closed;
  }

  /** Closes it; `value` says how (the action taken), "" for a plain close. */
  close(value = ""): void {
    if (!this.box?.open) return;
    this.#value = value;
    this.box.close(value);
  }

  #finish(): void {
    const value = this.#value;
    this.#back?.focus();
    this.#back = null;
    this.dispatchEvent(new CustomEvent("ui-close", { bubbles: true, detail: { value } }));
    this.#done?.(value);
    this.#done = null;
  }
}

export class UiDrawer extends UiDialog {
  protected override get kind(): "drawer" {
    return "drawer";
  }
}

if (!customElements.get("ui-dialog")) customElements.define("ui-dialog", UiDialog);
if (!customElements.get("ui-drawer")) customElements.define("ui-drawer", UiDrawer);
