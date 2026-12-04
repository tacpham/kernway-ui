/**
 * The levels of a `ui-cascader` (components.md 1.2), with no DOM: a tree (`UiTreeSource`: written
 * out, or one tree resource), or one resource per level (`levels`: provinces › districts › wards),
 * each level read when the one above is chosen. A node carries its depth, so ids may repeat across
 * levels; the value is the id of the node chosen at the last level (or any level with `anyLevel`).
 */
import type { UiDataClient } from "../../data/client.ts";
import { UiTreeSource, type UiTreeNode } from "../../data/tree.ts";
import type { UiFilter, UiId, UiRecord } from "../../data/types.ts";

export interface UiCascadeNode extends UiTreeNode {
  /** From 0. */
  depth: number;
}

export interface UiCascadeLevel {
  resource: string;
  /** The field naming the node chosen at the level above (not on the first level). */
  parentField?: string;
  labelField?: string;
  /** Shown over the level's column ("District"). */
  title?: string;
}

export interface UiCascadeSource {
  /** The nodes under `parent` (null: the first level). */
  children(parent: UiCascadeNode | null, signal?: AbortSignal): Promise<UiCascadeNode[]>;
  /** The nodes from the first level down to `id`, a node of the last level (or any, for a tree). */
  path(id: UiId): Promise<UiCascadeNode[]>;
  /** The title of a level, when the levels have one. */
  title(depth: number): string | undefined;
}

/** A cascade over a tree: depth is the level in the tree. */
export function treeCascade(tree: UiTreeSource): UiCascadeSource {
  const depthOf = (n: UiTreeNode): number => {
    let d = 0;
    for (let at = n; at.parent !== null && d < 100; d++) {
      const up = tree.node(at.parent);
      if (!up) break;
      at = up;
    }
    return d;
  };
  const withDepth = (n: UiTreeNode, depth = depthOf(n)): UiCascadeNode => Object.assign(Object.create(n) as UiCascadeNode, { depth });
  return {
    async children(parent, signal) {
      const level = await tree.children(parent ? parent.id : null, signal);
      // A level read tells its owner whether it has children; the nodes keep pointing at the tree's.
      return level.map((n) => withDepth(n, parent ? parent.depth + 1 : 0));
    },
    async path(id) {
      const p = await tree.path(id);
      return p.map((n, i) => withDepth(n, i));
    },
    title: () => undefined,
  };
}

/** A cascade over one resource per level. */
export function levelsCascade(levels: readonly UiCascadeLevel[], client: UiDataClient, filter?: UiFilter): UiCascadeSource {
  const label = (l: UiCascadeLevel, r: UiRecord): string => String(r[l.labelField ?? "label"] ?? r["label"] ?? r["name"] ?? r["id"]);
  const node = (r: UiRecord, depth: number): UiCascadeNode => {
    const l = levels[depth]!;
    const p = l.parentField ? r[l.parentField] : null;
    return { id: r["id"] as UiId, label: label(l, r), parent: p === undefined ? null : (p as UiId | null), leaf: depth === levels.length - 1, depth };
  };
  const fields = (l: UiCascadeLevel): string[] => ["id", l.labelField ?? "label", ...(l.parentField ? [l.parentField] : [])];
  return {
    async children(parent, signal) {
      const depth = parent ? parent.depth + 1 : 0;
      const l = levels[depth];
      if (!l) return [];
      const f: UiFilter = { ...(depth === 0 ? filter : {}), ...(parent && l.parentField ? { [l.parentField]: parent.id } : {}) };
      const page = await client.list(l.resource, { filter: f, fields: fields(l), sort: l.labelField ?? "label", limit: 1000 }, signal ? { signal } : {});
      return page.items.map((r) => node(r, depth));
    },
    async path(id) {
      const out: UiCascadeNode[] = [];
      let want: UiId | null = id;
      for (let depth = levels.length - 1; depth >= 0 && want !== null; depth--) {
        const l = levels[depth]!;
        const page = await client.list(l.resource, { filter: { id: { in: [want] } }, fields: fields(l), limit: 1 });
        const r = page.items[0];
        if (!r) break;
        const n = node(r, depth);
        out.unshift(n);
        want = n.parent;
      }
      return out;
    },
    title: (depth) => levels[depth]?.title,
  };
}
