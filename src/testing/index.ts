/**
 * kernway-ui/testing: helpers for an app's own tests (architecture.md 6.5).
 * - `formHarness`: a schema's form state, in Node or a browser.
 * - `mountScreen`: a real <ui-form> in a browser page, driven like a person would.
 * - `memoryAdapter`: a backend in memory, seeded with records.
 */
import { UiMemoryAdapter } from "../data/memory-adapter.ts";
import type { UiMemoryOptions } from "../data/memory-adapter.ts";
import type { UiRecord } from "../data/types.ts";

export { formHarness, type UiFormHarness, type UiFormHarnessOptions } from "./form-harness.ts";
export { mountScreen, type UiScreen, type UiScreenField, type UiScreenOptions } from "./screen.ts";

/** An in-memory backend: `{ orders: [...], customers: [...] }`. */
export function memoryAdapter(seed: Record<string, UiRecord[]>, opts?: UiMemoryOptions): UiMemoryAdapter {
  return new UiMemoryAdapter(seed, opts);
}
