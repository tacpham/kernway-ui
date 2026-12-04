// ui-gantt: tasks from the data client in their outline, summary bars, a milestone, a marked
// conflict, links drawn; Up/Down between bars, Alt + arrows move and stretch (saved), a drag moves
// (saved), a cancelled ui-task-change leaves the task, folding hides children, scales change the axis.
import "../../src/components/gantt/ui-gantt.ts";
import type { UiGantt } from "../../src/components/gantt/ui-gantt.ts";
import { UiDataClient } from "../../src/data/client.ts";
import { UiMemoryAdapter } from "../../src/data/memory-adapter.ts";

const until = async (ok: () => boolean, what: string, ms = 3000): Promise<void> => {
  for (const end = performance.now() + ms; !ok(); await new Promise((r) => setTimeout(r, 25))) if (performance.now() > end) throw new Error(`timed out: ${what}`);
};

const plan = [
  { id: 1, version: 1, name: "Phase", start: "2027-03-01", end: "2027-03-01" },
  { id: 2, version: 1, name: "Measure", start: "2027-03-01", end: "2027-03-03", progress: 100, parent: 1 },
  { id: 3, version: 1, name: "Draw", start: "2027-03-03", end: "2027-03-05", progress: 50, parent: 1, dependsOn: [2] },
  { id: 4, version: 1, name: "Open", start: "2027-03-10", end: "2027-03-10", milestone: true, dependsOn: [3] },
];

export const ganttTests: [string, () => Promise<void>][] = [
  [
    "ui-gantt: outline, labels, links; keyboard and drag changes saved; cancel; fold; scales",
    async () => {
      const memory = new UiMemoryAdapter({ tasks: structuredClone(plan) });
      const g = document.createElement("ui-gantt") as UiGantt;
      for (const [k, v] of Object.entries({ lang: "en-US", resource: "tasks", today: "2027-03-04", editable: "" })) g.setAttribute(k, v);
      g.data = new UiDataClient(memory);
      g.style.inlineSize = "60rem";
      document.getElementById("stage")?.append(g);
      const bars = (): HTMLButtonElement[] => [...g.querySelectorAll<HTMLButtonElement>(".ui-gantt__bar")];
      const bar = (name: string): HTMLButtonElement => bars().find((b) => b.textContent === name)!;
      try {
        await until(() => bars().length === 4, "bars");
        if (g.getAttribute("role") !== "region") throw new Error("region");
        const phase = bar("Phase");
        // Summary: spans Mar 1–5; progress (3×100 + 3×50)/6 = 75.
        if (!phase.hasAttribute("data-ui-summary") || phase.getAttribute("aria-label") !== "Phase, Mar 1, 2027 to Mar 5, 2027 (5 day(s)). 75% done. 2 task(s) inside") throw new Error(`summary: ${phase.getAttribute("aria-label")}`);
        // Draw starts the day Measure ends: a conflict.
        const draw = bar("Draw");
        if (!draw.hasAttribute("data-ui-conflict") || !draw.getAttribute("aria-label")!.endsWith("After Measure. Starts before Measure ends")) throw new Error(`conflict: ${draw.getAttribute("aria-label")}`);
        if (!bar("Open").hasAttribute("data-ui-milestone") || bar("Open").getAttribute("aria-label") !== "Open, milestone on Mar 10, 2027. After Draw") throw new Error("milestone");
        if (g.querySelectorAll(".ui-gantt__links path[d]").length !== 2 + 1) throw new Error(`links: ${g.querySelectorAll(".ui-gantt__links path").length}`);
        if (g.querySelectorAll(".ui-gantt__links path[data-ui-conflict]").length !== 1) throw new Error("conflict link");
        // Roving focus.
        if (bars().filter((b) => b.tabIndex === 0).length !== 1 || phase.tabIndex !== 0) throw new Error("one tab stop");
        phase.focus();
        phase.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
        if (document.activeElement !== bar("Measure")) throw new Error("down");
        // Alt+Right moves Measure a day... to Mar 2–4; then Alt+Shift+Left: end Mar 3.
        const changes: string[] = [];
        g.addEventListener("ui-task-change", (e) => changes.push(`${(e as CustomEvent).detail.start}/${(e as CustomEvent).detail.end}`));
        bar("Measure").dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", altKey: true, bubbles: true }));
        if (document.activeElement !== bar("Measure") || !g.querySelector(".ui-visually-hidden")!.textContent!.startsWith("Measure: Mar 2 to Mar 4")) throw new Error("moved and read out");
        bar("Measure").dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", altKey: true, shiftKey: true, bubbles: true }));
        if (changes.join() !== "2027-03-02/2027-03-04,2027-03-02/2027-03-03") throw new Error(`changes: ${changes}`);
        await until(() => changes.length === 2, "x");
        let saved = await memory.get("tasks", 2);
        for (let i = 0; i < 40 && saved["end"] !== "2027-03-03"; i++, await new Promise((r) => setTimeout(r, 25))) saved = await memory.get("tasks", 2);
        if (saved["start"] !== "2027-03-02" || saved["end"] !== "2027-03-03") throw new Error(`saved: ${JSON.stringify(saved)}`);
        // A drag of Draw by two days to the right.
        const b = bar("Draw");
        const r = b.getBoundingClientRect();
        const perDay = b.parentElement!.getBoundingClientRect().width / Number(g.querySelector<HTMLElement>(".ui-gantt__grid")!.style.getPropertyValue("--_days"));
        const at = (x: number, type: string): PointerEvent => new PointerEvent(type, { bubbles: true, clientX: x, clientY: r.top + 4, button: 0, pointerId: 7 });
        b.dispatchEvent(at(r.left + 10, "pointerdown"));
        window.dispatchEvent(at(r.left + 10 + perDay * 2.2, "pointermove"));
        window.dispatchEvent(at(r.left + 10 + perDay * 2.2, "pointerup"));
        if (changes.at(-1) !== "2027-03-05/2027-03-07") throw new Error(`drag: ${changes.at(-1)}`);
        let drawn = await memory.get("tasks", 3);
        for (let i = 0; i < 40 && drawn["start"] !== "2027-03-05"; i++, await new Promise((r2) => setTimeout(r2, 25))) drawn = await memory.get("tasks", 3);
        if (drawn["start"] !== "2027-03-05") throw new Error("drag saved");
        if (bar("Draw").hasAttribute("data-ui-conflict")) throw new Error("no more conflict");
        // Cancelled: the app handles it.
        g.addEventListener("ui-task-change", (e) => e.preventDefault(), { once: true });
        bar("Draw").dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", altKey: true, bubbles: true }));
        if (bar("Draw").getAttribute("aria-label")!.indexOf("Mar 5, 2027 to Mar 7, 2027") < 0) throw new Error("cancelled stays");
        // A summary is not moved.
        const before = changes.length;
        bar("Phase").dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", altKey: true, bubbles: true }));
        if (changes.length !== before) throw new Error("summary moved");
        // Fold.
        const toggle = g.querySelector<HTMLButtonElement>(".ui-gantt__toggle")!;
        if (toggle.getAttribute("aria-expanded") !== "true" || toggle.getAttribute("aria-label") !== "Fold Phase") throw new Error("toggle");
        toggle.click();
        if (bars().length !== 2 || document.activeElement?.getAttribute("aria-expanded") !== "false") throw new Error("folded");
        // Scales.
        const scale = (name: string): HTMLButtonElement => [...g.querySelectorAll<HTMLButtonElement>(".ui-gantt__scales button")].find((x) => x.textContent === name)!;
        scale("Months").click();
        if (g.getAttribute("scale") !== "month" || scale("Months").getAttribute("aria-pressed") !== "true") throw new Error("month scale");
        const head = [...g.querySelectorAll(".ui-gantt__ticks")].map((x) => x.textContent);
        if (head[0] !== "2027" || head[1] !== "FebMar") throw new Error(`month head: ${head}`);
      } finally {
        g.remove();
      }
    },
  ],
];
