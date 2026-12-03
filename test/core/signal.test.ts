import { test } from "node:test";
import assert from "node:assert/strict";
import { signal, computed, effect, batch, untrack } from "../../src/core/signal.ts";

test("signal holds a value and skips equal writes", () => {
  const s = signal(1);
  const seen: number[] = [];
  effect(() => {
    seen.push(s.value);
  });
  s.value = 1;
  s.value = 2;
  assert.deepEqual(seen, [1, 2]);
});

test("computed is lazy and cached", () => {
  const s = signal(2);
  let runs = 0;
  const double = computed(() => {
    runs++;
    return s.value * 2;
  });
  assert.equal(runs, 0);
  assert.equal(double.value, 4);
  assert.equal(double.value, 4);
  assert.equal(runs, 1);
  s.value = 3;
  assert.equal(runs, 1, "no recompute until read");
  assert.equal(double.value, 6);
  assert.equal(runs, 2);
});

test("diamond runs the effect once with consistent values", () => {
  const a = signal(1);
  const b = computed(() => a.value + 1);
  const c = computed(() => a.value * 10);
  const seen: string[] = [];
  effect(() => {
    seen.push(`${b.value}/${c.value}`);
  });
  a.value = 2;
  assert.deepEqual(seen, ["2/10", "3/20"]);
});

test("effect does not run when a computed it reads keeps its value", () => {
  const n = signal(1);
  const isOdd = computed(() => n.value % 2 === 1);
  let runs = 0;
  effect(() => {
    void isOdd.value;
    runs++;
  });
  n.value = 3;
  assert.equal(runs, 1);
  n.value = 4;
  assert.equal(runs, 2);
});

test("batch groups writes into one effect run", () => {
  const first = signal("a");
  const last = signal("b");
  const seen: string[] = [];
  effect(() => {
    seen.push(first.value + last.value);
  });
  batch(() => {
    first.value = "x";
    last.value = "y";
  });
  assert.deepEqual(seen, ["ab", "xy"]);
});

test("dependencies follow the branch taken last time", () => {
  const useA = signal(true);
  const a = signal("a");
  const b = signal("b");
  const seen: string[] = [];
  effect(() => {
    seen.push(useA.value ? a.value : b.value);
  });
  b.value = "b2";
  assert.deepEqual(seen, ["a"], "b is not read yet");
  useA.value = false;
  a.value = "a2";
  assert.deepEqual(seen, ["a", "b2"], "a is no longer read");
});

test("cleanup runs before the next run and on dispose", () => {
  const s = signal(0);
  const log: string[] = [];
  const dispose = effect(() => {
    const v = s.value;
    log.push(`run ${v}`);
    return () => log.push(`clean ${v}`);
  });
  s.value = 1;
  dispose();
  s.value = 2;
  assert.deepEqual(log, ["run 0", "clean 0", "run 1", "clean 1"]);
});

test("untrack and peek read without subscribing", () => {
  const tracked = signal(0);
  const hidden = signal(0);
  let runs = 0;
  effect(() => {
    void tracked.value;
    void untrack(() => hidden.value);
    void hidden.peek();
    runs++;
  });
  hidden.value = 1;
  assert.equal(runs, 1);
  tracked.value = 1;
  assert.equal(runs, 2);
});

test("an effect may write signals; dependents settle in the same flush", () => {
  const input = signal(1);
  const mirror = signal(0);
  effect(() => {
    mirror.value = input.value * 2;
  });
  const seen: number[] = [];
  effect(() => {
    seen.push(mirror.value);
  });
  input.value = 5;
  assert.deepEqual(seen, [2, 10]);
});

test("an effect feeding itself forever is stopped with UI1002", () => {
  const s = signal(0);
  assert.throws(
    () =>
      effect(() => {
        s.value = s.value + 1;
      }),
    /UI1002/,
  );
});

test("a computed reading itself throws UI1001", () => {
  const holder: { c?: { value: number } } = {};
  const c = computed((): number => (holder.c ? holder.c.value + 1 : 0));
  holder.c = c;
  assert.throws(() => c.value, /UI1001/);
});

test("an error in one effect does not stop the others", () => {
  const s = signal(0);
  let ok = 0;
  effect(() => {
    if (s.value === 1) throw new Error("boom");
  });
  effect(() => {
    void s.value;
    ok++;
  });
  assert.throws(() => {
    s.value = 1;
  }, /boom/);
  assert.equal(ok, 2);
});
