/**
 * A table following a shared query (`<ui-table query="orders">`, architecture.md 4.4): the store's
 * state and the table's go both ways, and the table's selection is published to the store.
 */
import { effect, untrack, type UiCleanup, type UiReadonlySignal, type UiSignal } from "../../core/signal.ts";
import { watchQuery, type UiQueryState, type UiQueryStore } from "../../data/query-store.ts";
import type { UiId } from "../../data/types.ts";

export interface UiQueryFollower {
  query: UiSignal<UiQueryState>;
  selected: () => UiId[];
  selectionVersion: UiReadonlySignal<number>;
  /** The store changed the query: show it in the table's own inputs. */
  shown: (state: UiQueryState) => void;
  /** The store followed now (null while there is none). */
  store: (store: UiQueryStore | null) => void;
}

const same = (a: UiQueryState, b: UiQueryState): boolean => JSON.stringify(a) === JSON.stringify(b);

/** Follows the store named `name`, now and as it comes and goes; returns a stop function. */
export function followQuery(name: string, f: UiQueryFollower): () => void {
  let links: UiCleanup[] = [];
  const unlink = (): void => {
    links.forEach((c) => c());
    links = [];
    f.store(null);
  };
  const stop = watchQuery(name, (store) => {
    unlink();
    if (!store) return;
    f.store(store);
    links = [
      effect(() => {
        const s = store.state.value;
        untrack(() => {
          if (same(s, f.query.peek())) return;
          f.query.value = s;
          f.shown(s);
        });
      }),
      effect(() => {
        const q = f.query.value;
        untrack(() => store.set(q));
      }),
      effect(() => {
        f.selectionVersion.value;
        untrack(() => (store.selected.value = f.selected()));
      }),
    ];
  });
  return () => {
    stop();
    unlink();
  };
}
