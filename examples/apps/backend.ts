// A backend for the reference apps (roadmap 5.5), written the way a JavaScript server can use
// kernway-ui: the same schemas the screens are drawn from check every write here (`validate`), and
// computed fields are written again by the same functions (`derive`). Records live in memory.
//
// It meets docs/spec/backend-contract.md for what the apps use: list (paging, sort, filter, q),
// read, create, update with versions, delete, bulk actions, `x-ui-unique`, and roles (the `x-ui-roles`
// header: a field hidden or read-only for the caller keeps its stored value on a write).
import { UiProblem } from "../../src/core/problem.ts";
import { readListParams, UiListParamError } from "../../src/data/list-params.ts";
import { UiMemoryAdapter } from "../../src/data/memory-adapter.ts";
import type { UiExportRequest, UiRecord, UiSelectionRequest } from "../../src/data/types.ts";
import { derive, derivedFields } from "../../src/form/derive.ts";
import type { UiError, UiRegistry, UiSchema } from "../../src/schema/types.ts";
import { validate } from "../../src/schema/validate.ts";
import { UiLedger } from "./ledger.ts";

export interface UiAppRequest {
  method: string;
  /** Path and query under the API's root: "/contacts?page=1". */
  url: string;
  body?: unknown;
  /** The caller's roles (the `x-ui-roles` header). */
  roles?: string[];
}

export interface UiAppResponse {
  status: number;
  body?: unknown;
  /** A file to send as it is (an export's download). */
  file?: { type: string; name: string; bytes: Uint8Array };
}

export interface UiAppFunctions extends UiRegistry {
  /** Bulk actions by name: the record after the action (`delete` is built in). */
  actions?: Record<string, (record: UiRecord) => UiRecord | void>;
}

const problem = (status: number, title: string, errors: UiError[] = []): UiAppResponse => ({ status, body: { type: "about:blank", status, title, errors } });

export class UiAppBackend {
  readonly #schemas = new Map<string, UiSchema>();
  readonly #db: UiMemoryAdapter;
  readonly #fns: UiAppFunctions;
  /** Read-only resources made by rule (R7's log), by name: `ledgers` gives their sizes. */
  readonly #ledgers = new Map<string, UiLedger>();

  constructor(schemas: UiSchema[], seed: Record<string, UiRecord[]>, fns: UiAppFunctions = {}, ledgers: Record<string, number> = {}) {
    for (const s of schemas) this.#schemas.set(String((s as Record<string, unknown>)["resource"]), s);
    for (const [name, size] of Object.entries(ledgers)) this.#ledgers.set(name, new UiLedger(this.#schemas.get(name)!, size));
    this.#fns = fns;
    this.#db = new UiMemoryAdapter(structuredClone(seed), fns.actions ? { actions: fns.actions } : {});
  }

  async handle(req: UiAppRequest): Promise<UiAppResponse> {
    const url = new URL(req.url, "http://app");
    const [resource, id, sub, name] = url.pathname.split("/").filter(Boolean).map(decodeURIComponent);
    if (resource === "ui-jobs" && id) return this.#jobCall(req.method.toUpperCase(), id, sub);
    const ledger = resource ? this.#ledgers.get(resource) : undefined;
    if (ledger) return this.#ledgerCall(ledger, req.method.toUpperCase(), url, id, sub, req.body);
    const schema = resource ? this.#schemas.get(resource) : undefined;
    if (!resource || !schema) return problem(404, `no resource "${resource ?? ""}"`);
    const method = req.method.toUpperCase();
    try {
      if (id === "validate" && method === "POST") return await this.#validateCall(resource, schema, req.body, req.roles ?? []);
      if (id === "actions" && sub && method === "POST") return { status: 200, body: await this.#db.action(resource, sub, req.body as UiSelectionRequest) };
      if (!id) {
        if (method === "GET") return { status: 200, body: await this.#db.list(resource, readListParams(url.searchParams)) };
        if (method === "POST") return await this.#write(resource, schema, req.body, req.roles ?? []);
      } else if (!sub && !name) {
        if (method === "GET") return { status: 200, body: await this.#db.get(resource, id) };
        if (method === "PUT") return await this.#write(resource, schema, req.body, req.roles ?? [], await this.#db.get(resource, id));
        if (method === "DELETE") {
          await this.#db.remove(resource, id, Number(url.searchParams.get("version")));
          return { status: 204 };
        }
      }
      return problem(405, `${method} is not allowed here`);
    } catch (e) {
      if (e instanceof UiProblem) return problem(e.status, e.message, e.errors);
      if (e instanceof UiListParamError) return problem(400, e.message);
      throw e;
    }
  }

  /** A log made by rule: read only, and exports. */
  #ledgerCall(ledger: UiLedger, method: string, url: URL, id?: string, sub?: string, body?: unknown): UiAppResponse {
    return this.#guard(() => {
      if (method === "GET" && !id) return { status: 200, body: ledger.list(readListParams(url.searchParams)) };
      if (method === "GET" && id && !sub) return { status: 200, body: ledger.get(id) };
      if (method === "POST" && id === "export") return { status: 202, body: ledger.startExport(body as UiExportRequest) };
      return problem(405, `${method} is not allowed on a log`);
    });
  }

  /** Jobs (contract 9): their state, a cancel, the file when done. */
  #jobCall(method: string, jobId: string, sub?: string): UiAppResponse {
    const ledger = [...this.#ledgers.values()].find((l) => l.has(jobId));
    if (!ledger) return problem(404, `no job ${jobId}`);
    return this.#guard(() => {
      if (method === "GET" && sub === "file") return { status: 200, file: ledger.file(jobId) };
      if (method === "GET" && !sub) return { status: 200, body: ledger.job(jobId) };
      if (method === "DELETE" && !sub) return (ledger.cancel(jobId), { status: 204 });
      return problem(405, `${method} is not allowed on a job`);
    });
  }

  #guard(fn: () => UiAppResponse): UiAppResponse {
    try {
      return fn();
    } catch (e) {
      if (e instanceof UiProblem) return problem(e.status, e.message, e.errors);
      if (e instanceof UiListParamError) return problem(400, e.message);
      throw e;
    }
  }

  /** Early checks while typing (contract 11): the errors a save would give, of the fields asked. */
  async #validateCall(resource: string, schema: UiSchema, body: unknown, roles: string[]): Promise<UiAppResponse> {
    const b = (body ?? {}) as { fields?: string[]; data?: unknown; id?: string };
    const stored = b.id === undefined ? undefined : await this.#db.get(resource, b.id);
    const { errors } = await this.#check(resource, schema, b.data, roles, stored);
    const fields = b.fields ?? [];
    return { status: 200, body: { errors: errors.filter((e) => !fields.length || fields.some((f) => e.path === f || e.path.startsWith(`${f}/`))) } };
  }

  /** A create or an update: only what the caller may write, computed fields again, the schema's rules. */
  async #write(resource: string, schema: UiSchema, body: unknown, roles: string[], stored?: UiRecord): Promise<UiAppResponse> {
    const { written, errors } = await this.#check(resource, schema, body, roles, stored);
    if (errors.length) return problem(422, "Validation failed", errors);
    if (!stored) return { status: 201, body: await this.#db.create(resource, written) };
    return { status: 200, body: await this.#db.update(resource, stored["id"] as string, written, Number((body as UiRecord)["version"])) };
  }

  async #check(resource: string, schema: UiSchema, body: unknown, roles: string[], stored?: UiRecord): Promise<{ written: UiRecord; errors: UiError[] }> {
    const given = body !== null && typeof body === "object" ? (body as UiRecord) : {};
    const props = schema.properties ?? {};
    const data: UiRecord = {};
    for (const [k, p] of Object.entries(props)) {
      const kept = p.readOnly === true || (roles.length > 0 && ["hidden", "readonly"].some((kind) => {
        const listed = (p["x-ui-roles"] as Partial<Record<string, string[]>> | undefined)?.[kind];
        return listed && roles.every((r) => listed.includes(r));
      }));
      const value = kept ? stored?.[k] : given[k];
      if (value !== undefined) data[k] = value;
    }
    const written = derive(derivedFields(schema), this.#fns, stored, data, () => true) as UiRecord;
    const errors = validate(schema, written, this.#fns);
    for (const [k, p] of Object.entries(props)) {
      if (!p["x-ui-unique"] || written[k] === undefined) continue;
      const same = await this.#db.list(resource, { filter: { [k]: written[k] as string }, limit: 2 });
      if (same.items.some((r) => String(r["id"]) !== String(stored?.["id"]))) errors.push({ path: `/${k}`, code: "x-ui-unique" });
    }
    return { written, errors };
  }
}
