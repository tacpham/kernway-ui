// The app frame: ui-shell with a ui-nav-menu. It follows the window, not the gallery frame: resize the
// window (or use the Reins viewport) to see the full sidebar, the icon rail and the drawer.
import "../../src/components/shell/ui-shell.ts";
import "../../src/components/shell/ui-nav-menu.ts";
import "../../src/components/locale-switch/ui-locale-switch.ts";
import type { UiNavMenu } from "../../src/components/shell/ui-nav-menu.ts";
import "../../src/components/command-palette/ui-command-palette.ts";
import type { UiCommandPalette } from "../../src/components/command-palette/ui-command-palette.ts";
import { UiDataClient } from "../../src/data/client.ts";
import { UiMemoryAdapter } from "../../src/data/memory-adapter.ts";

export function render(frame: HTMLElement): void {
  frame.innerHTML = `
    <ui-shell>
      <span data-ui-slot="brand">Northwind</span>
      <ui-nav-menu data-ui-slot="nav" current="#orders"></ui-nav-menu>
      <div data-ui-slot="actions" class="gallery-demo">
        <ui-locale-switch locales="en,de" storage-key="gallery-locale"></ui-locale-switch>
        <button type="button" class="ui-button" commandfor="gallery-palette" command="--open" aria-keyshortcuts="Control+K Meta+K">Search <kbd>Ctrl K</kbd></button>
        <label class="gallery-role">Role
          <select class="ui-control" data-role><option value="clerk">clerk</option><option value="manager">manager</option><option value="">all</option></select>
        </label>
      </div>
      <h2 class="gallery-subtitle">Orders</h2>
      <p>The screen goes here. Resize the window: the sidebar folds to an icon rail below 1024 px and
      becomes a drawer below 768 px. The menu button folds it on a wide window too.</p>
    </ui-shell>
    <ui-command-palette id="gallery-palette"></ui-command-palette>`;
  const menu = frame.querySelector<UiNavMenu>("ui-nav-menu");
  if (!menu) return;
  menu.items = [
    { label: "Dashboard", href: "#dashboard", icon: "⌂" },
    {
      label: "Sales",
      icon: "$",
      children: [
        { label: "Orders", href: "#orders", badge: "12" },
        { label: "Invoices", href: "#invoices" },
        { label: "Refunds", href: "#refunds", roles: ["manager"] },
      ],
    },
    { label: "Customers", href: "#customers", icon: "☺" },
    { label: "Reports", icon: "▤", children: [{ label: "Margins", href: "#margins", roles: ["manager"] }, { label: "Stock", href: "#stock" }] },
    { label: "Settings", href: "#settings", icon: "⚙", roles: ["manager"] },
  ];
  menu.roles = ["clerk"];
  frame.querySelector<HTMLSelectElement>("[data-role]")?.addEventListener("change", (e) => {
    const v = (e.target as HTMLSelectElement).value;
    menu.roles = v ? [v] : null;
    palette.roles = menu.roles;
  });
  // Ctrl+K (⌘K) or the Search button: screens from the menu, commands, customers from the data client.
  const palette = frame.querySelector<UiCommandPalette>("ui-command-palette")!;
  const said = (text: string): void => void (frame.querySelector(".gallery-subtitle")!.textContent = text);
  palette.nav = menu.items;
  palette.roles = menu.roles;
  palette.commands = [
    { label: "New order", keywords: ["sale", "invoice"], shortcut: "Alt+N", run: () => said("New order") },
    { label: "Switch to the manager role", keywords: ["permissions"], run: () => void (palette.roles = menu.roles = ["manager"]) },
    { label: "Print this page", keywords: ["paper"], shortcut: "Ctrl+P", run: () => said("Printing…") },
  ];
  palette.data = new UiDataClient(new UiMemoryAdapter({ customers: ["Ann Lee", "Annette Roy", "Ben Moss", "Cara Park", "Émile Martin", "Dan Reed"].map((name, i) => ({ id: i + 1, name })) }));
  palette.sources = [{ resource: "customers", labelField: "name", group: "Customers", href: (o) => `#customers/${String(o.id)}` }];
  palette.addEventListener("ui-command", (e) => {
    const item = (e as CustomEvent<{ item: { label: string; href?: string } }>).detail.item;
    if (!item.href) return;
    // The app's router would open the screen; here the menu marks it and the title says it.
    e.preventDefault();
    menu.setAttribute("current", item.href.split("/")[0]!);
    said(item.label);
  });
  // Following a link marks it current (the app's router would do this).
  menu.addEventListener("ui-navigate", (e) => {
    const href = (e as CustomEvent<{ item: { href?: string } }>).detail.item.href;
    if (href) menu.setAttribute("current", href);
  });
}
