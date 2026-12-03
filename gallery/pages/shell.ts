// The app frame: ui-shell with a ui-nav-menu. It follows the window, not the gallery frame: resize the
// window (or use the Reins viewport) to see the full sidebar, the icon rail and the drawer.
import "../../src/components/shell/ui-shell.ts";
import "../../src/components/shell/ui-nav-menu.ts";
import type { UiNavMenu } from "../../src/components/shell/ui-nav-menu.ts";

export function render(frame: HTMLElement): void {
  frame.innerHTML = `
    <ui-shell>
      <span data-ui-slot="brand">Northwind</span>
      <ui-nav-menu data-ui-slot="nav" current="#orders"></ui-nav-menu>
      <div data-ui-slot="actions">
        <label class="gallery-role">Role
          <select class="ui-control" data-role><option value="clerk">clerk</option><option value="manager">manager</option><option value="">all</option></select>
        </label>
      </div>
      <h2 class="gallery-subtitle">Orders</h2>
      <p>The screen goes here. Resize the window: the sidebar folds to an icon rail below 1024 px and
      becomes a drawer below 768 px. The menu button folds it on a wide window too.</p>
    </ui-shell>`;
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
  });
  // Following a link marks it current (the app's router would do this).
  menu.addEventListener("ui-navigate", (e) => {
    const href = (e as CustomEvent<{ item: { href?: string } }>).detail.item.href;
    if (href) menu.setAttribute("current", href);
  });
}
