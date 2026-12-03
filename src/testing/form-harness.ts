/**
 * Testing a form's schema and rules without a browser (`node --test`): the same form state the
 * widgets use, driven by path.
 *
 *   const f = formHarness(orderSchema, { value: { lines: [] }, registry });
 *   f.set("/customer", 5);
 *   await f.submit();
 *   f.expectError("/lines", "minItems");
 *
 * The `expect*` helpers throw an Error that names the path and what was found, so they work with
 * any test runner.
 */
import { untrack } from "../core/signal.ts";
import { createForm, type UiForm, type UiSubmitResult } from "../form/form.ts";
import type { UiError, UiRegistry, UiSchema } from "../schema/types.ts";

export interface UiFormHarnessOptions {
  value?: unknown;
  registry?: UiRegistry;
  validate?: (draft: unknown) => UiError[];
}

export interface UiFormHarness {
  readonly form: UiForm;
  /** Sets a value, as typing in its field would. */
  set(path: string, value: unknown): void;
  get(path: string): unknown;
  /** Every current error (shown or not yet). */
  errors(): UiError[];
  /** The errors of some paths only (a wizard step), shown as Next would. */
  step(paths: readonly string[]): UiError[];
  visible(path: string): boolean;
  required(path: string): boolean;
  readonly(path: string): boolean;
  /** What would be sent: hidden fields left out. */
  output(): unknown;
  /** Validates and "saves" through `save` (default: returns the data). */
  submit<R = unknown>(save?: (data: unknown) => R | Promise<R>): Promise<UiSubmitResult<R>>;
  expectError(path: string, code: string): void;
  /** No error at `path`, or none at all without a path. */
  expectNoError(path?: string): void;
}

const show = (errors: readonly UiError[]): string => (errors.length ? errors.map((e) => `${e.path || "/"} ${e.code}`).join(", ") : "none");

export function formHarness(schema: UiSchema, opts: UiFormHarnessOptions = {}): UiFormHarness {
  const form = createForm({ schema, ...opts });
  const errors = (): UiError[] => [...untrack(() => form.errors.value)];
  return {
    form,
    set: (path, value) => form.field(path).set(value),
    get: (path) => untrack(() => form.field(path).value.value),
    errors,
    step: (paths) => form.validatePaths(paths),
    visible: (path) => untrack(() => form.field(path).visible.value),
    required: (path) => untrack(() => form.field(path).required.value),
    readonly: (path) => untrack(() => form.field(path).readonly.value),
    output: () => form.output(),
    submit: (save) => form.submit(save ?? ((data) => data as never)),
    expectError(path, code) {
      const all = errors();
      if (!all.some((e) => e.path === path && e.code === code)) throw new Error(`expected error ${code} at ${path}; errors: ${show(all)}`);
    },
    expectNoError(path) {
      const all = errors().filter((e) => path === undefined || e.path === path);
      if (all.length) throw new Error(`expected no error${path ? ` at ${path}` : ""}; errors: ${show(all)}`);
    },
  };
}
