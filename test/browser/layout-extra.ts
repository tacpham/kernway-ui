// ui-split and ui-timeline: the splitter by keyboard and pointer; days, times and list structure.
import "../../src/components/split/ui-split.ts";
import "../../src/components/timeline/ui-timeline.ts";
import type { UiSplit } from "../../src/components/split/ui-split.ts";
import type { UiTimeline } from "../../src/components/timeline/ui-timeline.ts";

const key = (target: Element, k: string, shiftKey = false): void => void target.dispatchEvent(new KeyboardEvent("keydown", { key: k, shiftKey, bubbles: true, cancelable: true }));

export const layoutExtraTests: [string, () => Promise<void>][] = [
  [
    "ui-split: a window splitter (keys, Shift, Home/End, Enter folds, a drag), stacked when narrow; ui-timeline: days relative to today, times, tones",
    async () => {
      const stage = document.getElementById("stage")!;
      const box = document.createElement("div");
      box.style.inlineSize = "800px";
      box.innerHTML = `<ui-split label="Folders" at="30" min="20" max="70" style="block-size: 200px"><div>A</div><div>B</div></ui-split>`;
      stage.append(box);
      try {
        const split = box.querySelector("ui-split") as UiSplit;
        const bar = split.querySelector<HTMLElement>("[role=separator]")!;
        const start = split.querySelector<HTMLElement>(".ui-split__pane--start")!;
        const at = (): number => split.at;
        const changes: number[] = [];
        split.addEventListener("ui-change", (e) => changes.push((e as CustomEvent<{ at: number }>).detail.at));
        if (bar.getAttribute("aria-valuenow") !== "30" || bar.getAttribute("aria-controls") !== start.id || bar.getAttribute("aria-orientation") !== "vertical") throw new Error("separator attributes");
        if (!start.textContent!.includes("A") || Math.abs(start.getBoundingClientRect().width - 800 * 0.3 + 4) > 3) throw new Error(`start pane width ${start.getBoundingClientRect().width}`);
        key(bar, "ArrowRight");
        key(bar, "ArrowRight", true);
        if (at() !== 41) throw new Error(`arrows: ${split.at}`);
        key(bar, "End");
        key(bar, "ArrowRight");
        if (at() !== 70) throw new Error(`max: ${split.at}`);
        key(bar, "Home");
        key(bar, "ArrowLeft");
        if (at() !== 20) throw new Error(`min: ${split.at}`);
        key(bar, "Enter");
        if (at() !== 0 || !split.hasAttribute("data-ui-folded")) throw new Error("Enter folds");
        key(bar, "Enter");
        if (at() !== 20) throw new Error(`Enter unfolds: ${split.at}`);
        const r = split.getBoundingClientRect();
        const b = bar.getBoundingClientRect();
        bar.dispatchEvent(new PointerEvent("pointerdown", { pointerId: 1, button: 0, clientX: b.left + 2, clientY: b.top + 5, bubbles: true }));
        bar.dispatchEvent(new PointerEvent("pointermove", { pointerId: 1, clientX: r.left + r.width * 0.5, clientY: b.top + 5, bubbles: true }));
        bar.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1, bubbles: true }));
        if (at() !== 50 || changes.at(-1) !== 50) throw new Error(`a drag: ${split.at} ${changes.join()}`);
        box.style.inlineSize = "320px";
        await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));
        if (getComputedStyle(bar).display !== "none" || start.getBoundingClientRect().width < 300) throw new Error("stacked when narrow");
        // Timeline.
        const tl = document.createElement("ui-timeline") as UiTimeline;
        tl.setAttribute("label", "History");
        tl.setAttribute("time-zone", "UTC");
        tl.lang = "en-US";
        box.replaceChildren(tl);
        const now = Date.now();
        const iso = (ms: number): string => new Date(ms).toISOString();
        tl.items = [
          { at: iso(now - 86_400_000), title: "Paid", by: "Ann" },
          { at: iso(now), title: "Shipped", tone: "success" },
          { at: "2020-02-29", title: "Quoted" },
        ];
        const days = [...tl.querySelectorAll(".ui-timeline__group")];
        const heads = days.map((d) => d.querySelector("h3 time")!.textContent);
        if (days.length !== 3 || heads[0] !== "Today" || heads[1] !== "Yesterday" || heads[2] !== "Saturday, February 29, 2020") throw new Error(`days: ${heads.join(" | ")}`);
        if (tl.querySelector("ol")!.getAttribute("aria-label") !== "History") throw new Error("labelled list");
        const first = tl.querySelector(".ui-timeline__event")!;
        if (first.getAttribute("data-ui-tone") !== "success" || !first.querySelector("time")!.dateTime.startsWith(new Date(now).toISOString().slice(0, 10))) throw new Error("the newest first, its time");
        if (days[2]!.querySelector(".ui-timeline__time")) throw new Error("a bare date has no time");
        tl.setAttribute("order", "asc");
        if (tl.querySelector(".ui-timeline__title")!.textContent !== "Quoted") throw new Error("oldest first");
        tl.items = [];
        if (tl.querySelector(".ui-timeline__empty")?.textContent !== "Nothing has happened yet.") throw new Error("empty");
      } finally {
        box.remove();
      }
    },
  ],
];
