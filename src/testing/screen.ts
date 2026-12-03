/**
 * Testing a screen in a browser: a real <ui-form> mounted from a schema, driven the way a person
 * drives it (typing, choosing, ticking, Next, Save).
 *
 *   const s = await mountScreen(orderSchema, { adapter: memoryAdapter(seed) });
 *   await s.field("/customer").fill("Ann");
 *   await s.field("/kind").choose("A company");
 *   await s.submit();
 *   s.expectError("/lines", "minItems");
 *   s.unmount();
 *
 * Components are loaded on first use (the module imports none at the top), so importing
 * "kernway-ui/testing" in Node stays safe.
 */
import { UiDataClient } from "../data/client.ts";
import type { UiAdapter } from "../data/types.ts";
import type { UiForm } from "../form/form.ts";
import type { UiError, UiRegistry, UiSchema } from "../schema/types.ts";
import type { UiFormElement } from "../components/form/ui-form.ts";

export interface UiScreenOptions {
  value?: unknown;
  registry?: UiRegistry;
  /** Where selects load options; or give `data`. */
  adapter?: UiAdapter;
  data?: UiDataClient;
  /** What Save does (default: keeps the data). */
  save?: (data: unknown) => unknown;
  /** Where the form goes (default: document.body). */
  container?: HTMLElement;
}

export interface UiScreenField {
  readonly element: HTMLElement;
  /** Types `text` into the field's input, then leaves it (so its error shows). */
  fill(text: string): Promise<void>;
  /** Picks the radio, option or segment whose text is `label`. */
  choose(label: string): Promise<void>;
  /** Ticks (or unticks) a checkbox or switch. */
  check(on?: boolean): Promise<void>;
  /** The error text shown under the field ("" when none). */
  readonly shownError: string;
}

export interface UiScreen {
  readonly element: UiFormElement;
  readonly form: UiForm;
  field(path: string): UiScreenField;
  /** A button of the form by its text ("Next", "Back", "Save"); clicks it. */
  press(text: string): Promise<void>;
  /** Validates and saves, as Save does; resolves to whether it saved. */
  submit(): Promise<boolean>;
  expectError(path: string, code: string): void;
  expectNoError(path?: string): void;
  unmount(): void;
}

/** Lets effects and the next frame's DOM writes run. */
const settle = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
/** `find()` once it returns something, waiting up to `ms` (options that load when a list opens). */
async function waitFor<T>(find: () => T | undefined, ms = 2000): Promise<T | undefined> {
  for (const end = Date.now() + ms; ; await settle()) {
    const found = find();
    if (found !== undefined || Date.now() > end) return found;
  }
}
const textOf = (el: Element): string => (el.getAttribute("aria-label") ?? ((el as HTMLInputElement).labels?.[0]?.textContent || el.textContent) ?? "").trim();
const show = (errors: readonly UiError[]): string => (errors.length ? errors.map((e) => `${e.path || "/"} ${e.code}`).join(", ") : "none");

export async function mountScreen(schema: UiSchema, opts: UiScreenOptions = {}): Promise<UiScreen> {
  const { UiFormElement } = await import("../components/form/ui-form.ts");
  const element = new UiFormElement();
  element.setAttribute("no-guard", "");
  if (opts.registry) element.registry = opts.registry;
  element.schema = schema;
  if (opts.value !== undefined) element.value = opts.value;
  const data = opts.data ?? (opts.adapter ? new UiDataClient(opts.adapter) : null);
  if (data) element.data = data;
  if (opts.save) element.save = opts.save;
  (opts.container ?? document.body).append(element);
  await settle();

  const errors = (): UiError[] => [...element.form.errors.peek()];
  const field = (path: string): UiScreenField => {
    const el = element.querySelector<HTMLElement>(`[path="${CSS.escape(path)}"]`);
    if (!el) throw new Error(`no field at ${path}`);
    return {
      element: el,
      async fill(text) {
        const input = el.querySelector<HTMLInputElement | HTMLTextAreaElement>("input:not([type=radio], [type=checkbox]), textarea");
        if (!input) throw new Error(`the field at ${path} has no text input`);
        input.focus();
        input.value = text;
        input.dispatchEvent(new Event("input", { bubbles: true }));
        input.dispatchEvent(new Event("change", { bubbles: true }));
        input.blur();
        await settle();
      },
      async choose(label) {
        const find = (): HTMLElement | undefined =>
          [...el.querySelectorAll<HTMLElement>("input[type=radio], [role=radio], [role=option], option")].find((o) => textOf(o) === label);
        let option = find();
        const combo = el.querySelector<HTMLElement>("[role=combobox]");
        if (!option && combo) {
          combo.click();
          option = await waitFor(find);
        }
        if (!option) throw new Error(`the field at ${path} has no choice "${label}"`);
        if (option instanceof HTMLOptionElement) {
          const select = option.closest("select") as HTMLSelectElement;
          select.value = option.value;
          select.dispatchEvent(new Event("change", { bubbles: true }));
        } else option.click();
        await settle();
      },
      async check(on = true) {
        const box = el.querySelector<HTMLElement>("input[type=checkbox], [role=switch]");
        if (!box) throw new Error(`the field at ${path} has no checkbox`);
        const checked = box instanceof HTMLInputElement ? box.checked : box.getAttribute("aria-checked") === "true";
        if (checked !== on) box.click();
        await settle();
      },
      get shownError() {
        return el.querySelector(".ui-field__error")?.textContent?.trim() ?? "";
      },
    };
  };

  return {
    element,
    form: element.form,
    field,
    async press(text) {
      const button = [...element.querySelectorAll<HTMLButtonElement>("button")].find((b) => !b.hidden && b.textContent?.trim() === text);
      if (!button) throw new Error(`no button "${text}"`);
      button.click();
      await settle();
    },
    async submit() {
      const ok = await element.submit();
      await settle();
      return ok;
    },
    expectError(path, code) {
      const all = errors();
      if (!all.some((e) => e.path === path && e.code === code)) throw new Error(`expected error ${code} at ${path}; errors: ${show(all)}`);
    },
    expectNoError(path) {
      const all = errors().filter((e) => path === undefined || e.path === path);
      if (all.length) throw new Error(`expected no error${path ? ` at ${path}` : ""}; errors: ${show(all)}`);
    },
    unmount: () => element.remove(),
  };
}
