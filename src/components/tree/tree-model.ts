/**
 * The state of a tree on screen, with no DOM: which rows show (flattened, for a virtual list), and
 * which nodes are ticked.
 *
 * Ticking (`UiTreeChecks`), "branch" mode (the default, "select a whole branch"):
 * - the value holds the highest ticked nodes: a ticked branch stands for everything under it,
 *   loaded or not, so ticking a branch of 10,000 nodes sends one id;
 * - ticking every child of a branch ticks the branch instead (only when the whole level was read);
 * - unticking a node under a ticked branch keeps its siblings ticked;
 * - a branch with some ticked nodes under it is "mixed" (`aria-checked="mixed"`).
 * "independent" mode ticks each node on its own.
 */
import type { UiId } from "../../data/types.ts";
import { treeKey, type UiTreeNode, type UiTreeSource } from "../../data/tree.ts";

export interface UiTreeRow {
  node: UiTreeNode;
  /** From 1. */
  level: number;
  /** Place among its siblings, from 1, and how many there are. */
  pos: number;
  size: number;
  /** null: a leaf. */
  expanded: boolean | null;
}

/**
 * The rows to draw: the top level, and under each expanded node its children (as far as read).
 * `shown` (a search): only those nodes, their branches open unless `expanded` names them (there it
 * lists the branches the person closed).
 */
export function visibleRows(source: UiTreeSource, expanded: ReadonlySet<string>, shown: ReadonlySet<string> | null = null): UiTreeRow[] {
  const out: UiTreeRow[] = [];
  const walk = (parent: UiId | null, level: number): void => {
    const nodes = shown ? source.shownUnder(parent, shown as Set<string>) : (source.known(parent) ?? []);
    nodes.forEach((node, i) => {
      const k = treeKey(node.id);
      const under = shown ? source.shownUnder(node.id, shown as Set<string>).length > 0 : false;
      const branch = shown ? under : node.leaf !== true;
      const open = branch && (shown ? !expanded.has(k) : expanded.has(k));
      out.push({ node, level, pos: i + 1, size: nodes.length, expanded: branch ? open : null });
      if (open) walk(node.id, level + 1);
    });
  };
  walk(null, 1);
  return out;
}

export type UiCheckMode = "branch" | "independent";

export class UiTreeChecks {
  readonly source: UiTreeSource;
  readonly mode: UiCheckMode;
  readonly #set = new Map<string, UiId>();
  /** Keys of the nodes with a ticked node somewhere under them. */
  #mixed: Set<string> | null = null;

  constructor(source: UiTreeSource, mode: UiCheckMode = "branch") {
    this.source = source;
    this.mode = mode;
  }

  get value(): UiId[] {
    return [...this.#set.values()];
  }

  set value(ids: readonly UiId[]) {
    this.#set.clear();
    for (const id of ids) this.#set.set(treeKey(id), id);
    this.#mixed = null;
  }

  #ancestors(id: UiId): UiTreeNode[] {
    const out: UiTreeNode[] = [];
    let at = this.source.node(id);
    for (let guard = 0; at && at.parent !== null && guard < 100; guard++) {
      at = this.source.node(at.parent);
      if (at) out.push(at);
    }
    return out;
  }

  /** true, false, or "mixed" (a branch with some ticked nodes under it). */
  state(id: UiId): boolean | "mixed" {
    const k = treeKey(id);
    if (this.#set.has(k)) return true;
    if (this.mode === "independent") return false;
    if (this.#ancestors(id).some((a) => this.#set.has(treeKey(a.id)))) return true;
    if (!this.#mixed) {
      this.#mixed = new Set();
      for (const v of this.#set.values()) for (const a of this.#ancestors(v)) this.#mixed.add(treeKey(a.id));
    }
    return this.#mixed.has(k) ? "mixed" : false;
  }

  /** Ticks or unticks `id`; false when it cannot change (disabled). */
  toggle(id: UiId): boolean {
    const node = this.source.node(id);
    if (node?.disabled) return false;
    const k = treeKey(id);
    const was = this.state(id);
    this.#mixed = null;
    if (this.mode === "independent") {
      if (this.#set.has(k)) this.#set.delete(k);
      else this.#set.set(k, id);
      return true;
    }
    if (was === true) {
      // The ticked node at or above `id` goes; the siblings along the way down stay ticked.
      const path = [...this.#ancestors(id).reverse(), ...(node ? [node] : [])];
      const top = path.findIndex((n) => this.#set.has(treeKey(n.id)));
      if (top < 0) return false;
      this.#set.delete(treeKey(path[top]!.id));
      for (let i = top + 1; i < path.length; i++) {
        for (const sib of this.source.known(path[i - 1]!.id) ?? []) if (treeKey(sib.id) !== treeKey(path[i]!.id)) this.#set.set(treeKey(sib.id), sib.id);
      }
      return true;
    }
    // Ticked: what was ticked under it goes into it.
    for (const [mk, mv] of [...this.#set]) if (this.#ancestors(mv).some((a) => treeKey(a.id) === k)) this.#set.delete(mk);
    this.#set.set(k, id);
    // A level ticked in full ticks its branch, upwards.
    let parent = node?.parent ?? null;
    while (parent !== null) {
      const level = this.source.known(parent);
      if (!level?.length || this.source.cut(parent) || !level.every((n) => this.#set.has(treeKey(n.id)))) break;
      for (const n of level) this.#set.delete(treeKey(n.id));
      this.#set.set(treeKey(parent), parent);
      parent = this.source.node(parent)?.parent ?? null;
    }
    return true;
  }
}
