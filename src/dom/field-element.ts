/**
 * Base of every form widget (`ui-text`, `ui-number`, …): finds its `ui-form` through context, binds
 * to the field at its `path`, and draws the shared field frame (label, required mark, hint, error).
 * State is shown through ARIA and native attributes only (`aria-invalid`, `required`, `readonly`,
 * `hidden`), never state classes. A subclass builds its control and moves the value in and out.
 *
 * Without a `path` a field stands alone (a date on a toolbar): it keeps its value in a form of its
 * own, read and set as `value`, and sends `ui-change` { value } when the person changes it.
 */
import { effect, signal, untrack, type UiCleanup, type UiReadonlySignal } from "../core/signal.ts";
import { createForm, type UiField, type UiForm } from "../form/form.ts";
import { parsePointer } from "../schema/pointer.ts";
import { consume } from "./context.ts";
import { dateLocaleOf, errorText, localeOf, numberLocaleOf, onLocaleChange, t } from "./i18n.ts";

let ids = 0;
/** A document-unique id for wiring labels, hints and errors. */
export const uid = (prefix: string): string => `${prefix}-${++ids}`;

/** "/contact/firstName" → "First name" (the label when the schema has no title). */
export function labelFromPath(path: string): string {
  const last = parsePointer(path).at(-1) ?? "";
  const words = last.replace(/[_-]+/g, " ").replace(/([a-z\d])([A-Z])/g, "$1 $2").trim().toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> & { class?: string; [data: `data-${string}`]: string } = {}, ...children: (Node | string)[]): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === "class") node.className = String(v);
    else if (k.startsWith("data-")) node.setAttribute(k, String(v));
    else (node as unknown as Record<string, unknown>)[k] = v;
  }
  node.append(...children);
  return node;
}

export abstract class UiFieldElement extends HTMLElement {
  static readonly observedAttributes = ["path", "label", "hint", "placeholder"];

  protected field: UiField | null = null;
  /** The form this field belongs to, once found. */
  protected form: UiForm | null = null;
  protected readonly id_ = uid("ui-field");
  readonly #cleanups: UiCleanup[] = [];
  #stopWaiting: UiCleanup = () => {};
  #built = false;
  /** A field with no `path`: its own form, its value at "/value". */
  #own: UiForm | null = null;
  #quiet = false;
  protected labelEl!: HTMLElement;
  protected hintEl!: HTMLElement;
  protected errorEl!: HTMLElement;

  /** The element that takes focus and the ARIA state (the input, or the group). */
  protected abstract get control(): HTMLElement;
  /** Builds the control; append it with `this.frame(control)` or arrange the parts yourself. */
  protected abstract build(): void;
  /** Shows `value` in the control. */
  protected abstract show(value: unknown): void;
  /** The control takes readonly (inputs) or disabled (choices). */
  protected abstract lock(locked: boolean): void;

  get path(): string {
    return this.getAttribute("path") ?? "";
  }
  set path(v: string) {
    this.setAttribute("path", v);
  }

  /** The value: the form's at `path`, or a field standing alone its own. */
  get value(): unknown {
    return this.#own ? this.#own.get("/value") : this.field?.value.peek();
  }
  set value(v: unknown) {
    if (this.hasAttribute("path")) {
      this.field?.set(v);
      return;
    }
    this.#quiet = true;
    (this.#own ??= createForm({ value: { value: v } })).reset({ value: v });
    this.#quiet = false;
  }

  #find(): UiCleanup {
    if (this.hasAttribute("path")) return consume<UiForm>(this, "form", (form) => this.#bind(form));
    const form = (this.#own ??= createForm({ value: {} }));
    this.#bind(signal(form));
    let first = true;
    // Every change of the value but the first reading and `value =` in code is the person's.
    return effect(() => {
      const value = form.field("/value").value.value;
      if (!first && !this.#quiet) this.dispatchEvent(new CustomEvent("ui-change", { bubbles: true, detail: { value } }));
      first = false;
    });
  }

  connectedCallback(): void {
    if (!this.#built) {
      this.classList.add("ui-field");
      this.labelEl = el("label", { class: "ui-field__label", id: `${this.id_}-label` });
      this.hintEl = el("p", { class: "ui-field__hint", id: `${this.id_}-hint`, hidden: true });
      this.errorEl = el("p", { class: "ui-field__error", id: `${this.id_}-error` });
      this.errorEl.setAttribute("aria-live", "polite");
      this.build();
      this.#built = true;
      this.addEventListener("focusout", (e) => {
        if (!this.contains(e.relatedTarget as Node | null)) this.field?.touch();
      });
    }
    this.#stopWaiting = this.#find();
  }

  disconnectedCallback(): void {
    this.#stopWaiting();
    this.#unbind();
  }

  attributeChangedCallback(name?: string, before?: string | null, after?: string | null): void {
    if (!this.isConnected || !this.#built) return;
    // A new path (a repeater row moved): bind to the field there.
    if (name === "path" && before !== after) {
      this.#stopWaiting();
      this.#unbind();
      this.#stopWaiting = this.#find();
      return;
    }
    if (this.field) this.#label(this.field);
  }

  /** More effects of a subclass once bound (they stop when the field unbinds). */
  protected bound(_form: UiForm, _field: UiField): UiCleanup[] {
    return [];
  }

  /** Label, control, hint, error in the default order. */
  protected frame(control: HTMLElement): void {
    this.append(this.labelEl, control, this.hintEl, this.errorEl);
  }

  /** Sets the value from the control (call it on input). */
  protected commit(value: unknown): void {
    this.field?.set(value);
  }

  protected get locale(): string {
    return localeOf(this);
  }

  /** The locale dates are written and read in (`data-ui-date-locale`, else the language's). */
  protected get dateLocale(): string {
    return dateLocaleOf(this);
  }

  /** The locale numbers are written in (`data-ui-number-locale`, else the language's). */
  protected get numberLocale(): string {
    return numberLocaleOf(this);
  }

  #bind(formSignal: UiReadonlySignal<UiForm>): void {
    this.#cleanups.push(
      effect(() => {
        const form = formSignal.value;
        const field = untrack(() => form.field(this.#own ? "/value" : this.path));
        this.field = field;
        this.form = form;
        const stops = [...this.#effects(field), ...untrack(() => this.bound(form, field))];
        return () => {
          stops.forEach((s) => s());
          this.field = null;
          this.form = null;
        };
      }),
    );
  }

  /** Text after the label, such as a unit: " (EUR)". */
  protected labelSuffix(_field: UiField): string {
    return "";
  }

  #unbind(): void {
    this.#cleanups.splice(0).forEach((c) => c());
  }

  #label(field: UiField): void {
    const s = field.schema;
    // A title or hint may be a text key of the app's (addMessages): written in the page's language.
    const text = t(this.locale, this.getAttribute("label") ?? s?.title ?? labelFromPath(this.path));
    this.labelEl.replaceChildren(text + this.labelSuffix(field));
    if (field.required.peek()) {
      const mark = el("span", { class: "ui-field__required", title: t(this.locale, "ui.field.required") }, "*");
      mark.setAttribute("aria-hidden", "true");
      this.labelEl.append(" ", mark);
    }
    const raw = this.getAttribute("hint") ?? s?.description;
    const hint = raw === undefined || raw === null ? raw : t(this.locale, raw);
    this.hintEl.hidden = !hint;
    this.hintEl.textContent = hint ?? "";
    // `placeholder`: text shown in an empty input (a value the field takes when left empty).
    const c = this.control;
    const placeholder = this.getAttribute("placeholder");
    if (placeholder !== null && (c instanceof HTMLInputElement || c instanceof HTMLTextAreaElement)) c.placeholder = placeholder;
  }

  #effects(field: UiField): UiCleanup[] {
    const c = this.control;
    return [
      // A field laid out by hand is not drawn again on a change of language: it writes its texts again.
      onLocaleChange(() => {
        this.#label(field);
        const error = field.shownError.peek();
        this.errorEl.textContent = error ? errorText(this.locale, error) : "";
        this.show(field.value.peek());
      }),
      effect(() => {
        const value = field.value.value;
        untrack(() => this.show(value));
      }),
      effect(() => {
        field.required.value;
        untrack(() => this.#label(field));
        const required = field.required.value;
        c.toggleAttribute("aria-required", required);
        if (required) c.setAttribute("aria-required", "true");
      }),
      effect(() => {
        this.hidden = !field.visible.value;
      }),
      effect(() => this.lock(field.readonly.value)),
      effect(() => {
        const error = field.shownError.value;
        const locale = untrack(() => this.locale);
        this.errorEl.textContent = error ? errorText(locale, error) : "";
        if (error) c.setAttribute("aria-invalid", "true");
        else c.removeAttribute("aria-invalid");
        const described = [this.hintEl.hidden ? "" : this.hintEl.id, error ? this.errorEl.id : ""].filter(Boolean).join(" ");
        if (described) c.setAttribute("aria-describedby", described);
        else c.removeAttribute("aria-describedby");
      }),
    ];
  }
}
