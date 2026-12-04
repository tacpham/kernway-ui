/**
 * UiTreeSource: the nodes of a tree, for `ui-tree`, `ui-tree-select`, `ui-cascader` (components.md
 * 1.2, 6). No DOM. Nodes come from a list in the schema, or level by level from a tree resource
 * (backend-contract.md 2): the top with `filter[parentId][null]=true`, a branch with
 * `filter[parentId]=id`, each level asked for once and only when opened. The path of a chosen node
 * is read upwards, one request per level for every node asked about in the same tick.
 */
import type { UiDataClient } from "./client.ts";
import type { UiFilter, UiId, UiRecord } from "./types.ts";

export interface UiTreeNode {
  id: UiId;
  label: string;
  /** null at the top. */
  parent: UiId | null;
  /** true: no children; false: has some; null: not known until opened. */
  leaf: boolean | null;
  disabled?: boolean;
  /** The node's record (`ui-tree-table` columns): what was read, or `row` of a written node. */
  row?: UiRecord;
}

/** A node of a tree written in the schema (`x-ui-options.tree`). */
export interface UiTreeItem {
  id: UiId;
  label: string;
  children?: UiTreeItem[];
  disabled?: boolean;
  row?: UiRecord;
}

export interface UiTreeSpec {
  resource?: string;
  /** Default "parentId". */
  parentField?: string;
  /** Default "label" (then "name"). */
  labelField?: string;
  /** A field that is true when the node has children (default "hasChildren"). */
  childrenField?: string;
  /** Applied to every level (`{ "$field": … }` already resolved). */
  filter?: UiFilter;
  /** More fields to read for each node (a tree table's columns). */
  fields?: string[];
  /** Children read per level, at most (default 500). */
  limit?: number;
  tree?: UiTreeItem[];
}

const key = (id: UiId | null): string => (id === null ? "" : String(id));

export class UiTreeSource {
  readonly spec: UiTreeSpec;
  readonly #client: UiDataClient | null;
  readonly #nodes = new Map<string, UiTreeNode>();
  readonly #children = new Map<string, UiTreeNode[]>();
  readonly #loading = new Map<string, Promise<UiTreeNode[]>>();
  /** Levels with more children than were read. */
  readonly #cut = new Set<string>();
  #ask: { ids: Set<string>; done: Promise<void> } | null = null;

  constructor(spec: UiTreeSpec, client: UiDataClient | null = null) {
    this.spec = spec;
    this.#client = client;
    if (spec.tree) this.#walk(spec.tree, null);
  }

  #walk(items: readonly UiTreeItem[], parent: UiId | null): void {
    const level = items.map((it) => {
      const node: UiTreeNode = { id: it.id, label: it.label, parent, leaf: !it.children?.length, ...(it.disabled ? { disabled: true } : {}), ...(it.row ? { row: it.row } : {}) };
      this.#nodes.set(key(it.id), node);
      if (it.children?.length) this.#walk(it.children, it.id);
      return node;
    });
    this.#children.set(key(parent), level);
  }

  get remote(): boolean {
    return !this.spec.tree && !!this.spec.resource && !!this.#client;
  }

  node(id: UiId): UiTreeNode | undefined {
    return this.#nodes.get(key(id));
  }

  /** The children already read (undefined: not yet). */
  known(parent: UiId | null): readonly UiTreeNode[] | undefined {
    return this.#children.get(key(parent)) ?? (this.remote ? undefined : parent === null ? [] : this.node(parent) ? [] : undefined);
  }

  /** Whether the level under `parent` has more children than were read. */
  cut(parent: UiId | null): boolean {
    return this.#cut.has(key(parent));
  }

  #record(r: UiRecord): UiTreeNode {
    const s = this.spec;
    const p = r[s.parentField ?? "parentId"];
    const has = r[s.childrenField ?? "hasChildren"];
    const node: UiTreeNode = {
      id: r["id"] as UiId,
      label: String(r[s.labelField ?? "label"] ?? r["label"] ?? r["name"] ?? r["id"]),
      parent: p === undefined || p === null || p === "" ? null : (p as UiId),
      leaf: typeof has === "boolean" ? !has : null,
      row: r,
    };
    // A node read again keeps what its children told about it.
    const old = this.#nodes.get(key(node.id));
    if (old && node.leaf === null) node.leaf = old.leaf;
    this.#nodes.set(key(node.id), node);
    return node;
  }

  #fields(): string[] {
    const s = this.spec;
    return [...new Set(["id", s.labelField ?? "label", s.parentField ?? "parentId", s.childrenField ?? "hasChildren", ...(s.fields ?? [])])];
  }

  /** The children of `parent` (null: the top), read once. */
  children(parent: UiId | null, signal?: AbortSignal): Promise<readonly UiTreeNode[]> {
    const k = key(parent);
    const known = this.known(parent);
    if (known) return Promise.resolve(known);
    let p = this.#loading.get(k);
    if (!p) {
      const s = this.spec;
      const field = s.parentField ?? "parentId";
      const limit = s.limit ?? 500;
      p = this.#client!.list(s.resource!, { filter: { ...s.filter, [field]: parent === null ? { null: true } : parent }, fields: this.#fields(), sort: s.labelField ?? "label", limit }).then(
        (page) => {
          const level = page.items.map((r) => this.#record(r));
          this.#children.set(k, level);
          if (page.items.length >= limit && (page.total === undefined || page.total > level.length)) this.#cut.add(k);
          const owner = parent === null ? undefined : this.#nodes.get(k);
          if (owner) owner.leaf = level.length === 0;
          this.#loading.delete(k);
          return level;
        },
        (err: unknown) => {
          this.#loading.delete(k);
          throw err;
        },
      );
      this.#loading.set(k, p);
    }
    if (!signal) return p;
    return Promise.race([p, new Promise<never>((_, reject) => signal.addEventListener("abort", () => reject(signal.reason), { once: true }))]);
  }

  /** `id` and its ancestors, top first; the unknown ones read upwards, a level per request. */
  async path(id: UiId): Promise<UiTreeNode[]> {
    let at = this.node(id);
    if (!at && this.remote) {
      await this.#need([key(id)]);
      at = this.node(id);
    }
    const out: UiTreeNode[] = [];
    for (let guard = 0; at && guard < 100; guard++) {
      out.unshift(at);
      if (at.parent === null) break;
      let up = this.node(at.parent);
      if (!up && this.remote) {
        await this.#need([key(at.parent)]);
        up = this.node(at.parent);
      }
      at = up;
    }
    return out;
  }

  /** Reads the nodes `ids`, with every other id asked for in this tick. */
  async #need(ids: string[]): Promise<void> {
    if (!this.#ask) {
      const ask = { ids: new Set<string>(), done: Promise.resolve() };
      ask.done = Promise.resolve().then(async () => {
        this.#ask = null;
        const want = [...ask.ids].filter((i) => !this.#nodes.has(i));
        if (!want.length) return;
        const s = this.spec;
        const page = await this.#client!.list(s.resource!, { filter: { id: { in: want } }, fields: this.#fields(), limit: want.length });
        for (const r of page.items) this.#record(r);
      });
      this.#ask = ask;
    }
    const ask = this.#ask;
    for (const i of ids) ask.ids.add(i);
    await ask.done;
  }

  /**
   * The nodes matching `q` (labels, case and accents ignored) with their ancestors: the ids to show.
   * A remote tree asks the server (`q`, every level), then reads the ancestors of what it found.
   */
  async search(q: string, signal?: AbortSignal): Promise<{ hits: Set<string>; shown: Set<string> }> {
    const norm = (x: string): string => x.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
    const want = norm(q.trim());
    let hits: UiTreeNode[];
    if (this.remote) {
      const s = this.spec;
      const page = await this.#client!.list(s.resource!, { q: q.trim(), fields: this.#fields(), limit: s.limit ?? 500, ...(s.filter ? { filter: s.filter } : {}) }, signal ? { signal } : {});
      hits = page.items.map((r) => this.#record(r));
    } else hits = [...this.#nodes.values()].filter((n) => norm(n.label).includes(want));
    const shown = new Set<string>();
    const paths = await Promise.all(hits.map((h) => this.path(h.id)));
    for (const p of paths) for (const n of p) shown.add(key(n.id));
    return { hits: new Set(hits.map((h) => key(h.id))), shown };
  }

  /** The nodes under `parent` that a search keeps, known ones only (for drawing search results). */
  shownUnder(parent: UiId | null, shown: Set<string>): UiTreeNode[] {
    const level = this.known(parent);
    if (level) return level.filter((n) => shown.has(key(n.id)));
    return [...this.#nodes.values()].filter((n) => key(n.parent) === key(parent) && shown.has(key(n.id)));
  }
}

export const treeKey = key;
