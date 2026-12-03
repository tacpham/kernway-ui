/**
 * Context (architecture.md 4, channel 3): a descendant asks for a key with a `ui-context-request`
 * event; the nearest ancestor that provides the key answers with a signal. Works through tabs,
 * dialogs and table cells, and whatever order the elements are defined in: a request nobody answers
 * waits, and is answered when a provider for its key connects above it.
 */
import type { UiReadonlySignal } from "../core/signal.ts";

export interface UiContextRequest {
  readonly key: string;
  answer?: UiReadonlySignal<unknown>;
}

interface Waiting {
  el: Element;
  key: string;
  resolve: (s: UiReadonlySignal<unknown>) => void;
}
const waiting = new Set<Waiting>();

/** Makes `host` answer requests for `key` from its descendants. Returns a function that stops it. */
export function provide(host: Element, key: string, value: UiReadonlySignal<unknown>): () => void {
  const onRequest = (e: Event): void => {
    const detail = (e as CustomEvent<UiContextRequest>).detail;
    if (detail.key !== key || e.target === host) return;
    detail.answer = value;
    e.stopPropagation();
  };
  host.addEventListener("ui-context-request", onRequest);
  for (const w of [...waiting]) {
    if (w.key === key && host !== w.el && host.contains(w.el)) {
      waiting.delete(w);
      // Ask again: a nearer provider may have connected too.
      const again = ask(w.el, key);
      w.resolve(again ?? value);
    }
  }
  return () => host.removeEventListener("ui-context-request", onRequest);
}

function ask(el: Element, key: string): UiReadonlySignal<unknown> | undefined {
  const detail: UiContextRequest = { key };
  el.dispatchEvent(new CustomEvent("ui-context-request", { detail, bubbles: true, composed: true }));
  return detail.answer;
}

/**
 * The nearest `key` above `el`, now or as soon as one connects. `cancel` (on disconnect) stops waiting.
 */
export function consume<T>(el: Element, key: string, use: (value: UiReadonlySignal<T>) => void): () => void {
  const now = ask(el, key);
  if (now) {
    use(now as UiReadonlySignal<T>);
    return () => {};
  }
  const w: Waiting = { el, key, resolve: (s) => use(s as UiReadonlySignal<T>) };
  waiting.add(w);
  return () => waiting.delete(w);
}
