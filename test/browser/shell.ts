// ui-shell nav="drawer": the drawer at any window width (closed: inert; the menu button slides it
// over the screen; Escape closes it); removing the attribute follows the window again.
import "../../src/components/shell/ui-shell.ts";
import type { UiShell } from "../../src/components/shell/ui-shell.ts";

export const shellTests: [string, () => Promise<void>][] = [
  [
    "ui-shell nav=drawer: drawer at every width, opens over the screen, back to auto",
    async () => {
      const shell = document.createElement("ui-shell") as UiShell;
      shell.setAttribute("lang", "en-US");
      shell.setAttribute("nav", "drawer");
      shell.innerHTML = `<span data-ui-slot="brand">Brand</span><nav data-ui-slot="nav"><a href="#a">A</a></nav><p>Screen</p>`;
      document.getElementById("stage")?.append(shell);
      try {
        const nav = shell.querySelector<HTMLElement>(".ui-shell__nav")!;
        const toggle = shell.querySelector<HTMLButtonElement>(".ui-shell__toggle")!;
        if (shell.mode !== "drawer" || !nav.inert || toggle.getAttribute("aria-expanded") !== "false") throw new Error(`forced drawer: ${shell.mode}`);
        toggle.click();
        if (!shell.open || nav.inert || toggle.getAttribute("aria-expanded") !== "true") throw new Error("opened");
        document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
        if (shell.open || !nav.inert) throw new Error("escape closes");
        shell.removeAttribute("nav");
        const wide = matchMedia("(min-width: 64rem)").matches;
        if (wide && shell.mode === "drawer") throw new Error("auto follows the window");
      } finally {
        shell.remove();
      }
    },
  ],
];
