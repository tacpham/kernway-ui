/**
 * Form state without the DOM (architecture.md 5.3): a draft copied from the record, one signal per
 * path, dirty / touched / errors, server errors (422) on their fields, arrays (repeater) and
 * steps (wizard). `<ui-form>` and the widgets render it; a hand-written page can use it directly,
 * with or without a schema (roadmap F5).
 *
 * - The record passed in is never changed: every edit makes a new draft (structural sharing),
 *   so cancelling is dropping the draft.
 * - A field's signals only notify when *its* value changes: typing in /name does not re-run
 *   anything that reads /email.
 * - Errors are computed from the whole draft (the same `validate` the server runs), shown per
 *   field only once it is touched; `submit` touches everything.
 */
import { UiProblem } from "../core/problem.ts";
import { batch, computed, signal, untrack, type UiReadonlySignal, type UiSignal } from "../core/signal.ts";
import { schemaAt } from "../schema/at.ts";
import { skippedFields } from "../schema/steps.ts";
import { evaluate, jsonEqual } from "../schema/condition.ts";
import { escapeToken, getAt, parsePointer, setAt } from "../schema/pointer.ts";
import type { UiError, UiRegistry, UiSchema } from "../schema/types.ts";
import { validate as validateSchema } from "../schema/validate.ts";
import { derive, derivedFields } from "./derive.ts";

export interface UiFormOptions {
  /** The data schema; without one the form still tracks values, dirty and touched (F5). */
  schema?: UiSchema;
  /** The record being edited (or the defaults of a new one). Never mutated. */
  value?: unknown;
  /** Named rules and conditions the schema calls. */
  registry?: UiRegistry;
  /** Extra checks (or the only ones, without a schema): errors of the whole draft. */
  validate?: (draft: unknown) => UiError[];
  /** The person's roles, for `x-ui-roles` (default none: no field is hidden or locked by role). */
  roles?: readonly string[];
}

export interface UiField {
  readonly path: string;
  /** The sub-schema of this path, when the form has a schema that describes it. */
  readonly schema: UiSchema | undefined;
  readonly value: UiReadonlySignal<unknown>;
  set(value: unknown): void;
  /** The first error at this path (client or server), whether or not it is shown yet. */
  readonly error: UiReadonlySignal<UiError | null>;
  /** The error to show: only after the field was touched (or the form submitted). */
  readonly shownError: UiReadonlySignal<UiError | null>;
  readonly touched: UiReadonlySignal<boolean>;
  readonly dirty: UiReadonlySignal<boolean>;
  readonly visible: UiReadonlySignal<boolean>;
  readonly required: UiReadonlySignal<boolean>;
  readonly readonly: UiReadonlySignal<boolean>;
  /** Marks the field touched (a widget calls it on blur). */
  touch(): void;
}

export interface UiArrayField {
  readonly path: string;
  /** One stable key per row, for keyed rendering: keys move with their rows. */
  readonly keys: UiReadonlySignal<readonly number[]>;
  readonly length: UiReadonlySignal<number>;
  add(row?: unknown, at?: number): void;
  remove(index: number): void;
  move(from: number, to: number): void;
  duplicate(index: number): void;
}

export { UiProblem };

export type UiSubmitResult<R> = { ok: true; result: R } | { ok: false; errors: UiError[] };

const within = (path: string, prefix: string): boolean => prefix === "" || path === prefix || path.startsWith(`${prefix}/`);
const errorKey = (e: UiError | null): string => (e ? JSON.stringify([e.path, e.code, e.params ?? null]) : "");

/** A computed error that keeps the same object while the error is the same, so readers are not woken. */
function stableError(fn: () => UiError | null): UiReadonlySignal<UiError | null> {
  let last: UiError | null = null;
  return computed(() => {
    const next = fn();
    if (errorKey(next) !== errorKey(last)) last = next;
    return last;
  });
}

export class UiForm {
  readonly schema: UiSchema | undefined;
  readonly registry: UiRegistry;
  readonly #extra: ((draft: unknown) => UiError[]) | undefined;
  readonly #draft: UiSignal<unknown>;
  readonly #initial: UiSignal<unknown>;
  readonly #touched = signal<ReadonlySet<string>>(new Set());
  readonly #all = signal(false);
  readonly #server = signal<readonly UiError[]>([]);
  /** Errors of checks that ran away from the draft (a code already used), by path. */
  readonly #checks = signal<readonly UiError[]>([]);
  readonly #submitting = signal(false);
  readonly #holds = signal<readonly UiError[]>([]);
  readonly #fields = new Map<string, UiField>();
  readonly #arrays = new Map<string, { field: UiArrayField; keys: UiSignal<readonly number[]> }>();
  readonly #roles: UiSignal<readonly string[]>;
  readonly #derived: ReturnType<typeof derivedFields>;
  /** Paths the person set: an `x-ui-default` no longer follows its source there. */
  #byHand = new Set<string>();
  #nextKey = 0;

  /** The draft being edited. */
  readonly value: UiReadonlySignal<unknown>;
  /** The record the draft started from (after `reset` or a successful submit: the saved one). */
  readonly initial: UiReadonlySignal<unknown>;
  /** Client errors of the draft (fields hidden by `x-ui-visibleWhen` are not checked). */
  readonly clientErrors: UiReadonlySignal<readonly UiError[]>;
  /** Client errors plus server errors that still apply. */
  readonly errors: UiReadonlySignal<readonly UiError[]>;
  readonly valid: UiReadonlySignal<boolean>;
  readonly dirty: UiReadonlySignal<boolean>;
  /** Save is enabled only when dirty and valid (roadmap F1), and not while saving. */
  readonly canSave: UiReadonlySignal<boolean>;
  readonly submitting: UiReadonlySignal<boolean>;

  constructor(opts: UiFormOptions = {}) {
    this.schema = opts.schema;
    this.registry = opts.registry ?? {};
    this.#extra = opts.validate;
    this.#roles = signal(opts.roles ?? []);
    this.#derived = this.schema ? derivedFields(this.schema) : [];
    const value = this.#derive(undefined, opts.value);
    this.#draft = signal(value);
    this.#initial = signal(value);
    this.value = computed(() => this.#draft.value);
    this.initial = computed(() => this.#initial.value);
    this.clientErrors = computed(() => {
      const draft = this.#draft.value;
      const out = this.schema ? validateSchema(this.schema, draft ?? {}, this.registry) : [];
      const mine = this.#roles.value.length ? out.filter((e) => !this.#byRole(e.path, "hidden")) : out;
      const all = this.#extra ? [...mine, ...this.#extra(draft)] : mine;
      const holds = this.#holds.value;
      return holds.length ? [...all, ...holds] : all;
    });
    this.errors = computed(() => [...this.clientErrors.value, ...this.#server.value, ...this.#checks.value]);
    this.valid = computed(() => this.errors.value.length === 0);
    this.dirty = computed(() => !jsonEqual(this.#draft.value, this.#initial.value));
    this.submitting = computed(() => this.#submitting.value);
    this.canSave = computed(() => this.dirty.value && this.valid.value && !this.#submitting.value);
  }

  get(path: string): unknown {
    return getAt(this.#draft.value, path);
  }

  /** Sets the value at `path`. Server errors at or under it are dropped: they were about the old value. */
  set(path: string, value: unknown): void {
    parsePointer(path);
    batch(() => {
      const draft = untrack(() => this.#draft.value);
      this.#byHand.add(path);
      this.#draft.value = this.#derive(draft, setAt(draft ?? (/^\/(0|[1-9]\d*)(\/|$)/.test(path) ? [] : {}), path, value));
      const server = untrack(() => this.#server.value);
      if (server.some((e) => within(e.path, path) || within(path, e.path))) {
        this.#server.value = server.filter((e) => !within(e.path, path) && !within(path, e.path));
      }
      if (untrack(() => this.#checks.value).some((e) => within(e.path, path))) this.#checks.value = this.#checks.peek().filter((e) => !within(e.path, path));
      this.#syncKeys(path);
    });
  }

  /**
   * The outcome of a check of `path` made elsewhere (`x-ui-unique`, `x-ui-asyncValidate`): its errors
   * replace the earlier ones of that path and show at once; a change of the value drops them.
   */
  setChecked(path: string, errors: readonly UiError[]): void {
    batch(() => {
      this.#checks.value = [...this.#checks.peek().filter((e) => e.path !== path), ...errors.map((e) => ({ ...e, path }))];
      if (errors.length) this.touch(path);
    });
  }

  touch(path: string): void {
    const t = untrack(() => this.#touched.value);
    if (!t.has(path)) this.#touched.value = new Set([...t, path]);
  }

  /** Forgets that `path` was touched (a value cleared by the form itself, not by the person). */
  untouch(path: string): void {
    const t = untrack(() => this.#touched.value);
    if (t.has(path)) this.#touched.value = new Set([...t].filter((p) => p !== path));
  }

  /** Shows every error, as on submit. */
  touchAll(): void {
    this.#all.value = true;
  }

  /** The field at `path`; the same object for the same path. */
  field(path: string): UiField {
    const known = this.#fields.get(path);
    if (known) return known;
    parsePointer(path);
    const sub = this.schema ? schemaAt(this.schema, path) : undefined;
    const value = computed(() => getAt(this.#draft.value, path));
    const error = stableError(() => this.errors.value.find((e) => e.path === path) ?? null);
    const touched = computed(() => this.#all.value || this.#touched.value.has(path));
    const visible = computed(() => this.#visible(path));
    const field: UiField = {
      path,
      schema: sub,
      value,
      set: (v) => this.set(path, v),
      error,
      shownError: computed(() => (touched.value ? error.value : null)),
      touched,
      dirty: computed(() => !jsonEqual(value.value, getAt(this.#initial.value, path))),
      visible,
      required: computed(() => visible.value && this.#required(path, sub)),
      readonly: computed(() => this.#readonly(path)),
      touch: () => this.touch(path),
    };
    this.#fields.set(path, field);
    return field;
  }

  /** The array at `path`, with row operations and stable row keys (repeater, lines of an order). */
  array(path: string): UiArrayField {
    const known = this.#arrays.get(path);
    if (known) return known.field;
    const rows = (): unknown[] => {
      const v = getAt(untrack(() => this.#draft.value), path);
      return Array.isArray(v) ? v : [];
    };
    const keys = signal<readonly number[]>(rows().map(() => this.#nextKey++));
    const write = (next: unknown[], nextKeys: number[]): void =>
      batch(() => {
        keys.value = nextKeys;
        this.set(path, next);
      });
    const field: UiArrayField = {
      path,
      keys: computed(() => keys.value),
      length: computed(() => keys.value.length),
      add: (row, at) => {
        const r = rows();
        const i = at === undefined ? r.length : Math.max(0, Math.min(at, r.length));
        const k = [...untrack(() => keys.value)];
        k.splice(i, 0, this.#nextKey++);
        write([...r.slice(0, i), row ?? this.#newRow(path), ...r.slice(i)], k);
      },
      remove: (index) => {
        const r = rows();
        if (index < 0 || index >= r.length) return;
        const k = [...untrack(() => keys.value)];
        k.splice(index, 1);
        write(r.filter((_, i) => i !== index), k);
        this.#shiftTouched(path, index, -1);
      },
      move: (from, to) => {
        const r = [...rows()];
        if (from < 0 || from >= r.length || to < 0 || to >= r.length || from === to) return;
        const k = [...untrack(() => keys.value)];
        r.splice(to, 0, ...r.splice(from, 1));
        k.splice(to, 0, ...k.splice(from, 1));
        write(r, k);
      },
      duplicate: (index) => {
        const r = rows();
        if (index < 0 || index >= r.length) return;
        field.add(structuredClone(r[index]), index + 1);
      },
    };
    this.#arrays.set(path, { field, keys });
    return field;
  }

  /** Puts server errors (422 `errors[]`) on their fields; each goes away when its field changes. */
  setServerErrors(errors: readonly UiError[]): void {
    batch(() => {
      this.#server.value = [...errors];
      this.#all.value = true;
    });
  }

  /** Errors under some paths (a wizard step); touches them so they show. */
  validatePaths(paths: readonly string[]): UiError[] {
    batch(() => paths.forEach((p) => this.touch(p)));
    return untrack(() => this.errors.value).filter((e) => paths.some((p) => within(e.path, p)));
  }

  /** The draft as it is sent: without the values of fields hidden by `x-ui-visibleWhen`. */
  output(): unknown {
    let out = untrack(() => this.#draft.value);
    if (!this.schema) return out;
    for (const path of this.#hiddenPaths(out, this.schema, "")) out = setAt(out, path, undefined);
    return out;
  }

  /** The person's roles (`x-ui-roles`): fields hidden or read-only for them follow at once. */
  get roles(): readonly string[] {
    return this.#roles.peek();
  }
  set roles(r: readonly string[]) {
    this.#roles.value = [...r];
  }

  /** Starts over from `value` (default: the current initial record): clean, untouched, no server errors. */
  reset(value: unknown = untrack(() => this.#initial.value)): void {
    this.#byHand = new Set();
    value = this.#derive(undefined, value);
    batch(() => {
      this.#initial.value = value;
      this.#draft.value = value;
      this.#touched.value = new Set();
      this.#all.value = false;
      this.#server.value = [];
      this.#checks.value = [];
      for (const [path, a] of this.#arrays) {
        const v = getAt(value, path);
        a.keys.value = (Array.isArray(v) ? v : []).map(() => this.#nextKey++);
      }
    });
  }

  /**
   * Holds the form back while a field's work is unfinished (a file still uploading): until the
   * returned release is called, `path` has the error `{ code: "x-ui-pending" }`, so the form cannot be
   * saved and the field says why.
   */
  hold(path: string): () => void {
    const error: UiError = { path, code: "x-ui-pending" };
    this.#holds.value = [...this.#holds.peek(), error];
    return () => {
      this.#holds.value = this.#holds.peek().filter((e) => e !== error);
    };
  }

  /**
   * Validates, then saves with `save(output)`. On success the saved record (what `save` returns, or the
   * output) becomes the new initial value: the form is clean. A `UiProblem` thrown by `save` puts its
   * errors on the fields and keeps the draft; any other error is rethrown, with the draft kept too.
   */
  async submit<R>(save: (data: unknown) => Promise<R> | R): Promise<UiSubmitResult<R>> {
    this.touchAll();
    const errors = untrack(() => this.clientErrors.value);
    if (errors.length > 0) return { ok: false, errors: [...errors] };
    const data = this.output();
    this.#submitting.value = true;
    try {
      const result = await save(data);
      this.reset(result === undefined ? data : result);
      return { ok: true, result };
    } catch (e) {
      if (e instanceof UiProblem) {
        this.setServerErrors(e.errors);
        return { ok: false, errors: [...e.errors] };
      }
      throw e;
    } finally {
      this.#submitting.value = false;
    }
  }

  // --- internals ------------------------------------------------------------------------------

  #visible(path: string): boolean {
    if (!this.schema) return true;
    const tokens = parsePointer(path);
    const root = this.#draft.value;
    for (let i = 1; i <= tokens.length; i++) {
      const parent = schemaAt(this.schema, tokens.slice(0, i - 1).map((t) => `/${escapeToken(t)}`).join(""));
      if (skippedFields(parent, root, this.registry).has(tokens[i - 1] as string)) return false;
      const at = tokens.slice(0, i).map(escapeToken).map((t) => `/${t}`).join("");
      const cond = schemaAt(this.schema, at)?.["x-ui-visibleWhen"];
      if (cond !== undefined && !evaluate(cond, root, this.registry)) return false;
    }
    return !this.#byRole(path, "hidden");
  }

  /**
   * `x-ui-roles` on the field or a parent: true when every one of the person's roles is listed under
   * `kind` (a person with a role not listed sees and edits it; with no roles, nothing applies).
   */
  #byRole(path: string, kind: "hidden" | "readonly"): boolean {
    const mine = this.#roles.value;
    if (!this.schema || !mine.length) return false;
    const tokens = parsePointer(path);
    for (let i = 1; i <= tokens.length; i++) {
      const r = schemaAt(this.schema, tokens.slice(0, i).map((t) => `/${escapeToken(t)}`).join(""))?.["x-ui-roles"] as Partial<Record<string, string[]>> | undefined;
      const listed = r?.[kind];
      if (listed && mine.every((m) => listed.includes(m))) return true;
    }
    return false;
  }

  /** The draft with computed values and followed defaults written (derive.ts). */
  #derive(prev: unknown, next: unknown): unknown {
    return this.#derived.length ? derive(this.#derived, this.registry, prev, next, (p) => this.#byHand.has(p)) : next;
  }

  #required(path: string, sub: UiSchema | undefined): boolean {
    if (!this.schema || path === "") return false;
    const tokens = parsePointer(path);
    const name = tokens[tokens.length - 1] as string;
    const parent = schemaAt(this.schema, tokens.slice(0, -1).map((t) => `/${escapeToken(t)}`).join(""));
    if (parent?.required?.includes(name)) return true;
    const when = sub?.["x-ui-requiredWhen"];
    return when !== undefined && evaluate(when, this.#draft.value, this.registry);
  }

  #readonly(path: string): boolean {
    if (!this.schema) return false;
    const tokens = parsePointer(path);
    for (let i = 1; i <= tokens.length; i++) {
      const s = schemaAt(this.schema, tokens.slice(0, i).map((t) => `/${escapeToken(t)}`).join(""));
      if (s?.readOnly === true || s?.["x-ui-compute"] !== undefined) return true;
      const when = s?.["x-ui-readonlyWhen"];
      if (when !== undefined && evaluate(when, this.#draft.value, this.registry)) return true;
    }
    return this.#byRole(path, "hidden") || this.#byRole(path, "readonly");
  }

  /** Paths of present values whose field is hidden (a hidden field's children are not visited). */
  #hiddenPaths(data: unknown, s: UiSchema, path: string): string[] {
    if (data === null || typeof data !== "object") return [];
    if (Array.isArray(data)) return data.flatMap((row, i) => this.#hiddenPaths(row, s, `${path}/${i}`));
    const sub = path === "" ? s : schemaAt(s, path);
    const root = this.#draft.peek();
    const out: string[] = [];
    const skipped = skippedFields(sub, root, this.registry);
    for (const [name, child] of Object.entries(sub?.properties ?? {})) {
      const value = (data as Record<string, unknown>)[name];
      if (value === undefined) continue;
      const at = `${path}/${escapeToken(name)}`;
      const cond = child["x-ui-visibleWhen"];
      if (skipped.has(name) || (cond !== undefined && !evaluate(cond, root, this.registry))) out.push(at);
      else out.push(...this.#hiddenPaths(value, s, at));
    }
    return out;
  }

  #newRow(path: string): unknown {
    const items = this.schema ? schemaAt(this.schema, `${path}/0`) : undefined;
    if (items?.default !== undefined) return structuredClone(items.default);
    return items?.type === "object" || items?.properties ? {} : null;
  }

  /** After a row is removed, touched marks of the rows below move up with them. */
  #shiftTouched(path: string, index: number, by: number): void {
    const prefix = `${path}/`;
    const next = new Set<string>();
    for (const p of untrack(() => this.#touched.value)) {
      if (!p.startsWith(prefix)) {
        next.add(p);
        continue;
      }
      const [head = "", ...rest] = p.slice(prefix.length).split("/");
      const i = Number(head);
      if (i === index) continue;
      next.add(i > index ? `${prefix}${i + by}${rest.length ? `/${rest.join("/")}` : ""}` : p);
    }
    this.#touched.value = next;
  }

  /** A whole array replaced through `set` (not through `array()`): give its rows fresh keys. */
  #syncKeys(path: string): void {
    for (const [p, a] of this.#arrays) {
      if (!within(p, path)) continue;
      const v = getAt(untrack(() => this.#draft.value), p);
      const n = Array.isArray(v) ? v.length : 0;
      const k = untrack(() => a.keys.value);
      if (k.length !== n) a.keys.value = Array.from({ length: n }, (_, i) => k[i] ?? this.#nextKey++);
    }
  }
}

/** A form over `opts.value`, checked against `opts.schema`. */
export function createForm(opts: UiFormOptions = {}): UiForm {
  return new UiForm(opts);
}
