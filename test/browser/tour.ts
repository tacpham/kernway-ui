// ui-tour: steps light their target and place the card beside it; a missing target is skipped; the
// card is a dialog named by the title, with Step n of m, Back/Next/Done/Skip; Escape ends; focus goes
// back; storage-key remembers it as seen; autostart only when not seen.
import "../../src/components/tour/ui-tour.ts";
import type { UiTour } from "../../src/components/tour/ui-tour.ts";

export const tourTests: [string, () => Promise<void>][] = [
  [
    "ui-tour: steps, skipped target, buttons, Escape, focus back, remembered",
    async () => {
      localStorage.removeItem("ui-tour:test-tour");
      const stage = document.getElementById("stage")!;
      const a = Object.assign(document.createElement("button"), { id: "tour-a", textContent: "A" });
      const b = Object.assign(document.createElement("div"), { id: "tour-b", textContent: "B" });
      const tour = document.createElement("ui-tour") as UiTour;
      tour.setAttribute("lang", "en-US");
      tour.setAttribute("storage-key", "test-tour");
      tour.steps = [
        { target: "#tour-a", title: "First", text: "One." },
        { target: "#nowhere", title: "Gone", text: "Skipped." },
        { target: "#tour-b", title: "Second", text: "Two." },
        { title: "End", text: "Three." },
      ];
      stage.append(a, b, tour);
      const card = tour.querySelector<HTMLElement>(".ui-tour__card")!;
      const spot = tour.querySelector<HTMLElement>(".ui-tour__spot")!;
      const button = (name: string): HTMLButtonElement | undefined => [...card.querySelectorAll<HTMLButtonElement>("button")].find((x) => !x.hidden && x.textContent === name);
      const steps: number[] = [];
      const ends: unknown[] = [];
      tour.addEventListener("ui-tour-step", (e) => steps.push((e as CustomEvent).detail.index));
      tour.addEventListener("ui-tour-end", (e) => ends.push((e as CustomEvent).detail));
      try {
        a.focus();
        tour.start();
        if (!card.matches(":popover-open") || !spot.matches(":popover-open") || card.getAttribute("role") !== "dialog") throw new Error("open");
        const title = document.getElementById(card.getAttribute("aria-labelledby")!)!;
        const at = (): number => tour.index;
        if (title.textContent !== "First" || document.activeElement !== title || card.querySelector(".ui-tour__count")!.textContent !== "Step 1 of 4") throw new Error("first step");
        if (button("Back") || !button("Skip the tour") || !button("Next")) throw new Error("first buttons");
        const ra = a.getBoundingClientRect();
        const rs = spot.getBoundingClientRect();
        if (Math.abs(rs.width - ra.width) > 20 || Math.abs(rs.left - ra.left) > 10) throw new Error("spot on target");
        button("Next")!.click();
        // "Gone" skipped.
        if (title.textContent as string !== "Second" || at() !== 2 || !button("Back")) throw new Error(`second: ${title.textContent}`);
        button("Back")!.click();
        if (at() !== 0) throw new Error("back skips the missing one");
        button("Next")!.click();
        button("Next")!.click();
        if (title.textContent as string !== "End" || spot.matches(":popover-open") || !card.hasAttribute("data-ui-center") || !button("Done") || button("Skip the tour")) throw new Error("last step");
        if (JSON.stringify(steps) !== "[0,2,0,2,3]") throw new Error(`steps: ${steps}`);
        button("Done")!.click();
        if (card.matches(":popover-open") || document.activeElement !== a || JSON.stringify(ends) !== '[{"completed":true,"index":3}]' || !tour.seen) throw new Error(`done: ${JSON.stringify(ends)}`);
        // Escape.
        tour.start(2);
        document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
        if (card.matches(":popover-open") || JSON.stringify(ends[1]) !== '{"completed":false,"index":2}') throw new Error("escape");
        // Autostart: not again once seen.
        const again = document.createElement("ui-tour") as UiTour;
        again.setAttribute("storage-key", "test-tour");
        again.setAttribute("autostart", "");
        again.steps = [{ title: "X", text: "Y" }];
        stage.append(again);
        await Promise.resolve();
        if (again.index !== -1) throw new Error("seen: no autostart");
        again.remove();
      } finally {
        tour.end();
        tour.remove();
        a.remove();
        b.remove();
        localStorage.removeItem("ui-tour:test-tour");
      }
    },
  ],
];
