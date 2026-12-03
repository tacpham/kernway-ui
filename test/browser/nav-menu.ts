// ui-nav-menu in an icon rail: groups say what can be seen.
import "../../src/components/shell/ui-nav-menu.ts";
import type { UiNavMenu } from "../../src/components/shell/ui-nav-menu.ts";

const equal = (actual: unknown, expected: unknown, what: string): void => {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) throw new Error(`${what}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
};

export const navMenuTests: [string, () => Promise<void>][] = [
  [
    "ui-nav-menu rail: groups are collapsed to assistive tech, and pressing one opens it",
    async () => {
      const menu = document.createElement("ui-nav-menu") as UiNavMenu;
      menu.setAttribute("current", "/orders");
      document.getElementById("stage")?.append(menu);
      menu.items = [
        { label: "Home", href: "/" },
        { label: "Sales", children: [{ label: "Orders", href: "/orders" }] },
      ];
      try {
        const group = menu.querySelector<HTMLButtonElement>(".ui-nav-menu__group")!;
        const sub = document.getElementById(group.getAttribute("aria-controls")!)!;
        equal(group.getAttribute("aria-expanded"), "true", "the current page's group is open");
        menu.toggleAttribute("rail", true);
        equal(group.getAttribute("aria-expanded"), "false", "in the rail nothing under it shows");
        const seen: boolean[] = [];
        menu.addEventListener("ui-nav-group", (e) => seen.push((e as CustomEvent<{ open: boolean }>).detail.open));
        group.click();
        equal(seen, [true], "pressing it in the rail opens it, never closes it");
        equal(sub.hidden, false, "its items are shown");
        menu.toggleAttribute("rail", false);
        equal(group.getAttribute("aria-expanded"), "true", "out of the rail it says open again");
        group.click();
        equal([group.getAttribute("aria-expanded"), sub.hidden], ["false", true], "and toggles as usual");
      } finally {
        menu.remove();
      }
    },
  ],
];
