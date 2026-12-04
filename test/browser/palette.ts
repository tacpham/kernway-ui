// ui-command-palette: Ctrl+K opens it with the focus in the search; results are grouped (commands,
// screens, records from the data client), best first; arrows and Enter pick; a command runs, a
// screen's href goes through a cancelable ui-command; closing gives the focus back.
import "../../src/components/command-palette/ui-command-palette.ts";
import type { UiCommandPalette } from "../../src/components/command-palette/ui-command-palette.ts";
import { UiDataClient } from "../../src/data/client.ts";
import { UiMemoryAdapter } from "../../src/data/memory-adapter.ts";
import { uiCommand } from "../../src/dom/command.ts";

const until = async (ok: () => boolean, what: string): Promise<void> => {
  for (let i = 0; i < 100; i++, await new Promise((r) => setTimeout(r, 20))) if (ok()) return;
  throw new Error(`timed out: ${what}`);
};

export const paletteTests: [string, () => Promise<void>][] = [
  [
    "ui-command-palette: Ctrl+K, grouped and ranked results, records, arrows and Enter, focus back",
    async () => {
      const ran: string[] = [];
      const palette = document.createElement("ui-command-palette") as UiCommandPalette;
      palette.setAttribute("lang", "en-US");
      palette.commands = [
        { label: "New order", keywords: ["invoice"], shortcut: "Alt+N", run: () => ran.push("new") },
        { label: "Print the order list", run: () => ran.push("print") },
      ];
      palette.nav = [{ label: "Home", href: "/" }, { label: "Sales", children: [{ label: "Orders", href: "/orders" }, { label: "Reorders", href: "/reorders" }, { label: "Refunds", href: "/refunds", roles: ["manager"] }] }];
      palette.roles = ["clerk"];
      palette.data = new UiDataClient(new UiMemoryAdapter({ customers: [{ id: 1, name: "Ann Lee" }, { id: 2, name: "Annette Roy" }, { id: 3, name: "Ben Moss" }] }));
      palette.sources = [{ resource: "customers", labelField: "name", group: "Customers", href: (o) => `/customers/${String(o.id)}` }];
      const picked: string[] = [];
      palette.addEventListener("ui-command", (e) => {
        const item = (e as CustomEvent<{ item: { label: string; href?: string } }>).detail.item;
        picked.push(item.label);
        if (item.href) e.preventDefault();
      });
      const start = document.createElement("button");
      start.textContent = "start";
      document.getElementById("stage")?.append(start, palette);
      const input = palette.querySelector<HTMLInputElement>("input")!;
      const groups = (): string[] => [...palette.querySelectorAll("[role=group]")].map((g) => `${g.querySelector(".ui-palette__group-name")?.textContent}: ${[...g.querySelectorAll("[role=option] .ui-palette__label")].map((o) => o.textContent).join(", ")}`);
      const type = (text: string): void => {
        input.value = text;
        input.dispatchEvent(new Event("input"));
      };
      const key = (k: string): void => void input.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }));
      try {
        start.focus();
        const ctrlK = new KeyboardEvent("keydown", { key: "k", ctrlKey: true, bubbles: true, cancelable: true });
        document.body.dispatchEvent(ctrlK);
        if (!palette.isOpen || !ctrlK.defaultPrevented || document.activeElement !== input) throw new Error("ctrl+k opens with focus in the search");
        if (input.getAttribute("role") !== "combobox" || input.getAttribute("aria-controls") !== palette.querySelector("[role=listbox]")?.id) throw new Error("combobox");
        if (JSON.stringify(groups()) !== JSON.stringify(["Commands: New order, Print the order list", "Screens: Home, Orders, Reorders"])) throw new Error(JSON.stringify(groups()));
        type("order");
        // The group of the best result first: "Orders" starts with the text.
        if (JSON.stringify(groups()) !== JSON.stringify(["Screens: Orders, Reorders", "Commands: New order, Print the order list"])) throw new Error(JSON.stringify(groups()));
        if (palette.querySelector(".ui-palette__hint")?.textContent !== "Sales") throw new Error("screen path hint");
        if (palette.querySelector("kbd")?.textContent !== "Alt+N") throw new Error("shortcut hint");
        key("ArrowDown");
        if (input.getAttribute("aria-activedescendant") !== palette.querySelectorAll("[role=option]")[1]!.id) throw new Error("arrow marks the next");
        // A keyword finds a command; Enter runs the one marked; the focus goes back.
        type("invoice");
        if (JSON.stringify(groups()) !== '["Commands: New order"]') throw new Error(JSON.stringify(groups()));
        type("print");
        key("Enter");
        if (JSON.stringify(ran) !== '["print"]' || palette.isOpen || document.activeElement !== start) throw new Error(`run: ${ran} open=${palette.isOpen}`);
        // Records from 2 letters on, after a pause.
        palette.open("ann");
        await until(() => groups().some((g) => g.startsWith("Customers")), `records: ${JSON.stringify(groups())}`);
        if (!groups().includes("Customers: Ann Lee, Annette Roy")) throw new Error(JSON.stringify(groups()));
        key("ArrowUp");
        key("Enter");
        if (picked.at(-1) !== "Annette Roy" || palette.isOpen) throw new Error(`record pick: ${picked}`);
        // Nothing found; the close command.
        palette.open("zzz");
        if (palette.querySelector(".ui-palette__empty")?.textContent !== "Nothing found.") throw new Error("empty");
        uiCommand(palette, "close");
        if (palette.isOpen) throw new Error("close command");
      } finally {
        palette.close();
        palette.remove();
        start.remove();
      }
    },
  ],
];
