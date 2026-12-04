// The pieces added to cover the five kits (coverage.md): toolbar keys, toggles and menus; speed dial
// and back to top; avatar group; in-place edit; watermark; bottom nav; org chart; chat.
import "../../src/components/toolbar/ui-toolbar.ts";
import "../../src/components/fab/ui-speed-dial.ts";
import "../../src/components/avatar/ui-avatar.ts";
import "../../src/components/inplace/ui-inplace.ts";
import "../../src/components/watermark/ui-watermark.ts";
import "../../src/components/shell/ui-bottom-nav.ts";
import "../../src/components/org-chart/ui-org-chart.ts";
import "../../src/components/chat/ui-chat.ts";
import type { UiToolbar } from "../../src/components/toolbar/ui-toolbar.ts";
import type { UiSpeedDial, UiBackToTop } from "../../src/components/fab/ui-speed-dial.ts";
import type { UiInplace } from "../../src/components/inplace/ui-inplace.ts";
import type { UiBottomNav } from "../../src/components/shell/ui-bottom-nav.ts";
import type { UiOrgChart } from "../../src/components/org-chart/ui-org-chart.ts";
import type { UiChat } from "../../src/components/chat/ui-chat.ts";

const stage = (): HTMLElement => document.getElementById("stage")!;
const tick = (ms = 0): Promise<void> => new Promise((r) => setTimeout(r, ms));
const key = (target: EventTarget, k: string, more: KeyboardEventInit = {}): void => void target.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true, ...more }));
const check = (ok: boolean, what: string): void => {
  if (!ok) throw new Error(what);
};

export const partsTests: [string, () => Promise<void>][] = [
  [
    "ui-toolbar: one tab stop, arrows/Home/End, toggles, a menu button opens its menu and picks",
    async () => {
      const bar = document.createElement("ui-toolbar") as UiToolbar;
      bar.setAttribute("label", "Text");
      bar.innerHTML = `<button class="ui-button" data-ui-toggle aria-pressed="false">Bold</button><button class="ui-button" disabled>Off</button><input aria-label="Size" value="12"><button class="ui-button" data-ui-menu="view">View</button>`;
      bar.menus = { view: [{ name: "grid", label: "Grid" }] };
      stage().append(bar);
      try {
        await tick();
        const [bold, off, size, view] = [...bar.querySelectorAll<HTMLElement>("button, input")];
        check(bar.getAttribute("role") === "toolbar" && bar.getAttribute("aria-label") === "Text", "role");
        check(bold!.tabIndex === 0 && off!.tabIndex === -1 && size!.tabIndex === -1 && view!.tabIndex === -1, "one tab stop");
        bold!.focus();
        key(bold!, "ArrowRight");
        check(document.activeElement === size && off!.tabIndex === -1, "right skips disabled");
        bold!.focus();
        key(bold!, "End");
        check(document.activeElement === view && view!.tabIndex === 0 && bold!.tabIndex === -1, "end");
        key(view!, "Home");
        check(document.activeElement === bold, "home");
        size!.focus();
        key(size!, "ArrowRight");
        check(document.activeElement === size, "text field keeps arrows");
        const changes: boolean[] = [];
        bar.addEventListener("ui-change", (e) => changes.push((e as CustomEvent).detail.pressed));
        bold!.click();
        check(bold!.getAttribute("aria-pressed") === "true" && changes[0] === true, "toggle");
        check(view!.getAttribute("aria-haspopup") === "menu", "haspopup");
        const picks: string[] = [];
        bar.addEventListener("ui-pick", (e) => picks.push(`${(e as CustomEvent).detail.menu}:${(e as CustomEvent).detail.item.name}`));
        view!.focus();
        key(view!, "ArrowDown");
        await tick(30);
        const item = document.querySelector<HTMLElement>("ui-menu [role=menuitem]");
        check(view!.getAttribute("aria-expanded") === "true" && item?.textContent === "Grid", "menu open");
        item!.click();
        await tick(30);
        check(picks.join() === "view:grid" && view!.getAttribute("aria-expanded") === "false", `pick ${picks}`);
      } finally {
        bar.remove();
      }
    },
  ],
  [
    "ui-speed-dial and ui-back-to-top: one action, actions opened and picked, Escape; back to top appears after scrolling",
    async () => {
      const dial = document.createElement("ui-speed-dial") as UiSpeedDial;
      dial.setAttribute("label", "New");
      dial.setAttribute("placement", "inline");
      stage().append(dial);
      const box = document.createElement("div");
      box.id = "parts-scroll";
      box.style.cssText = "block-size: 100px; overflow: auto";
      box.innerHTML = `<div style="block-size: 1000px"></div>`;
      const top = document.createElement("ui-back-to-top") as UiBackToTop;
      top.setAttribute("for", "parts-scroll");
      stage().append(box, top);
      try {
        const main = dial.querySelector<HTMLButtonElement>(".ui-speed-dial__main")!;
        let clicks = 0;
        dial.addEventListener("ui-click", () => clicks++);
        main.click();
        check(clicks === 1 && !main.hasAttribute("aria-expanded") && main.getAttribute("aria-label") === "New", "single action");
        dial.actions = [{ name: "order", label: "New order" }, { name: "customer", label: "New customer" }];
        const picks: string[] = [];
        dial.addEventListener("ui-pick", (e) => picks.push((e as CustomEvent).detail.action.name));
        main.click();
        const actions = [...dial.querySelectorAll<HTMLButtonElement>("[data-ui-action]")];
        check(main.getAttribute("aria-expanded") === "true" && dial.open && document.activeElement === actions[0] && actions[0]!.getAttribute("aria-label") === "New order", "open");
        key(actions[0]!, "ArrowUp");
        check(document.activeElement === actions[1], "arrow up");
        key(document, "Escape");
        check(!dial.open && document.activeElement === main, "escape");
        main.click();
        actions[1]!.click();
        check(picks.join() === "customer" && !dial.open, "pick");
        check(top.hidden === true, "top hidden at first");
        box.scrollTop = 300;
        await tick(50);
        check(top.hidden === false && top.querySelector("button")?.getAttribute("aria-label") === "Back to top", "top shown");
        top.querySelector("button")!.click();
        for (let end = performance.now() + 2000; box.scrollTop >= 1 && performance.now() < end; ) await tick(30);
        check(box.scrollTop < 1 && document.activeElement === box, `back ${box.scrollTop}`);
      } finally {
        dial.remove();
        box.remove();
        top.remove();
      }
    },
  ],
  [
    "ui-avatar-group: past max a +n circle, one label naming everyone",
    async () => {
      const g = document.createElement("ui-avatar-group");
      g.setAttribute("max", "3");
      g.setAttribute("label", "Assigned to");
      g.setAttribute("lang", "en-US");
      g.innerHTML = ["Ann Lee", "Ben Ito", "Cara Park", "Dan Roe", "Eve Moss"].map((n) => `<ui-avatar name="${n}"></ui-avatar>`).join("");
      stage().append(g);
      try {
        await tick();
        const shown = [...g.querySelectorAll<HTMLElement>("ui-avatar")].filter((a) => !a.hidden);
        const more = g.querySelector(".ui-avatar-group__more");
        check(shown.length === 2 && more?.textContent === "+3" && more.getAttribute("title") === "Cara Park, Dan Roe, and Eve Moss", `more ${more?.getAttribute("title")}`);
        check(g.getAttribute("aria-label") === "Assigned to: Ann Lee, Ben Ito and 3 more", g.getAttribute("aria-label") ?? "");
        check(shown.every((a) => a.getAttribute("aria-hidden") === "true"), "decorative");
        g.querySelectorAll("ui-avatar")[4]!.remove();
        g.querySelectorAll("ui-avatar")[3]!.remove();
        await tick();
        check(!g.querySelector(".ui-avatar-group__more") && g.getAttribute("aria-label") === "Assigned to: Ann Lee, Ben Ito, and Cara Park", g.getAttribute("aria-label") ?? "");
      } finally {
        g.remove();
      }
    },
  ],
  [
    "ui-inplace: text becomes a field, Enter saves, Escape cancels, a cancelled ui-change keeps it open",
    async () => {
      const ip = document.createElement("ui-inplace") as UiInplace;
      ip.setAttribute("label", "Title");
      ip.setAttribute("value", "Spring window");
      stage().append(ip);
      try {
        const show = ip.querySelector<HTMLButtonElement>(".ui-inplace__show")!;
        check(show.textContent === "Spring window" && show.getAttribute("aria-label") === "Edit Title: Spring window", "show");
        show.click();
        const input = ip.querySelector<HTMLInputElement>("input")!;
        check(ip.editing && document.activeElement === input && input.labels?.[0]?.textContent === "Title", "editing");
        input.value = "Summer window";
        key(input, "Escape");
        check(!ip.editing && ip.value === "Spring window" && document.activeElement === show, "escape");
        const seen: string[] = [];
        let refuse = true;
        ip.addEventListener("ui-change", (e) => {
          seen.push((e as CustomEvent).detail.value);
          if (refuse) e.preventDefault();
        });
        show.click();
        input.value = "Summer window";
        ip.querySelector("form")!.requestSubmit();
        check(ip.editing && ip.value === "Spring window", "refused");
        refuse = false;
        ip.querySelector("form")!.requestSubmit();
        check(!ip.editing && ip.value === "Summer window" && show.textContent === "Summer window" && seen.length === 2, "saved");
        ip.value = "";
        check(show.textContent === "Empty" && show.hasAttribute("data-ui-empty"), "empty");
      } finally {
        ip.remove();
      }
    },
  ],
  [
    "ui-watermark: draws its text as a tile over the content, taking no clicks",
    async () => {
      const w = document.createElement("ui-watermark");
      w.setAttribute("text", "Confidential <A&B>");
      w.innerHTML = `<button>Under</button>`;
      stage().append(w);
      try {
        const mark = w.style.getPropertyValue("--_mark");
        check(decodeURIComponent(mark).includes("Confidential &#60;A&#38;B&#62;"), "escaped text");
        const after = getComputedStyle(w, "::after");
        check(after.pointerEvents === "none" && after.content !== "none", "overlay");
        const b = w.querySelector("button")!.getBoundingClientRect();
        check(document.elementFromPoint(b.x + 2, b.y + 2)?.tagName === "BUTTON", "click passes through");
      } finally {
        w.remove();
      }
    },
  ],
  [
    "ui-bottom-nav: links with the current one marked, roles hide items, badges read with the label",
    async () => {
      const nav = document.createElement("ui-bottom-nav") as UiBottomNav;
      nav.setAttribute("current", "#orders/42");
      stage().append(nav);
      try {
        nav.items = [
          { label: "Home", href: "#home", icon: "⌂" },
          { label: "Orders", href: "#orders", icon: "🧾", badge: "3" },
          { label: "Reports", href: "#reports", roles: ["manager"] },
        ];
        nav.roles = ["clerk"];
        const links = [...nav.querySelectorAll("a")];
        check(nav.querySelector("nav")?.getAttribute("aria-label") === "Main places" && links.length === 2, `links ${links.length}`);
        check(links[1]!.getAttribute("aria-current") === "page" && links[1]!.getAttribute("aria-label") === "Orders, 3" && !links[0]!.hasAttribute("aria-current"), "current");
      } finally {
        nav.remove();
      }
    },
  ],
  [
    "ui-org-chart: a tree with levels, arrow keys open, close, go to parent and child, Enter opens a record",
    async () => {
      const chart = document.createElement("ui-org-chart") as UiOrgChart;
      stage().append(chart);
      chart.nodes = [
        { id: "ceo", title: "Ann Lee", subtitle: "Chief executive", children: [
          { id: "cto", title: "Ben Ito", subtitle: "Technology", children: [{ id: "dev", title: "Cara Park" }] },
          { id: "cfo", title: "Dan Roe", subtitle: "Finance", collapsed: true, children: [{ id: "acc", title: "Eve Moss" }] },
        ] },
      ];
      try {
        const items = (): string[] => [...chart.querySelectorAll<HTMLElement>("[role=treeitem]")].map((x) => x.dataset["uiId"]!);
        const item = (id: string): HTMLElement => chart.querySelector<HTMLElement>(`[data-ui-id="${id}"]`)!;
        check(items().join() === "ceo,cto,dev,cfo", `shown ${items()}`);
        check(item("ceo").tabIndex === 0 && item("cto").getAttribute("aria-level") === "2" && item("cfo").getAttribute("aria-expanded") === "false", "tree attrs");
        item("ceo").focus();
        key(item("ceo"), "ArrowDown");
        check(document.activeElement === item("cto"), "down");
        key(item("cto"), "ArrowRight");
        check(document.activeElement === item("dev"), "right to child");
        key(item("dev"), "ArrowLeft");
        check(document.activeElement === item("cto"), "left to parent");
        key(item("cto"), "End");
        check(document.activeElement === item("cfo"), "end");
        key(item("cfo"), "ArrowRight");
        check(items().includes("acc") && item("cfo").getAttribute("aria-expanded") === "true" && document.activeElement === item("cfo"), "open");
        key(item("cfo"), "ArrowLeft");
        check(!items().includes("acc") && document.activeElement === item("cfo"), "close");
        const opened: string[] = [];
        chart.addEventListener("ui-node-open", (e) => opened.push((e as CustomEvent).detail.node.id));
        key(item("cfo"), "Enter");
        item("cfo").querySelector<HTMLButtonElement>(".ui-org-chart__toggle")!.click();
        check(opened.join() === "cfo" && items().includes("acc"), "enter, toggle");
      } finally {
        chart.remove();
      }
    },
  ],
  [
    "ui-chat: messages by day, own on the end side, Enter sends, Shift+Enter does not, new messages button when scrolled up",
    async () => {
      const chat = document.createElement("ui-chat") as UiChat;
      chat.setAttribute("me", "u1");
      chat.setAttribute("lang", "en-US");
      chat.style.setProperty("--ui-chat-height", "16rem");
      stage().append(chat);
      try {
        check(chat.querySelector(".ui-chat__empty")?.textContent === "No messages yet", "empty");
        chat.messages = Array.from({ length: 20 }, (_, i) => ({ id: `m${i}`, author: i % 3 ? "u2" : "u1", name: i % 3 ? "Ben Ito" : "Ann Lee", text: `Line ${i} <b>x</b>`, at: `2027-03-0${i < 10 ? 8 : 9}T10:${String(i).padStart(2, "0")}:00Z` }));
        const log = chat.querySelector<HTMLElement>("[role=log]")!;
        check(log.getAttribute("aria-label") === "Messages" && chat.querySelectorAll(".ui-chat__day").length === 2, "days");
        check(chat.querySelector('[data-ui-id="m0"]')!.hasAttribute("data-ui-mine") && !chat.querySelector('[data-ui-id="m1"]')!.hasAttribute("data-ui-mine"), "mine");
        check(chat.querySelector('[data-ui-id="m1"] .ui-chat__text')!.textContent === "Line 1 <b>x</b>" && !chat.querySelector(".ui-chat__text b"), "text only");
        check(Math.abs(log.scrollHeight - log.scrollTop - log.clientHeight) < 2, "at bottom");
        const sent: string[] = [];
        chat.addEventListener("ui-send", (e) => sent.push((e as CustomEvent).detail.text));
        const box = chat.querySelector("textarea")!;
        box.value = "Hello";
        key(box, "Enter", { shiftKey: true });
        check(sent.length === 0, "shift enter");
        key(box, "Enter");
        check(sent.join() === "Hello" && box.value === "", "enter sends");
        log.scrollTop = 0;
        await tick(30);
        chat.add({ id: "m99", author: "u2", name: "Ben Ito", text: "Shipped", at: "2027-03-09T11:00:00Z" });
        const jump = chat.querySelector<HTMLButtonElement>(".ui-chat__jump")!;
        check(log.scrollTop === 0 && !jump.hidden && jump.textContent === "New messages", "no jump while reading");
        jump.click();
        check(jump.hidden && log.scrollHeight - log.scrollTop - log.clientHeight < 2, "jump");
        chat.add({ id: "m100", author: "u1", name: "Ann Lee", text: "Thanks", at: "2027-03-09T11:01:00Z", pending: true });
        check(chat.querySelector('[data-ui-id="m100"]')!.getAttribute("aria-busy") === "true" && chat.querySelector('[data-ui-id="m100"] .ui-chat__meta')!.textContent!.includes("sending"), "pending");
        chat.add({ id: "m100", author: "u1", name: "Ann Lee", text: "Thanks", at: "2027-03-09T11:01:00Z" });
        check(chat.querySelectorAll('[data-ui-id="m100"]').length === 1 && !chat.querySelector('[data-ui-id="m100"]')!.hasAttribute("aria-busy"), "confirmed");
      } finally {
        chat.remove();
      }
    },
  ],
  [
    "RTL: inline arrows follow the writing direction (toolbar, org chart, inlineKey)",
    async () => {
      const box = document.createElement("div");
      box.dir = "rtl";
      box.innerHTML = `<ui-toolbar label="T"><button class="ui-button">A</button><button class="ui-button">B</button></ui-toolbar><ui-org-chart></ui-org-chart>`;
      stage().append(box);
      try {
        const { inlineKey } = await import("../../src/dom/direction.ts");
        check(inlineKey("ArrowLeft", box) === "ArrowRight" && inlineKey("ArrowUp", box) === "ArrowUp" && inlineKey("ArrowLeft", document.body) === "ArrowLeft", "inlineKey");
        await tick();
        const [a, b] = [...box.querySelectorAll<HTMLButtonElement>("button")];
        a!.focus();
        key(a!, "ArrowLeft");
        check(document.activeElement === b, "rtl left goes to next");
        const chart = box.querySelector("ui-org-chart") as UiOrgChart;
        chart.nodes = [{ id: "a", title: "A", children: [{ id: "b", title: "B" }] }];
        const item = (id: string): HTMLElement => chart.querySelector<HTMLElement>(`[data-ui-id="${id}"]`)!;
        item("a").focus();
        key(item("a"), "ArrowLeft");
        check(document.activeElement === item("b"), "rtl left goes to child");
        key(item("b"), "ArrowRight");
        check(document.activeElement === item("a"), "rtl right goes to parent");
      } finally {
        box.remove();
      }
    },
  ],
];
