/**
 * The addresses of a resource's screens (components.md 3.5), DOM-free: the list, one record, a new
 * record. Declared in `x-ui-page.routes`, or made from the table's `detailRoute`:
 *
 *   "x-ui-page": { "routes": { "list": "#/staff", "detail": "#/staff/{id}", "new": "#/staff/new" } }
 *   "x-ui-table": { "detailRoute": "#/staff/{id}" }   → list "#/staff", new "#/staff/new"
 *
 * A route starting with "#" is matched against the address's hash, any other against its path. A new
 * record's address may carry `?copy=<id>` (Duplicate) or `?preset=<name or JSON>` (one of several New
 * buttons, `x-ui-page.create[].name`, or the values themselves).
 */
import type { UiId, UiRecord } from "../../data/types.ts";
import type { UiSchema } from "../../schema/types.ts";

export interface UiPageRoutes {
  list: string;
  detail: string;
  new: string;
}

export type UiRouteMatch =
  | { view: "list" }
  | { view: "detail"; id: string }
  | { view: "new"; copy?: string; preset?: UiRecord };

interface PageSpec {
  routes?: Partial<UiPageRoutes>;
  create?: unknown;
}

/** The screens' routes of `schema`, or null when it declares none (no `routes`, no `detailRoute`). */
export function pageRoutes(schema: UiSchema): UiPageRoutes | null {
  const own = ((schema["x-ui-page"] ?? {}) as PageSpec).routes ?? {};
  const detail = own.detail ?? ((schema["x-ui-table"] ?? {}) as { detailRoute?: string }).detailRoute;
  if (!detail) return null;
  const list = own.list ?? detail.replace(/\/[^/]*\{[^}]+\}[^/]*$/, "");
  return { list, detail, new: own.new ?? `${list}/new` };
}

/** The part of `url` a route is matched against: the hash for "#" routes, else path and search. */
function partOf(url: string, hash: boolean): string {
  const u = new URL(url, "http://x/");
  return hash ? u.hash : u.pathname + u.search;
}

/** `{name}` in a route → a pattern catching its value. */
function patternOf(route: string): RegExp {
  const esc = route.split(/\{[^}]+\}/).map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  return new RegExp(`^${esc.join("([^/?#]+)")}(?:\\?(.*))?$`);
}

/** Which screen `url` (a full address, or just its hash or path) shows, or null when none. */
export function matchRoute(schema: UiSchema, url: string): UiRouteMatch | null {
  const routes = pageRoutes(schema);
  if (!routes) return null;
  const hash = routes.detail.startsWith("#");
  const at = partOf(url, hash);
  const query = (q: string | undefined): URLSearchParams => new URLSearchParams(q ?? "");
  let m = patternOf(routes.new).exec(at);
  if (m) {
    const q = query(m[m.length - 1]);
    const copy = q.get("copy");
    const preset = presetOf(schema, q.get("preset"));
    return { view: "new", ...(copy ? { copy } : {}), ...(preset ? { preset } : {}) };
  }
  m = patternOf(routes.detail).exec(at);
  if (m) return { view: "detail", id: decodeURIComponent(m[1]!) };
  m = patternOf(routes.list).exec(at);
  return m ? { view: "list" } : null;
}

/** `?preset=`: the name of a New button (`x-ui-page.create[].name`), or the values as JSON. */
function presetOf(schema: UiSchema, text: string | null): UiRecord | undefined {
  if (!text) return undefined;
  const create = ((schema["x-ui-page"] ?? {}) as PageSpec).create;
  const named = Array.isArray(create) ? (create as { name?: string; preset?: UiRecord }[]).find((c) => c.name === text) : undefined;
  if (named) return named.preset;
  try {
    const v = JSON.parse(text) as unknown;
    return v !== null && typeof v === "object" && !Array.isArray(v) ? (v as UiRecord) : undefined;
  } catch {
    return undefined;
  }
}

/** The address of record `id`. */
export function detailUrl(routes: UiPageRoutes, id: UiId): string {
  return routes.detail.replace(/\{[^}]+\}/, encodeURIComponent(String(id)));
}

/** The address of a new record, a copy of `copy` or from a named preset (or its values). */
export function newUrl(routes: UiPageRoutes, options: { copy?: UiId; preset?: string | UiRecord } = {}): string {
  const q = new URLSearchParams();
  if (options.copy !== undefined) q.set("copy", String(options.copy));
  if (options.preset !== undefined) q.set("preset", typeof options.preset === "string" ? options.preset : JSON.stringify(options.preset));
  const s = q.toString();
  return s ? `${routes.new}?${s}` : routes.new;
}
