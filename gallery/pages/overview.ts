import { signal, computed, effect } from "../../src/index.ts";

/** G0 smoke page: proves src/ → build/ → browser works, with signals driving the DOM. */
export function render(frame: HTMLElement): void {
  const count = signal(0);
  const double = computed(() => count.value * 2);

  const box = document.createElement("div");
  box.className = "gallery-demo";
  const minus = document.createElement("button");
  minus.type = "button";
  minus.textContent = "Decrease";
  const plus = document.createElement("button");
  plus.type = "button";
  plus.textContent = "Increase";
  const out = document.createElement("output");
  out.setAttribute("aria-live", "polite");

  minus.addEventListener("click", () => count.value--);
  plus.addEventListener("click", () => count.value++);
  effect(() => {
    out.textContent = `Count ${count.value}, double ${double.value}`;
  });

  box.append(minus, plus, out);
  frame.append(box);
}
