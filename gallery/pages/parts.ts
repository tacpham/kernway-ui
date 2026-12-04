// Parts that close the gaps against the five kits (coverage.md): toolbar, split button and menu bar,
// avatar group, in-place edit, watermark, org chart, chat, bottom nav, speed dial and back to top.
import "../../src/components/toolbar/ui-toolbar.ts";
import "../../src/components/fab/ui-speed-dial.ts";
import "../../src/components/avatar/ui-avatar.ts";
import "../../src/components/inplace/ui-inplace.ts";
import "../../src/components/watermark/ui-watermark.ts";
import "../../src/components/shell/ui-bottom-nav.ts";
import "../../src/components/org-chart/ui-org-chart.ts";
import "../../src/components/chat/ui-chat.ts";
import type { UiToolbar } from "../../src/components/toolbar/ui-toolbar.ts";
import type { UiSpeedDial } from "../../src/components/fab/ui-speed-dial.ts";
import type { UiBottomNav } from "../../src/components/shell/ui-bottom-nav.ts";
import type { UiOrgChart } from "../../src/components/org-chart/ui-org-chart.ts";
import type { UiChat } from "../../src/components/chat/ui-chat.ts";

function section(frame: HTMLElement, title: string, html: string): HTMLElement {
  const h = document.createElement("h2");
  h.className = "gallery-subtitle";
  h.textContent = title;
  const box = document.createElement("div");
  box.className = "gallery-demo";
  box.innerHTML = html;
  frame.append(h, box);
  return box;
}

export function render(frame: HTMLElement): void {
  const said = document.createElement("p");
  said.setAttribute("role", "status");
  const tools = section(
    frame,
    "Toolbar",
    `<ui-toolbar label="Text">
       <button class="ui-button" data-ui-toggle aria-pressed="true">Bold</button>
       <button class="ui-button" data-ui-toggle aria-pressed="false">Italic</button>
       <span class="ui-toolbar__separator" role="separator"></span>
       <span class="ui-split-button" role="group" aria-label="Save">
         <button class="ui-button" data-ui-primary>Save</button>
         <button class="ui-button" data-ui-primary data-ui-menu="save" aria-label="More ways to save">▾</button>
       </span>
       <button class="ui-button" data-ui-menu="view">View</button>
       <button class="ui-button" disabled>Archive</button>
     </ui-toolbar>`,
  );
  const bar = tools.querySelector<UiToolbar>("ui-toolbar")!;
  bar.menus = {
    save: [{ name: "copy", label: "Save a copy" }, { name: "template", label: "Save as template" }],
    view: [{ name: "list", label: "List", checked: true, radio: true }, { name: "board", label: "Board", checked: false, radio: true }],
  };
  bar.addEventListener("ui-pick", (e) => (said.textContent = `Picked ${(e as CustomEvent).detail.item.label}`));
  tools.append(said);

  section(
    frame,
    "Avatar group",
    `<ui-avatar-group max="4" label="Assigned to">${["Ann Lee", "Ben Ito", "Cara Park", "Dan Roe", "Eve Moss", "Finn Hale"].map((n) => `<ui-avatar name="${n}"></ui-avatar>`).join("")}</ui-avatar-group>
     <ui-avatar-group max="3" size="small" label="Watching">${["Gia Tran", "Hugo Bell"].map((n) => `<ui-avatar name="${n}"></ui-avatar>`).join("")}</ui-avatar-group>`,
  );

  section(frame, "In-place edit", `<p>Title: <ui-inplace label="Title" value="Spring window"></ui-inplace></p><p>Note: <ui-inplace label="Note" type="textarea"></ui-inplace></p>`);

  section(frame, "Watermark", `<ui-watermark text="Confidential · Draft" style="flex: 1 1 100%"><p>Quarterly figures for review. The mark is drawn over the content and prints with it; the text below stays selectable and every control still works.</p><button class="ui-button">Still clickable</button></ui-watermark>`);

  const org = section(frame, "Organization chart", `<ui-org-chart label="Company" style="flex: 1 1 100%"></ui-org-chart>`).querySelector<UiOrgChart>("ui-org-chart")!;
  org.nodes = [
    {
      id: "ceo",
      title: "Ann Lee",
      subtitle: "Chief executive",
      children: [
        { id: "cto", title: "Ben Ito", subtitle: "Technology", children: [{ id: "web", title: "Cara Park", subtitle: "Web" }, { id: "ops", title: "Dan Roe", subtitle: "Operations" }] },
        { id: "cfo", title: "Eve Moss", subtitle: "Finance", children: [{ id: "acc", title: "Finn Hale", subtitle: "Accounts" }] },
        { id: "coo", title: "Gia Tran", subtitle: "Stores", collapsed: true, children: [{ id: "s1", title: "Hugo Bell", subtitle: "North" }, { id: "s2", title: "Iris Kent", subtitle: "South" }] },
      ],
    },
  ];

  const chat = section(frame, "Chat", `<ui-chat label="Order ORD-0042" me="u1" style="flex: 1 1 100%"></ui-chat>`).querySelector<UiChat>("ui-chat")!;
  chat.messages = [
    { id: "m1", author: "u2", name: "Ben Ito", text: "The parcel left the warehouse.", at: "2027-03-08T09:12:00Z" },
    { id: "m2", author: "u1", name: "Ann Lee", text: "Thanks. Can the customer pick it up instead?", at: "2027-03-08T09:15:00Z" },
    { id: "m3", author: "u2", name: "Ben Ito", text: "Yes, from the North store after 2 pm.", at: "2027-03-09T08:01:00Z" },
    { id: "m4", author: "u2", name: "Ben Ito", text: "I will add a note to the order.", at: "2027-03-09T08:02:00Z" },
  ];
  let n = 5;
  chat.addEventListener("ui-send", (e) => {
    const id = `m${n++}`;
    const msg = { id, author: "u1", name: "Ann Lee", text: (e as CustomEvent).detail.text, at: new Date().toISOString() };
    chat.add({ ...msg, pending: true });
    setTimeout(() => chat.add(msg), 600);
  });

  const nav = section(frame, "Bottom navigation", `<div style="flex: 1 1 100%; max-inline-size: 26rem"><ui-bottom-nav current="#orders" label="Demo places"></ui-bottom-nav></div>`).querySelector<UiBottomNav>("ui-bottom-nav")!;
  nav.items = [
    { label: "Home", href: "#home", icon: "⌂" },
    { label: "Orders", href: "#orders", icon: "☰", badge: "3" },
    { label: "Customers", href: "#customers", icon: "☺" },
    { label: "Reports", href: "#reports", icon: "▤" },
  ];
  nav.addEventListener("click", (e) => {
    const a = (e.target as HTMLElement).closest("a");
    if (!a) return;
    e.preventDefault();
    nav.setAttribute("current", a.getAttribute("href")!);
  });

  const dials = section(frame, "Speed dial", `<ui-speed-dial label="New" placement="inline"></ui-speed-dial><ui-speed-dial label="Scan" icon="⌖" placement="inline"></ui-speed-dial><p role="status"></p>`);
  const [many, one] = [...dials.querySelectorAll<UiSpeedDial>("ui-speed-dial")];
  many!.actions = [{ name: "order", label: "New order", icon: "☰" }, { name: "customer", label: "New customer", icon: "☺" }, { name: "note", label: "New note", icon: "✎" }];
  const dialSaid = dials.querySelector("p")!;
  many!.addEventListener("ui-pick", (e) => (dialSaid.textContent = `Picked ${(e as CustomEvent).detail.action.label}`));
  one!.addEventListener("ui-click", () => (dialSaid.textContent = "Scan pressed"));
  frame.append(document.createElement("ui-back-to-top"));
}
