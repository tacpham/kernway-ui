/**
 * `x-ui-steps` (a wizard, components.md 3.3): the properties of an object split into steps, in
 * order. A step with `visibleWhen` that is false is skipped, and its fields count as hidden: not
 * required, not validated, not sent. Both the client and the server read it from here.
 */
import { evaluate } from "./condition.ts";
import type { UiCondition, UiRegistry, UiSchema } from "./types.ts";

export interface UiStepSpec {
  title: string;
  /** Property names of the object; properties no step names go into the first step. */
  fields: string[];
  visibleWhen?: UiCondition;
}

/** The steps of an object schema, or null when it has none. */
export function stepsOf(s: UiSchema | undefined): UiStepSpec[] | null {
  const steps = s?.["x-ui-steps"];
  return Array.isArray(steps) && steps.length > 0 ? (steps as UiStepSpec[]) : null;
}

/** Whether step `step` is taken for this data. */
export function stepTaken(step: UiStepSpec, root: unknown, registry: UiRegistry = {}): boolean {
  return step.visibleWhen === undefined || evaluate(step.visibleWhen, root, registry);
}

/** Names of the properties of `s` that sit in a skipped step. */
export function skippedFields(s: UiSchema | undefined, root: unknown, registry: UiRegistry = {}): Set<string> {
  const out = new Set<string>();
  for (const step of stepsOf(s) ?? []) if (!stepTaken(step, root, registry)) for (const f of step.fields) out.add(f);
  return out;
}

/** Each step's property names, unnamed properties added to the first. */
export function stepFields(s: UiSchema): string[][] {
  const steps = stepsOf(s) ?? [];
  const named = new Set(steps.flatMap((t) => t.fields));
  const rest = Object.keys(s.properties ?? {}).filter((n) => !named.has(n));
  return steps.map((t, i) => (i === 0 ? [...t.fields, ...rest] : [...t.fields]));
}
