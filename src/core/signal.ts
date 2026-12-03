/**
 * Fine-grained reactivity: signal, computed, effect, batch, untrack.
 *
 * Push-pull model. A write marks dependents stale (push); a computed recomputes only when read
 * and only if one of its sources really changed (pull). Effects are queued and run after the
 * outermost batch, so a diamond (a → b, a → c, b + c → d) runs d's effect once with consistent
 * values. No DOM, so it runs and debugs in Node.
 */

export interface UiReadonlySignal<T> {
  readonly value: T;
  /** Read without subscribing the running computed/effect. */
  peek(): T;
}

export interface UiSignal<T> extends UiReadonlySignal<T> {
  value: T;
}

export type UiCleanup = () => void;
export type UiEffectFn = () => void | UiCleanup;

interface Source {
  version: number;
  observers: Set<Observer>;
  /** Bring the value up to date before its version is compared (computed only). */
  refresh(): void;
}

interface Observer {
  deps: Map<Source, number>;
  markStale(): void;
}

let current: Observer | null = null;
let batchDepth = 0;
const queue = new Set<EffectNode>();
const MAX_FLUSH_ROUNDS = 100;

function track(source: Source): void {
  if (current === null || current.deps.has(source)) return;
  current.deps.set(source, source.version);
  source.observers.add(current);
}

function unsubscribe(observer: Observer): void {
  for (const dep of observer.deps.keys()) dep.observers.delete(observer);
  observer.deps.clear();
}

/** True when a source the observer read last time has a different version now. */
function depsChanged(observer: Observer): boolean {
  for (const [dep, seen] of observer.deps) {
    dep.refresh();
    if (dep.version !== seen) return true;
  }
  return false;
}

function runTracked<T>(observer: Observer, fn: () => T): T {
  unsubscribe(observer);
  const prev = current;
  current = observer;
  try {
    return fn();
  } finally {
    current = prev;
  }
}

class SignalNode<T> implements Source, UiSignal<T> {
  version = 0;
  observers = new Set<Observer>();
  #value: T;

  constructor(value: T) {
    this.#value = value;
  }

  refresh(): void {}

  get value(): T {
    track(this);
    return this.#value;
  }

  set value(next: T) {
    if (Object.is(next, this.#value)) return;
    this.#value = next;
    this.version++;
    batch(() => {
      for (const o of [...this.observers]) o.markStale();
    });
  }

  peek(): T {
    return this.#value;
  }
}

const UNSET: unique symbol = Symbol("unset");

class ComputedNode<T> implements Source, Observer, UiReadonlySignal<T> {
  version = 0;
  observers = new Set<Observer>();
  deps = new Map<Source, number>();
  #fn: () => T;
  #value: T | typeof UNSET = UNSET;
  #stale = true;
  #running = false;

  constructor(fn: () => T) {
    this.#fn = fn;
  }

  markStale(): void {
    if (this.#stale) return;
    this.#stale = true;
    for (const o of [...this.observers]) o.markStale();
  }

  refresh(): void {
    if (!this.#stale) return;
    if (this.#running) throw new Error("UI1001: computed depends on itself");
    if (this.#value !== UNSET && !depsChanged(this)) {
      this.#stale = false;
      return;
    }
    this.#running = true;
    try {
      const next = runTracked(this, this.#fn);
      if (this.#value === UNSET || !Object.is(next, this.#value)) {
        this.#value = next;
        this.version++;
      }
      this.#stale = false;
    } finally {
      this.#running = false;
    }
  }

  get value(): T {
    this.refresh();
    track(this);
    return this.#value as T;
  }

  peek(): T {
    this.refresh();
    return this.#value as T;
  }
}

class EffectNode implements Observer {
  deps = new Map<Source, number>();
  #fn: UiEffectFn;
  #cleanup: UiCleanup | undefined;
  #disposed = false;
  #ran = false;

  constructor(fn: UiEffectFn) {
    this.#fn = fn;
  }

  markStale(): void {
    if (!this.#disposed) queue.add(this);
  }

  run(): void {
    if (this.#disposed) return;
    if (this.#ran && !depsChanged(this)) return;
    this.#ran = true;
    this.#cleanup?.();
    this.#cleanup = undefined;
    const result = runTracked(this, this.#fn);
    if (typeof result === "function") this.#cleanup = result;
  }

  dispose(): void {
    if (this.#disposed) return;
    this.#disposed = true;
    queue.delete(this);
    unsubscribe(this);
    this.#cleanup?.();
    this.#cleanup = undefined;
  }
}

function flush(): void {
  let rounds = 0;
  let firstError: unknown;
  let failed = false;
  while (queue.size > 0) {
    if (++rounds > MAX_FLUSH_ROUNDS) {
      queue.clear();
      throw new Error("UI1002: effects keep changing their own inputs (more than 100 rounds)");
    }
    const effects = [...queue];
    queue.clear();
    for (const e of effects) {
      try {
        e.run();
      } catch (err) {
        if (!failed) {
          failed = true;
          firstError = err;
        }
      }
    }
  }
  if (failed) throw firstError;
}

/** A value that components read and write; readers re-run when it changes. */
export function signal<T>(value: T): UiSignal<T> {
  return new SignalNode(value);
}

/** A derived value, recomputed lazily and only when a source it read really changed. */
export function computed<T>(fn: () => T): UiReadonlySignal<T> {
  return new ComputedNode(fn);
}

/**
 * Runs `fn` now and again after any signal it read changes. `fn` may return a cleanup that runs
 * before the next run and on dispose. Returns the dispose function.
 */
export function effect(fn: UiEffectFn): UiCleanup {
  const node = new EffectNode(fn);
  batch(() => node.markStale());
  return () => node.dispose();
}

/** Groups writes: effects run once, after the outermost batch ends. */
export function batch<T>(fn: () => T): T {
  batchDepth++;
  try {
    return fn();
  } finally {
    if (--batchDepth === 0) {
      // Hold the batch open while flushing: writes made by effects queue for the next round
      // instead of starting a nested flush.
      batchDepth++;
      try {
        flush();
      } finally {
        batchDepth--;
      }
    }
  }
}

/** Reads signals inside `fn` without subscribing the running computed/effect to them. */
export function untrack<T>(fn: () => T): T {
  const prev = current;
  current = null;
  try {
    return fn();
  } finally {
    current = prev;
  }
}
