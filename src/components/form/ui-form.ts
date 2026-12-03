/**
 * <ui-form>: owns a UiForm and gives it to every field inside through context.
 *
 *   form.schema = customerSchema;      // fields are drawn from it when the element has no children
 *   form.value = record;               // the record to edit (never mutated)
 *   form.save = (data) => api.put(…);  // optional; throw UiProblem(422, errors) for field errors
 *
 * Without children it renders the fields from the schema, then Save / Reset. With children (a page
 * written by hand) it renders nothing: the fields inside find it on their own.
 *   form.data = new UiDataClient(adapter);  // for selects with `x-ui-options.resource`
 * Events: `ui-submit` { data, result } after a save, `ui-invalid` { errors } when submit stops.
 * Commands (architecture.md 4, channel 5): `submit()`, `reset()`, `validate()`.
 * Ctrl/Cmd+S saves.
 */
import { computed, effect, signal, untrack, type UiCleanup } from "../../core/signal.ts";
import { createForm, type UiForm } from "../../form/form.ts";
import type { UiError, UiRegistry, UiSchema } from "../../schema/types.ts";
import { provide } from "../../dom/context.ts";
import { el } from "../../dom/field-element.ts";
import { localeOf, t } from "../../dom/i18n.ts";
import { renderFields } from "../../dom/render.ts";
import "../text/ui-text.ts";
import "../number/ui-number.ts";
import "../money/ui-money.ts";
import "../percent/ui-percent.ts";
import "../date/ui-date.ts";
import "../date-range/ui-date-range.ts";
import "../date-range/ui-time-range.ts";
import "../switch/ui-switch.ts";
import "../checkbox/ui-checkbox-group.ts";
import "../segmented/ui-segmented.ts";
import "../listbox/ui-listbox.ts";
import "../badge/ui-badge.ts";
import "../password/ui-password.ts";
import "../text/ui-email.ts";
import "../autocomplete/ui-autocomplete.ts";
import "../chips/ui-chips.ts";
import "../search/ui-search.ts";
import "../textarea/ui-textarea.ts";
import "../checkbox/ui-checkbox.ts";
import "../radio-group/ui-radio-group.ts";
import "../select/ui-select.ts";
import "../tabs/ui-tabs.ts";
import type { UiDataClient } from "../../data/client.ts";

export class UiFormElement extends HTMLElement {
  readonly #form = signal<UiForm>(createForm());
  readonly #data = signal<UiDataClient | null>(null);
  #schema: UiSchema | undefined;
  #value: unknown;
  #registry: UiRegistry = {};
  #generated = false;
  #cleanups: UiCleanup[] = [];
  #status!: HTMLElement;

  /** Saves the data; without it, `ui-submit` carries the data and the form takes it as saved. */
  save: ((data: unknown) => unknown) | undefined;

  constructor() {
    super();
    provide(this, "form", computed(() => this.#form.value));
  }

  /** The data client fields inside use (selects load options through it). */
  get data(): UiDataClient | null {
    return this.#data.peek();
  }
  set data(client: UiDataClient | null) {
    const first = this.#data.peek() === null;
    this.#data.value = client;
    if (first && client) provide(this, "data", computed(() => this.#data.value));
  }

  get form(): UiForm {
    return this.#form.peek();
  }

  get schema(): UiSchema | undefined {
    return this.#schema;
  }
  set schema(s: UiSchema | undefined) {
    this.#schema = s;
    this.#rebuild();
  }

  get value(): unknown {
    return this.form.value.peek();
  }
  set value(v: unknown) {
    this.#value = v;
    this.form.reset(v);
  }

  get registry(): UiRegistry {
    return this.#registry;
  }
  set registry(r: UiRegistry) {
    this.#registry = r;
    this.#rebuild();
  }

  connectedCallback(): void {
    this.classList.add("ui-form");
    this.addEventListener("submit", this.#onSubmit);
    this.addEventListener("keydown", this.#onKey);
    this.#render();
  }

  disconnectedCallback(): void {
    this.removeEventListener("submit", this.#onSubmit);
    this.removeEventListener("keydown", this.#onKey);
    this.#cleanups.splice(0).forEach((c) => c());
  }

  /** Validates and saves. Resolves to whether it saved. */
  async submit(): Promise<boolean> {
    const form = this.form;
    const r = await form.submit(async (data) => (this.save ? await this.save(data) : data));
    if (!r.ok) {
      this.#announce(r.errors);
      this.dispatchEvent(new CustomEvent("ui-invalid", { detail: { errors: r.errors }, bubbles: true }));
      this.#focusFirstError(r.errors);
      return false;
    }
    this.#status.textContent = t(localeOf(this), "ui.form.saved");
    this.dispatchEvent(new CustomEvent("ui-submit", { detail: { data: form.value.peek(), result: r.result }, bubbles: true }));
    return true;
  }

  reset(): void {
    this.form.reset();
    this.#status.textContent = "";
  }

  /** Shows every error now; returns them. */
  validate(): UiError[] {
    this.form.touchAll();
    return [...this.form.errors.peek()];
  }

  #rebuild(): void {
    const opts = { registry: this.#registry, value: this.#value ?? this.form.value.peek() };
    this.#form.value = createForm(this.#schema ? { ...opts, schema: this.#schema } : opts);
    if (this.isConnected) this.#render();
  }

  #render(): void {
    this.#cleanups.splice(0).forEach((c) => c());
    const hasOwnChildren = !this.#generated && this.children.length > 0;
    if (hasOwnChildren || !this.#schema) {
      this.#status ??= el("p", { class: "ui-form__status" });
      return;
    }
    const locale = localeOf(this);
    const body = el("form", { class: "ui-form__body", noValidate: true });
    const fields = el("div", { class: "ui-form__fields" });
    fields.append(renderFields(this.#schema));
    const save = el("button", { type: "submit", class: "ui-button ui-form__button", value: "save" }, t(locale, "ui.form.save"));
    save.dataset["uiPrimary"] = "";
    const reset = el("button", { type: "button", class: "ui-button ui-form__button" }, t(locale, "ui.form.reset"));
    reset.addEventListener("click", () => this.reset());
    this.#status = el("p", { class: "ui-form__status" });
    this.#status.setAttribute("role", "status");
    const actions = el("div", { class: "ui-form__actions" }, save, reset, this.#status);
    body.append(fields, actions);
    this.replaceChildren(body);
    this.#generated = true;
    this.#cleanups.push(
      effect(() => {
        const form = this.#form.value;
        // Disabled-but-focusable: a screen reader still finds Save and hears why it is off.
        const off = !form.canSave.value;
        save.setAttribute("aria-disabled", String(off));
        reset.setAttribute("aria-disabled", String(!form.dirty.value));
        save.textContent = t(locale, form.submitting.value ? "ui.form.saving" : "ui.form.save");
        if (form.dirty.value) untrack(() => (this.#status.textContent = ""));
      }),
    );
  }

  #announce(errors: readonly UiError[]): void {
    const count = new Set(errors.map((e) => e.path)).size;
    this.#status.textContent = t(localeOf(this), "ui.form.errors", { count });
  }

  #focusFirstError(errors: readonly UiError[]): void {
    for (const field of this.querySelectorAll<HTMLElement>("[path]")) {
      if (field.hidden || !errors.some((e) => e.path === field.getAttribute("path"))) continue;
      // A field on a closed tab: open every tab around it first.
      for (let at = field.closest("ui-tabs"); at; at = at.parentElement?.closest("ui-tabs") ?? null) {
        (at as HTMLElement & { reveal?(n: Node): boolean }).reveal?.(field);
      }
      field.querySelector<HTMLElement>("input, textarea, select, [tabindex]")?.focus();
      return;
    }
  }

  #onSubmit = (e: Event): void => {
    e.preventDefault();
    const submitter = (e as SubmitEvent).submitter;
    if (submitter?.getAttribute("aria-disabled") === "true" && !this.form.dirty.peek()) return;
    void this.submit();
  };

  #onKey = (e: KeyboardEvent): void => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
      e.preventDefault();
      void this.submit();
    }
  };
}

if (!customElements.get("ui-form")) customElements.define("ui-form", UiFormElement);
