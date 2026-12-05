/**
 * Checks of a field that cannot run on the draft alone (components.md 3.2, acceptance C7), made
 * while the person types:
 *
 * - `"x-ui-unique": true`: the server is asked whether the value is used already
 *   (`POST /{resource}/validate`, backend-contract.md 11), through the form's data client.
 * - `"x-ui-asyncValidate": { "fn": "uniqueCode", "debounce": 400 }`: the registry's rule `fn`, which may
 *   return a promise; without `fn`, the server as above.
 *
 * One request per pause (`debounce`, default 400 ms), the one before it cancelled; none for an empty
 * value or the record's own. The errors show under the field at once and hold Save back; a change of
 * the value drops them. The server still checks on save.
 */
import { effect, type UiCleanup } from "../../core/signal.ts";
import type { UiDataClient } from "../../data/client.ts";
import type { UiId } from "../../data/types.ts";
import type { UiForm } from "../../form/form.ts";
import { getAt } from "../../schema/pointer.ts";
import type { UiError, UiRegistry, UiSchema } from "../../schema/types.ts";

export function followChecks(form: UiForm, schema: UiSchema, registry: UiRegistry, data: () => UiDataClient | null): UiCleanup[] {
  const resource = (schema as Record<string, unknown>)["resource"] as string | undefined;
  return Object.entries(schema.properties ?? {}).flatMap(([name, p]) => {
    const spec = p["x-ui-asyncValidate"] as { fn?: string; debounce?: number } | undefined;
    if (!spec && !p["x-ui-unique"]) return [];
    const path = `/${name}`;
    const rule = spec?.fn ? registry.rules?.[spec.fn] : undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let running: AbortController | null = null;
    const stop = effect(() => {
      const value = form.field(path).value.value;
      clearTimeout(timer);
      running?.abort();
      const own = getAt(form.initial.peek(), path);
      if (value === undefined || value === null || value === "" || value === own) return;
      timer = setTimeout(async () => {
        const ask = (running = new AbortController());
        let errors: UiError[] = [];
        try {
          if (rule) {
            const r = await rule(value, { path, root: form.value.peek(), get: (at) => getAt(form.value.peek(), at) });
            errors = (Array.isArray(r) ? r : r ? [r] : []).map((e) => ({ path, code: e.code ?? spec?.fn ?? "x-ui-asyncValidate", ...(e.params ? { params: e.params } : {}) }));
          } else {
            const client = data();
            if (!resource || !client) return;
            const id = getAt(form.initial.peek(), "/id") as UiId | undefined;
            errors = (await client.check(resource, { fields: [path], data: form.output(), ...(id !== undefined ? { id } : {}) }, ask.signal)).filter((e) => e.path === path);
          }
        } catch {
          // Unreachable or refused: the save will say.
          return;
        }
        if (!ask.signal.aborted && form.field(path).value.peek() === value) form.setChecked(path, errors);
      }, spec?.debounce ?? 400);
    });
    return [stop, () => (clearTimeout(timer), running?.abort())];
  });
}
