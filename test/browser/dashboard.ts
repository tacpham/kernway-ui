// ui-dashboard: tiles from children; a saved layout merged; Customize shows tile toolbars; arrow
// keys on a handle move a tile (DOM order follows, read out); resize and hide/show; reset; the
// layout event and storage; a pointer drag moves a tile.
import "../../src/components/dashboard/ui-dashboard.ts";
import type { UiDashboard } from "../../src/components/dashboard/ui-dashboard.ts";

export const dashboardTests: [string, () => Promise<void>][] = [
  [
    "ui-dashboard: layout merge, customize, keys, resize, hide/show, reset, drag, saved",
    async () => {
      localStorage.setItem("ui-dashboard:test-dash", JSON.stringify([{ id: "c", span: 6, rows: 1 }, { id: "gone", span: 1, rows: 1 }]));
      const d = document.createElement("ui-dashboard") as UiDashboard;
      for (const [k, v] of Object.entries({ lang: "en-US", editable: "", "storage-key": "test-dash", columns: "12" })) d.setAttribute(k, v);
      d.style.inlineSize = "70rem";
      d.innerHTML = `<section data-ui-tile="a" data-ui-span="6"><h2>Alpha</h2></section><section data-ui-tile="b" data-ui-span="3" data-ui-rows="2"><h2>Beta</h2></section><section data-ui-tile="c" data-ui-span="3" data-ui-title="Gamma">c</section>`;
      document.getElementById("stage")?.append(d);
      const ids = (): string => [...d.querySelectorAll<HTMLElement>("[data-ui-tile]")].map((x) => x.dataset["uiTile"]).join("");
      const changes: unknown[] = [];
      d.addEventListener("ui-layout-change", (e) => changes.push((e as CustomEvent).detail.layout));
      try {
        if (ids() !== "cab" || JSON.stringify(d.layout[0]) !== '{"id":"c","span":6,"rows":1}') throw new Error(`merged: ${ids()} ${JSON.stringify(d.layout)}`);
        if (d.getAttribute("role") !== "region" || d.getAttribute("aria-label") !== "Dashboard") throw new Error("region");
        if (d.querySelector(".ui-dashboard__tools")) throw new Error("no tools before customizing");
        const custom = d.querySelector<HTMLButtonElement>(".ui-dashboard__toolbar button")!;
        custom.click();
        if (!d.hasAttribute("editing") || d.querySelectorAll(".ui-dashboard__tools").length !== 3 || d.querySelector(".ui-dashboard__toolbar button")!.getAttribute("aria-pressed") !== "true") throw new Error("customizing");
        // Keys: Alpha (2nd) to the end.
        const handle = (id: string): HTMLButtonElement => d.querySelector<HTMLButtonElement>(`[data-ui-tile="${id}"] .ui-dashboard__handle`)!;
        if (handle("a").getAttribute("aria-label") !== "Move Alpha") throw new Error("handle name");
        handle("a").focus();
        handle("a").dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
        if (ids() !== "cba" || document.activeElement !== handle("a")) throw new Error(`moved: ${ids()}`);
        if (d.querySelector(".ui-visually-hidden")!.textContent !== "Alpha moved to place 3 of 3.") throw new Error("read out");
        // Resize Beta: wider, taller.
        const tool = (id: string, action: string): HTMLButtonElement => d.querySelector<HTMLButtonElement>(`[data-ui-tile="${id}"] [data-ui-action="${action}"]`)!;
        tool("b", "wider").click();
        tool("b", "taller").click();
        const beta = d.layout.find((l) => l.id === "b")!;
        if (beta.span !== 4 || beta.rows !== 3 || document.activeElement !== tool("b", "taller")) throw new Error(`resized: ${JSON.stringify(beta)}`);
        // Hide Gamma, show it again.
        tool("c", "hide").click();
        const show = d.querySelector<HTMLButtonElement>(".ui-dashboard__hidden button")!;
        if (!d.querySelector<HTMLElement>('[data-ui-tile="c"]')!.hidden || show.textContent !== "Show Gamma" || document.activeElement !== show) throw new Error("hidden");
        show.click();
        if (d.querySelector<HTMLElement>('[data-ui-tile="c"]')!.hidden || d.querySelector(".ui-dashboard__hidden button")) throw new Error("shown");
        // Saved on each change.
        if (JSON.parse(localStorage.getItem("ui-dashboard:test-dash")!)[0].id !== "c" || changes.length !== 5) throw new Error(`saved: ${changes.length}`);
        // Drag Gamma after Alpha.
        const from = handle("c").getBoundingClientRect();
        const to = d.querySelector('[data-ui-tile="a"]')!.getBoundingClientRect();
        const p = (type: string, x: number, y: number): PointerEvent => new PointerEvent(type, { bubbles: true, clientX: x, clientY: y, button: 0 });
        handle("c").dispatchEvent(p("pointerdown", from.left + 4, from.top + 4));
        window.dispatchEvent(p("pointermove", to.right - 10, to.top + 10));
        window.dispatchEvent(p("pointerup", to.right - 10, to.top + 10));
        if (ids() !== "bac") throw new Error(`dragged: ${ids()}`);
        // Reset: the declared layout (after the click a drag swallows).
        await new Promise((r) => setTimeout(r));
        d.querySelectorAll<HTMLButtonElement>(".ui-dashboard__toolbar button")[1]!.click();
        if (ids() !== "abc" || JSON.stringify(d.layout[1]) !== '{"id":"b","span":3,"rows":2}') throw new Error("reset");
      } finally {
        d.remove();
        localStorage.removeItem("ui-dashboard:test-dash");
      }
    },
  ],
];
