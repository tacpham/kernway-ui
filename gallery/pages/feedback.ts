// Feedback and overlays: a dialog and a drawer, toasts with Undo, alerts and a banner, and the waiting
// states (spinner, skeleton, an overlay over a panel that reloads).
import "../../src/components/dialog/ui-dialog.ts";
import "../../src/components/alert/ui-alert.ts";
import "../../src/components/loading/ui-loading.ts";
import "../../src/components/popover/ui-popover.ts";
import type { UiDialog } from "../../src/components/dialog/ui-dialog.ts";
import { uiToast } from "../../src/components/toast/ui-toast.ts";
import "../../src/components/offline/ui-offline.ts";
import "../../src/components/tour/ui-tour.ts";
import type { UiTour } from "../../src/components/tour/ui-tour.ts";
import "../../src/components/table/ui-table.ts";
import type { UiTable } from "../../src/components/table/ui-table.ts";
import { UiDataClient } from "../../src/data/client.ts";
import { UiMemoryAdapter } from "../../src/data/memory-adapter.ts";
import { makeConnection, resilient } from "../../src/data/resilient.ts";
import type { UiSchema } from "../../src/schema/types.ts";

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
  const log = document.createElement("p");
  log.className = "gallery-log";
  log.setAttribute("aria-label", "Last result");

  const overlays = section(
    frame,
    "Dialog and drawer",
    `<button type="button" class="ui-button" data-ui-primary data-open="dialog">Rename order</button>
     <button type="button" class="ui-button" commandfor="gallery-history" command="--open">Order history</button>
     <button type="button" class="ui-button" id="gallery-filters">Filters</button>
     <ui-popover for="gallery-filters" heading="Filter orders">
       <label class="gallery-field">Status <select class="ui-control"><option>Any</option><option>Paid</option><option>Shipped</option></select></label>
       <label class="gallery-field">Customer <input class="ui-control" placeholder="Name"></label>
     </ui-popover>
     <ui-dialog heading="Rename order" size="small">
       <label class="gallery-field">New name <input class="ui-control" value="ORD-0042"></label>
       <button type="button" class="ui-button" data-ui-slot="footer" data-close="">Cancel</button>
       <button type="button" class="ui-button" data-ui-primary data-ui-slot="footer" data-close="save">Save</button>
     </ui-dialog>
     <ui-drawer id="gallery-history" heading="Order history">
       <ol class="gallery-history"><li>Nov 14 · created by Cara Park</li><li>Nov 15 · paid</li><li>Nov 16 · shipped</li></ol>
       <button type="button" class="ui-button" data-ui-slot="footer" commandfor="gallery-history" command="--close">Close</button>
     </ui-drawer>`,
  );
  // The drawer opens and closes through commands (command + commandfor), with no script here.
  overlays.querySelector("ui-drawer")?.addEventListener("ui-close", () => (log.textContent = "drawer closed"));
  overlays.addEventListener("click", (e) => {
    const b = (e.target as Element).closest<HTMLButtonElement>("button");
    if (!b) return;
    if (b.dataset["open"]) {
      const d = overlays.querySelector<UiDialog>(`ui-${b.dataset["open"]}`);
      void d?.show().then((v) => (log.textContent = `closed with "${v}"`));
    } else if (b.dataset["close"] !== undefined) b.closest<UiDialog>("ui-dialog, ui-drawer")?.close(b.dataset["close"]);
  });

  const toasts = section(
    frame,
    "Toasts",
    `<button type="button" class="ui-button" data-toast="saved">Save</button>
     <button type="button" class="ui-button" data-toast="deleted">Delete with Undo</button>
     <button type="button" class="ui-button" data-ui-danger data-toast="failed">Fail</button>`,
  );
  toasts.addEventListener("click", (e) => {
    const kind = (e.target as Element).closest<HTMLElement>("[data-toast]")?.dataset["toast"];
    if (kind === "saved") uiToast(toasts, { message: "Changes saved", tone: "success" });
    if (kind === "deleted") uiToast(toasts, { message: "Order ORD-0042 deleted", action: { label: "Undo", run: () => (log.textContent = "undone") } });
    if (kind === "failed") uiToast(toasts, { message: "Could not reach the server. Your changes are kept.", tone: "danger" });
  });

  section(
    frame,
    "Alerts",
    `<ui-alert heading="Prices change on January 1" style="flex: 1 1 100%">The new price list applies to orders placed from then on. <a href="#prices">See the new prices</a></ui-alert>
     <ui-alert tone="success" style="flex: 1 1 100%">The import finished: 812 rows added.</ui-alert>
     <ui-alert tone="warning" heading="Payment overdue" dismissible style="flex: 1 1 100%">Invoice INV-2026-118 was due 9 days ago.</ui-alert>
     <ui-alert tone="danger" heading="3 rows could not be imported" style="flex: 1 1 100%">Rows 14, 20 and 31 have no customer. Fix the file and import it again.</ui-alert>
     <ui-banner tone="warning" style="flex: 1 1 100%">Scheduled maintenance tonight from 22:00 to 23:00.</ui-banner>`,
  );

  const waiting = section(
    frame,
    "Waiting",
    `<ui-spinner label="Saving"></ui-spinner>
     <div class="gallery-panel" aria-label="Customer card"><ui-skeleton shape="circle"></ui-skeleton><ui-skeleton lines="3" style="flex: 1"></ui-skeleton></div>
     <div class="gallery-panel" aria-label="Orders this week">
       <p>42 orders this week, 7 more than last week.</p>
       <button type="button" class="ui-button" data-reload>Reload</button>
       <ui-loading-overlay label="Reloading orders"></ui-loading-overlay>
     </div>`,
  );
  waiting.querySelector("[data-reload]")?.addEventListener("click", () => {
    const o = waiting.querySelector("ui-loading-overlay");
    o?.setAttribute("active", "");
    setTimeout(() => o?.removeAttribute("active"), 1500);
  });
  frame.append(log);
  live(frame);
  tour(frame);
}

/** A tour of this page: three parts of it, then a closing step with no target. */
function tour(frame: HTMLElement): void {
  const h = document.createElement("h2");
  h.className = "gallery-subtitle";
  h.textContent = "Tour (ui-tour)";
  const guide = document.createElement("ui-tour") as UiTour;
  guide.setAttribute("label", "Feedback page");
  guide.steps = [
    { target: "#gallery-tour-start", title: "Start here", text: "This button starts the tour again at any time." },
    { target: "#gallery-frame h2", title: "Dialogs and drawers", text: "Each part of the page shows one family of components." },
    { target: "ui-offline", title: "Connection", text: "This bar appears when the connection drops and says how many changes wait." },
    { title: "That is all", text: "Escape or Skip ends a tour at any step." },
  ];
  const start = document.createElement("button");
  start.type = "button";
  start.id = "gallery-tour-start";
  start.className = "ui-button";
  start.textContent = "Take the tour";
  start.addEventListener("click", () => guide.start());
  frame.append(h, start, guide);
}

/** Offline and real time, simulated: a connection of the page's own, and "someone else" writing. */
function live(frame: HTMLElement): void {
  const h = document.createElement("h2");
  h.className = "gallery-subtitle";
  h.textContent = "Offline and real time (ui-offline, resilient, client.receive)";
  const conn = makeConnection(true);
  const bar = document.createElement("ui-offline");
  (bar as unknown as { connection: typeof conn }).connection = conn;
  const memory = new UiMemoryAdapter({ notes: [{ id: 1, title: "Call the supplier", version: 1 }, { id: 2, title: "Count the stock", version: 1 }] });
  const client = new UiDataClient(resilient(memory, { connection: conn }));
  const table = document.createElement("ui-table") as UiTable;
  table.schema = { type: "object", resource: "notes", title: "Notes", properties: { title: { type: "string", title: "Note" } } } as unknown as UiSchema;
  table.data = client;
  const button = (text: string, run: () => void): HTMLButtonElement => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "ui-button";
    b.textContent = text;
    b.addEventListener("click", run);
    return b;
  };
  let n = 3;
  const tools = document.createElement("div");
  tools.className = "gallery-demo";
  tools.append(
    button("Go offline / online", () => (conn.online.value = !conn.online.peek())),
    button("Add a note (held while offline)", () => void client.save("notes", { title: `My note ${n++}` })),
    button("Someone else adds a note", () =>
      void memory.create("notes", { title: `Their note ${n++}` }).then((r) => client.receive({ resource: "notes", op: "create", id: r["id"] as number, version: 1 })),
    ),
  );
  frame.append(h, bar, tools, table);
}
