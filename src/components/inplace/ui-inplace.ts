/**
 * <ui-inplace label="Title" value="Spring window" type="text|textarea|number"> (coverage.md): a value
 * shown as text that turns into its field when activated (a button named "Edit Title: Spring
 * window"). Enter (Ctrl+Enter in a textarea) or Save keeps it, Escape or Cancel goes back; focus
 * returns to the text. A change fires `ui-change` { value, previous } first: cancel it to refuse the
 * value (the field stays open). An empty value shows `placeholder` (default "Empty").
 */
import { el, uid } from "../../dom/field-element.ts";
import { localeOf, localize, t } from "../../dom/i18n.ts";

export class UiInplace extends HTMLElement {
  static readonly observedAttributes = ["label", "value", "type", "placeholder", "lang", "disabled"];
  #show!: HTMLButtonElement;
  #form!: HTMLFormElement;
  #field!: HTMLInputElement | HTMLTextAreaElement;
  readonly #id = uid("ui-inplace");

  get value(): string {
    return this.getAttribute("value") ?? "";
  }
  set value(v: string) {
    this.setAttribute("value", v);
  }

  /** Whether the field is open. */
  get editing(): boolean {
    return !this.#form?.hidden;
  }

  connectedCallback(): void {
    if (!this.#show) this.#build();
    this.#draw();
  }

  attributeChangedCallback(name: string): void {
    if (!this.#show) return;
    if (name === "type") this.#build();
    this.#draw();
  }

  #build(): void {
    const locale = localeOf(this);
    this.classList.add("ui-inplace");
    this.#show = el("button", { type: "button", class: "ui-inplace__show" });
    this.#show.addEventListener("click", () => this.edit());
    const textarea = this.getAttribute("type") === "textarea";
    this.#field = textarea ? el("textarea", { class: "ui-control", id: `${this.#id}-field`, rows: 3 }) : el("input", { class: "ui-control", id: `${this.#id}-field`, type: this.getAttribute("type") === "number" ? "number" : "text" });
    this.#field.addEventListener("keydown", (e) => {
      const k = e as KeyboardEvent;
      if (k.key === "Escape") {
        k.preventDefault();
        this.cancel();
      } else if (k.key === "Enter" && textarea && (k.ctrlKey || k.metaKey)) {
        k.preventDefault();
        this.#form.requestSubmit();
      }
    });
    const save = localize(el("button", { type: "submit", class: "ui-button", "data-ui-primary": "" }), "ui.inplace.save", null, this);
    const cancel = localize(el("button", { type: "button", class: "ui-button", "data-ui-quiet": "" }), "ui.inplace.cancel", null, this);
    cancel.addEventListener("click", () => this.cancel());
    const label = el("label", { class: "ui-visually-hidden", htmlFor: this.#field.id });
    this.#form = el("form", { class: "ui-inplace__form", hidden: true }, label, this.#field, el("span", { class: "ui-inplace__actions" }, save, cancel));
    this.#form.addEventListener("submit", (e) => {
      e.preventDefault();
      this.#save();
    });
    this.replaceChildren(this.#show, this.#form);
  }

  #draw(): void {
    const locale = localeOf(this);
    const label = this.getAttribute("label") ?? "";
    const empty = this.value === "";
    this.#show.textContent = empty ? this.getAttribute("placeholder") || t(locale, "ui.inplace.empty") : this.value;
    this.#show.toggleAttribute("data-ui-empty", empty);
    this.#show.disabled = this.hasAttribute("disabled");
    this.#show.setAttribute("aria-label", t(locale, "ui.inplace.edit", { label, value: empty ? t(locale, "ui.inplace.empty") : this.value }));
    this.#form.querySelector("label")!.textContent = label;
  }

  edit(): void {
    if (this.hasAttribute("disabled")) return;
    this.#field.value = this.value;
    this.#show.hidden = true;
    this.#form.hidden = false;
    this.#field.focus();
    this.#field.select();
  }

  cancel(): void {
    this.#form.hidden = true;
    this.#show.hidden = false;
    this.#show.focus();
  }

  #save(): void {
    const value = this.#field.value;
    const previous = this.value;
    if (value !== previous && !this.dispatchEvent(new CustomEvent("ui-change", { detail: { value, previous }, bubbles: true, cancelable: true }))) return;
    this.value = value;
    this.cancel();
  }
}

if (!customElements.get("ui-inplace")) customElements.define("ui-inplace", UiInplace);
