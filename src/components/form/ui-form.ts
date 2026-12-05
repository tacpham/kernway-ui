/**
 * <ui-form>: owns a UiForm and gives it to every field inside through context.
 *
 *   form.schema = customerSchema;      // fields are drawn from it when the element has no children
 *   form.value = record;               // the record to edit (never mutated)
 *   form.save = (data) => api.put(…);  // optional; throw UiProblem(422, errors) for field errors
 *
 * Without children it renders the fields from the schema, then Save / Reset; a schema with
 * `x-ui-steps` becomes a wizard (form-wizard.ts: a step bar, Back / Next, Save on the last step). With children (a page
 * written by hand) it renders nothing: the fields inside find it on their own.
 *   form.data = new UiDataClient(adapter);  // for selects with `x-ui-options.resource`
 * Events: `ui-submit` { data, result } after a save, `ui-invalid` { errors } when submit stops.
 * Commands (architecture.md 4, channel 5): `submit()`, `reset()`, `validate()`, `confirmLeave()`.
 * Ctrl/Cmd+S saves.
 *
 * Unsaved changes are not lost by accident:
 * - Closing or reloading the tab with changes asks first (the browser's own question); `no-guard`
 *   turns this off. An app's router asks with `await form.confirmLeave()` before it moves on.
 * - `draft-key="order-42"` keeps the changes on this device as they are typed. Coming back to the
 *   form offers to restore them, and warns when the record changed on the server since. Saving,
 *   Reset or Discard drops the draft.
 */
import { followColumns, type UiFormCols } from "./form-columns.ts";
import { computed, effect, signal, untrack, type UiCleanup } from "../../core/signal.ts";
import { createForm, type UiForm } from "../../form/form.ts";
import type { UiError, UiRegistry, UiSchema } from "../../schema/types.ts";
import { consume, provide } from "../../dom/context.ts";
import { uiCommands } from "../../dom/command.ts";
import { el } from "../../dom/field-element.ts";
import { onLocaleChange, localeOf, t, textsStamp } from "../../dom/i18n.ts";
import { clearDraft, draftOffer, loadDraft, saveDraft } from "../../form/drafts.ts";
import { uiConfirm } from "../confirm/ui-confirm.ts";
import "../alert/ui-alert.ts";
import { renderFields, renderNames } from "../../dom/render.ts";
import { uiAutoload } from "../../dom/loader.ts";
import { stepsOf } from "../../schema/steps.ts";
import { UiFormWizard } from "./form-wizard.ts";
import { followChecks } from "./form-checks.ts";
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
import "../repeater/ui-repeater.ts";
import type { UiDataClient } from "../../data/client.ts";
import { defaultsOf } from "./defaults.ts";

export class UiFormElement extends HTMLElement {
  /** Commands it answers to (`command="--submit"`, architecture.md 4.5). */
  static readonly commands = ["submit", "reset", "validate"];
  readonly #form = signal<UiForm>(createForm());
  readonly #data = signal<UiDataClient | null>(null);
  #schema: UiSchema | undefined;
  #value: unknown;
  #registry: UiRegistry = {};
  #roles: readonly string[] = [];
  /** Set on the element itself: a `<ui-context>` above does not replace them. */
  #own = { registry: false, roles: false };
  #fromContext: UiCleanup[] = [];
  /** The data client of the nearest `<ui-context>` (or form) above, when none was given. */
  #ctxData: UiDataClient | null = null;
  #connecting = false;
  #generated = false;
  #cleanups: UiCleanup[] = [];
  #stopLocale: () => void = () => {};
  #drawnIn = "";
  #status!: HTMLElement;
  #draftTimer: ReturnType<typeof setTimeout> | undefined;
  #offer: HTMLElement | null = null;
  #wizard: UiFormWizard | null = null;

  /** Saves the data; without it, `ui-submit` carries the data and the form takes it as saved. */
  save: ((data: unknown) => unknown) | undefined;

  constructor() {
    super();
    provide(this, "form", computed(() => this.#form.value));
    uiCommands(this, { submit: () => this.submit(), reset: () => this.reset(), validate: () => this.validate() });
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
    this.#offerDraft();
  }

  get registry(): UiRegistry {
    return this.#registry;
  }
  set registry(r: UiRegistry) {
    this.#own.registry = true;
    this.#registry = r;
    this.#rebuild();
  }

  /** The person's roles (`x-ui-roles`); default those of the nearest `<ui-context>`. */
  get roles(): readonly string[] {
    return this.#roles;
  }
  set roles(r: readonly string[]) {
    this.#own.roles = true;
    this.#roles = r;
    this.form.roles = r;
  }

  /** Registry and roles from the nearest `<ui-context>`, for what the element was not given. */
  #context(): void {
    this.#fromContext.push(
      consume<UiDataClient | null>(this, "data", (d) => (this.#ctxData = d.peek())),
      consume<UiRegistry | null>(this, "registry", (r) => this.#fromContext.push(effect(() => {
        const next = r.value;
        if (this.#own.registry || !next || next === this.#registry) return;
        this.#registry = next;
        untrack(() => this.#rebuild());
      }))),
      consume<readonly string[] | null>(this, "roles", (r) => this.#fromContext.push(effect(() => {
        const next = r.value ?? [];
        if (this.#own.roles) return;
        this.#roles = next;
        untrack(() => (this.form.roles = next));
      }))),
    );
  }

  connectedCallback(): void {
    this.classList.add("ui-form");
    this.addEventListener("submit", this.#onSubmit);
    this.addEventListener("keydown", this.#onKey);
    addEventListener("beforeunload", this.#onLeave);
    addEventListener("pagehide", this.#flushDraft);
    // Another language: the fields are drawn again from the schema; the form's state is kept.
    this.#stopLocale = onLocaleChange(() => this.#relocalize());
    this.#connecting = true;
    this.#context();
    this.#connecting = false;
    this.#render();
    this.#offerDraft();
  }

  disconnectedCallback(): void {
    this.removeEventListener("submit", this.#onSubmit);
    this.removeEventListener("keydown", this.#onKey);
    removeEventListener("beforeunload", this.#onLeave);
    removeEventListener("pagehide", this.#flushDraft);
    this.#stopLocale();
    this.#flushDraft();
    this.#cleanups.splice(0).forEach((c) => c());
    this.#fromContext.splice(0).forEach((c) => c());
  }

  /**
   * Before leaving the form in the app (a router moving to another screen): true when there is
   * nothing unsaved, or the person agrees to discard it.
   */
  async confirmLeave(): Promise<boolean> {
    if (!this.form.dirty.peek()) return true;
    const locale = localeOf(this);
    const ok = await uiConfirm(this, {
      title: t(locale, "ui.form.leaveTitle"),
      message: t(locale, "ui.form.leaveMessage"),
      confirm: t(locale, "ui.form.discard"),
      cancel: t(locale, "ui.form.keepEditing"),
      danger: true,
    });
    if (ok) this.#dropDraft();
    return ok;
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
    this.#dropDraft();
    this.#status.textContent = t(localeOf(this), "ui.form.saved");
    this.dispatchEvent(new CustomEvent("ui-submit", { detail: { data: form.value.peek(), result: r.result }, bubbles: true }));
    return true;
  }

  reset(): void {
    this.form.reset();
    this.#dropDraft();
    this.#status.textContent = "";
  }

  /** Shows every error now; returns them. */
  validate(): UiError[] {
    this.form.touchAll();
    return [...this.form.errors.peek()];
  }

  get #draftKey(): string | null {
    return this.getAttribute("draft-key");
  }

  #storage(): Storage | null {
    try {
      return globalThis.localStorage ?? null;
    } catch {
      return null;
    }
  }

  /** Writes the draft now (leaving the page, or the form going away). */
  readonly #flushDraft = (): void => {
    clearTimeout(this.#draftTimer);
    this.#draftTimer = undefined;
    const key = this.#draftKey;
    const storage = this.#storage();
    if (!key || !storage) return;
    const form = this.form;
    saveDraft(storage, key, form.value.peek(), form.initial.peek());
  };

  #dropDraft(): void {
    clearTimeout(this.#draftTimer);
    this.#draftTimer = undefined;
    this.#offer?.remove();
    this.#offer = null;
    const key = this.#draftKey;
    const storage = this.#storage();
    if (key && storage) clearDraft(storage, key);
  }

  /** Offers to restore a draft kept for this form, if there is one that differs from the record. */
  #offerDraft(): void {
    const key = this.#draftKey;
    const storage = this.#storage();
    if (!key || !storage || !this.isConnected) return;
    this.#offer?.remove();
    this.#offer = null;
    const draft = loadDraft(storage, key);
    const form = this.form;
    const offer = draftOffer(draft, form.value.peek());
    if (offer === "none" || !draft) return;
    const locale = localeOf(this);
    const when = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(draft.savedAt);
    const box = document.createElement("ui-alert");
    box.className = "ui-form__draft";
    box.setAttribute("tone", offer === "conflict" ? "warning" : "info");
    box.setAttribute("heading", t(locale, "ui.form.draftFound", { when }));
    const restore = el("button", { type: "button", class: "ui-button", "data-ui-size": "small" }, t(locale, "ui.form.restore"));
    const discard = el("button", { type: "button", class: "ui-button", "data-ui-size": "small", "data-ui-quiet": "" }, t(locale, "ui.form.discard"));
    restore.addEventListener("click", () => {
      form.set("", structuredClone(draft.value));
      this.#offer?.remove();
      this.#offer = null;
    });
    discard.addEventListener("click", () => this.#dropDraft());
    box.append(
      el("p", {}, t(locale, offer === "conflict" ? "ui.form.draftConflict" : "ui.form.draftRestore")),
      el("div", { class: "ui-form__draft-actions" }, restore, discard),
    );
    this.#offer = box;
    this.prepend(box);
  }

  #rebuild(): void {
    // A form given no record is a new one: it starts from the schema's defaults (not dirty).
    const opts = { registry: this.#registry, roles: this.#roles, value: this.#value ?? this.form.value.peek() ?? defaultsOf(this.#schema) };
    this.#form.value = createForm(this.#schema ? { ...opts, schema: this.#schema } : opts);
    if (this.isConnected && !this.#connecting) this.#render();
  }

  /**
   * The texts of another language (a `lang` change, `addMessages`): the fields are made again (each
   * writes its schema texts through `t()`), bound to the same form, so values, changes, errors and
   * touched fields stay; the open tabs, the wizard's step and the focused field are kept too.
   */
  #relocalize(): void {
    if (!this.#generated || !this.isConnected || textsStamp(this) === this.#drawnIn) return;
    const tabs = [...this.querySelectorAll<HTMLElement & { selected: number }>("ui-tabs")].map((x) => x.selected);
    const step = this.#wizard?.step;
    const active = document.activeElement;
    const path = active && this.contains(active) ? active.closest(".ui-field")?.getAttribute("path") : null;
    const top = this.scrollTop;
    this.#render();
    this.querySelectorAll<HTMLElement & { selected: number }>("ui-tabs").forEach((x, i) => {
      if (tabs[i] !== undefined) x.selected = tabs[i]!;
    });
    if (step !== undefined && this.#wizard) this.#wizard.step = step;
    this.scrollTop = top;
    if (path !== null && path !== undefined) {
      const field = this.querySelector<HTMLElement>(`.ui-field[path="${CSS.escape(path)}"]`);
      // Once upgraded (a lazily loaded widget has no control yet).
      queueMicrotask(() => field?.querySelector<HTMLElement>("input:not([type='hidden']), textarea, select, button, [tabindex='0']")?.focus({ preventScroll: true }));
    }
  }

  #render(): void {
    this.#cleanups.splice(0).forEach((c) => c());
    const hasOwnChildren = !this.#generated && this.children.length > 0;
    if (hasOwnChildren || !this.#schema) {
      this.#status ??= el("p", { class: "ui-form__status" });
      this.#watchDraft();
      return;
    }
    const locale = localeOf(this);
    this.#drawnIn = textsStamp(this);
    const body = el("form", { class: "ui-form__body", noValidate: true });
    const wizard = (this.#wizard = stepsOf(this.#schema) ? new UiFormWizard(this.#schema, this.#form, locale) : null);
    // `x-ui-layout.aside`: these fields in a column of their own beside the others (a photo, colours).
    const aside = ((this.#schema["x-ui-layout"] as { aside?: string[] } | undefined)?.aside ?? []).filter((n) => this.#schema!.properties?.[n] !== undefined);
    const main = wizard ? [wizard.bar, ...wizard.panels] : [el("div", { class: "ui-form__fields" }, renderFields(this.#schema, this.#schema, "", new Set(aside)))];
    const fields = aside.length && !wizard ? [el("div", { class: "ui-form__split" }, el("div", { class: "ui-form__aside" }, renderNames(this.#schema, this.#schema, "", aside)), el("div", { class: "ui-form__main" }, ...main))] : main;
    const save = el("button", { type: "submit", class: "ui-button ui-form__button", value: "save" }, t(locale, "ui.form.save"));
    save.dataset["uiPrimary"] = "";
    const reset = el("button", { type: "button", class: "ui-button ui-form__button" }, t(locale, "ui.form.reset"));
    reset.addEventListener("click", () => this.reset());
    this.#status = el("p", { class: "ui-form__status" });
    this.#status.setAttribute("role", "status");
    const actions = wizard
      ? el("div", { class: "ui-form__actions" }, wizard.back, wizard.next, save, reset, this.#status)
      : el("div", { class: "ui-form__actions" }, save, reset, this.#status);
    body.append(...fields, actions);
    // Group and tab titles may be text keys of the app's (addMessages).
    for (const legend of body.querySelectorAll<HTMLElement>(".ui-form__legend")) legend.textContent = t(locale, legend.textContent ?? "");
    for (const tab of body.querySelectorAll<HTMLElement>("[data-ui-tab]")) tab.dataset["uiTab"] = t(locale, tab.dataset["uiTab"] ?? "");
    this.replaceChildren(body);
    this.#generated = true;
    // Widgets the form does not bring itself (color, rich text, file…) load as their fields appear.
    this.#cleanups.push(uiAutoload(body));
    // Columns declared by the schema (`x-ui-layout.cols`), else the stylesheet's.
    const cols = (this.#schema["x-ui-layout"] as { cols?: UiFormCols } | undefined)?.cols;
    if (cols !== undefined) this.#cleanups.push(followColumns(this, cols, body.querySelector<HTMLElement>(".ui-form__main") ?? this));
    if (wizard) this.#cleanups.push(wizard.watch(save));
    // A code already used, and other checks away from the draft, while the person types.
    this.#cleanups.push(...followChecks(this.form, this.#schema, this.#registry, () => this.#data.peek() ?? this.#ctxData));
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
    this.#watchDraft();
  }

  /** Keeps the draft up to date, a moment after typing stops. */
  #watchDraft(): void {
    this.#cleanups.push(
      effect(() => {
        this.#form.value.value.value;
        if (!this.#draftKey) return;
        clearTimeout(this.#draftTimer);
        this.#draftTimer = setTimeout(this.#flushDraft, 800);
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
      this.#wizard?.reveal(field);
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
    // Enter in a wizard's field moves on; only the last step saves.
    if (this.#wizard && !this.#wizard.atLast) {
      this.#wizard.go(1);
      return;
    }
    void this.submit();
  };

  readonly #onLeave = (e: BeforeUnloadEvent): void => {
    if (this.hasAttribute("no-guard") || !this.form.dirty.peek()) return;
    // The draft is written first, so it survives even if the person leaves anyway.
    this.#flushDraft();
    e.preventDefault();
  };

  #onKey = (e: KeyboardEvent): void => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
      e.preventDefault();
      void this.submit();
    }
  };
}

if (!customElements.get("ui-form")) customElements.define("ui-form", UiFormElement);
