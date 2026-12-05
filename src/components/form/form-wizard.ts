/**
 * The wizard <ui-form> draws for a schema with `x-ui-steps` (components.md 3.3):
 * - <ui-steps> on top, one panel of fields per step, Back / Next, and Save on the last step.
 * - Next checks only the fields of the step it leaves (and shows their errors); Back checks
 *   nothing and loses nothing: every panel stays in the DOM, the draft is the form's.
 * - A step whose `visibleWhen` is false is left out of the bar and skipped by Back / Next, and
 *   its fields are not checked or sent (schema/steps.ts).
 * - Done steps in the bar are buttons back to them.
 */
import { effect, signal, untrack, type UiCleanup, type UiReadonlySignal } from "../../core/signal.ts";
import { el } from "../../dom/field-element.ts";
import { t } from "../../dom/i18n.ts";
import { renderNames } from "../../dom/render.ts";
import { escapeToken } from "../../schema/pointer.ts";
import { stepFields, stepTaken, stepsOf } from "../../schema/steps.ts";
import type { UiSchema } from "../../schema/types.ts";
import type { UiForm } from "../../form/form.ts";
import type { UiStep } from "../steps/ui-steps.ts";
import "../steps/ui-steps.ts";

export class UiFormWizard {
  readonly bar: HTMLElement & { steps: UiStep[] };
  readonly panels: HTMLElement[];
  readonly back: HTMLButtonElement;
  readonly next: HTMLButtonElement;
  /** Index into every step (taken or not) of the one shown. */
  readonly #at = signal(0);
  readonly #failed = signal<ReadonlySet<number>>(new Set());
  readonly #paths: string[][];
  readonly #form: UiReadonlySignal<UiForm>;
  readonly #titles: string[];

  constructor(schema: UiSchema, form: UiReadonlySignal<UiForm>, locale: string) {
    this.#form = form;
    const steps = stepsOf(schema) ?? [];
    const names = stepFields(schema);
    this.#titles = steps.map((s) => t(locale, s.title));
    this.#paths = names.map((list) => list.map((n) => `/${escapeToken(n)}`));
    this.bar = document.createElement("ui-steps") as HTMLElement & { steps: UiStep[] };
    this.bar.setAttribute("clickable", "");
    this.bar.addEventListener("ui-step", (e) => {
      const n = (e as CustomEvent<{ index: number }>).detail.index;
      const target = this.#taken()[n - 1];
      if (target !== undefined) this.#at.value = target;
    });
    this.panels = names.map((list, i) => {
      const panel = el("section", { class: "ui-form__fields ui-form__step" });
      panel.setAttribute("aria-label", this.#titles[i] ?? "");
      panel.append(renderNames(schema, schema, "", list));
      return panel;
    });
    this.back = el("button", { type: "button", class: "ui-button ui-form__button" }, t(locale, "ui.form.back"));
    this.next = el("button", { type: "button", class: "ui-button ui-form__button" }, t(locale, "ui.form.next"));
    this.next.dataset["uiPrimary"] = "";
    for (const b of [this.back, this.next]) {
      // Pressing the button does not blur the field being typed in: the blur would show that
      // field's error, push the buttons down, and the click would land beside them. The step
      // change moves focus itself.
      b.addEventListener("mousedown", (e) => e.preventDefault());
    }
    this.back.addEventListener("click", () => this.go(-1));
    this.next.addEventListener("click", () => this.go(1));
  }

  /** Whether the step shown is the last one taken (Save instead of Next). */
  get atLast(): boolean {
    const taken = untrack(() => this.#taken());
    return taken[taken.length - 1] === this.#at.peek();
  }

  /** Back (-1) or Next (+1). Next stays put, showing the errors, when the step has any. */
  go(by: -1 | 1): boolean {
    const at = this.#at.peek();
    if (by === 1) {
      const errors = this.#form.peek().validatePaths(this.#paths[at] ?? []);
      const failed = new Set(this.#failed.peek());
      if (errors.length) failed.add(at);
      else failed.delete(at);
      this.#failed.value = failed;
      if (errors.length) {
        this.#focus(errors.map((e) => e.path));
        return false;
      }
    }
    const taken = untrack(() => this.#taken());
    const to = taken[taken.indexOf(at) + by];
    if (to === undefined) return false;
    this.#at.value = to;
    queueMicrotask(() => this.panels[to]?.querySelector<HTMLElement>("input, textarea, select, button, [tabindex]")?.focus());
    return true;
  }

  /** The step shown (0-based); set it to show another (drawn again in a new language). */
  get step(): number {
    return this.#at.peek();
  }
  set step(i: number) {
    if (i >= 0 && i < this.panels.length) this.#at.value = i;
  }

  /** Shows the step holding `node` (an error found on submit). */
  reveal(node: Node): boolean {
    const i = this.panels.findIndex((p) => p.contains(node));
    if (i < 0) return false;
    this.#at.value = i;
    return true;
  }

  /** Keeps the bar, the panels and the buttons in step with the form; returns the cleanup. */
  watch(save: HTMLElement): UiCleanup {
    return effect(() => {
      const taken = this.#taken();
      let at = this.#at.value;
      // The step shown was skipped by a change: go to the nearest taken one before it.
      if (!taken.includes(at)) at = [...taken].reverse().find((i) => i < at) ?? taken[0] ?? 0;
      untrack(() => (this.#at.value = at));
      const failed = this.#failed.value;
      this.bar.steps = taken.map((i) => ({ label: this.#titles[i] ?? "", ...(failed.has(i) ? { error: true } : {}) }));
      this.bar.setAttribute("current", String(taken.indexOf(at) + 1));
      this.panels.forEach((p, i) => (p.hidden = i !== at));
      const last = taken[taken.length - 1] === at;
      this.back.hidden = taken[0] === at;
      this.next.hidden = last;
      save.hidden = !last;
    });
  }

  #taken(): number[] {
    const form = this.#form.value;
    const value = form.value.value;
    const steps = stepsOf(form.schema) ?? [];
    return steps.flatMap((s, i) => (stepTaken(s, value, form.registry) ? [i] : []));
  }

  #focus(paths: string[]): void {
    const panel = this.panels[this.#at.peek()];
    for (const field of panel?.querySelectorAll<HTMLElement>("[path]") ?? []) {
      if (!paths.includes(field.getAttribute("path") ?? "")) continue;
      field.querySelector<HTMLElement>("input, textarea, select, [tabindex]")?.focus();
      return;
    }
  }
}
