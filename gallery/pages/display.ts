// Display components: badges and tags, truncated text with its tooltip, a tooltip on an icon button,
// progress (bar, ring, unknown length, tones), empty states and results, key figures in cards, a
// record's details from the table's schema, avatars.
import "../../src/components/badge/ui-badge.ts";
import "../../src/components/tooltip/ui-tooltip.ts";
import "../../src/components/truncate/ui-truncate.ts";
import "../../src/components/progress/ui-progress.ts";
import "../../src/components/result/ui-result.ts";
import "../../src/components/card/ui-card.ts";
import "../../src/components/avatar/ui-avatar.ts";
import { UiDescriptions } from "../../src/components/descriptions/ui-descriptions.ts";
import { UiList, type UiListItem } from "../../src/components/list/ui-list.ts";
import { ordersSchema } from "./table.ts";

function section(frame: HTMLElement, title: string, html: string): void {
  const h = document.createElement("h2");
  h.className = "gallery-subtitle";
  h.textContent = title;
  const box = document.createElement("div");
  box.className = "gallery-demo";
  box.innerHTML = html;
  frame.append(h, box);
}

export function render(frame: HTMLElement): void {
  section(
    frame,
    "Key figures",
    `<ui-card heading="This month" style="flex: 1 1 100%">
       <button type="button" class="ui-button" data-ui-quiet data-ui-size="small" data-ui-slot="actions">Export</button>
       <div class="gallery-stats">
         <ui-stat label="Revenue" value="48200" format="money" currency="EUR" previous="41000" period="vs last month"></ui-stat>
         <ui-stat label="Orders" value="1284" previous="1301" period="vs last month"></ui-stat>
         <ui-stat label="Refund rate" value="0.021" format="percent" previous="0.034" period="vs last month" lower-is-better></ui-stat>
         <ui-stat label="Visitors" value="4250000" previous="4250000"></ui-stat>
       </div>
       <p data-ui-slot="footer">Figures are updated every hour.</p>
     </ui-card>`,
  );
  const details = new UiDescriptions();
  details.schema = ordersSchema;
  details.value = { code: "ORD-0042", customer: "Cara Park", orderedOn: "2026-11-14", total: 1249000, status: "paid", paid: true };
  const card = document.createElement("ui-card");
  card.setAttribute("heading", "Order ORD-0042");
  card.style.flex = "1 1 100%";
  card.append(details);
  const h = document.createElement("h2");
  h.className = "gallery-subtitle";
  h.textContent = "Details";
  const box = document.createElement("div");
  box.className = "gallery-demo";
  box.append(card);
  frame.append(h, box);
  section(
    frame,
    "Avatars",
    `<ui-avatar name="Ann Lee" size="small"></ui-avatar> <ui-avatar name="Ben Moore"></ui-avatar> <ui-avatar name="Cara Park" size="large"></ui-avatar>
     <ui-avatar name="Élise Moreau"></ui-avatar> <ui-avatar name="Broken Picture" src="/missing.png"></ui-avatar>
     <span class="gallery-person"><ui-avatar name="Dan Reed" size="small" decorative></ui-avatar> Dan Reed</span>`,
  );
  section(
    frame,
    "Badges and tags",
    `<ui-badge>Draft</ui-badge> <ui-badge tone="primary">New</ui-badge> <ui-badge tone="success">Paid</ui-badge>
     <ui-badge tone="warning">Due soon</ui-badge> <ui-badge tone="danger">Cancelled</ui-badge>
     <ui-tag>Wholesale</ui-tag> <ui-tag tone="primary">Priority</ui-tag> <ui-tag tone="danger">Blocked</ui-tag>`,
  );
  section(
    frame,
    "Truncated text",
    `<div style="inline-size: min(18rem, 100%)"><ui-truncate>Order notes: deliver to the back door, call ten minutes before arriving, and leave the parcel with the neighbour if nobody answers.</ui-truncate></div>
     <div style="inline-size: min(18rem, 100%)"><ui-truncate lines="2">Two lines at most: deliver to the back door, call ten minutes before arriving, and leave the parcel with the neighbour if nobody answers.</ui-truncate></div>
     <div style="inline-size: min(18rem, 100%)"><ui-truncate>Short enough to fit.</ui-truncate></div>`,
  );
  section(
    frame,
    "Tooltip",
    `<ui-tooltip text="Copies the link to this order"><button type="button" class="ui-button" data-ui-quiet>Copy link</button></ui-tooltip>`,
  );
  section(
    frame,
    "Progress",
    `<ui-progress label="Uploading invoices.pdf" value="42" style="flex: 1 1 14rem"></ui-progress>
     <ui-progress label="Import failed at row 812" value="81" tone="danger" style="flex: 1 1 14rem"></ui-progress>
     <ui-progress label="Preparing the export" style="flex: 1 1 14rem"></ui-progress>
     <ui-progress label="Storage" value="7.5" max="10" shape="ring"></ui-progress>
     <ui-progress label="Syncing" shape="ring"></ui-progress>`,
  );
  section(
    frame,
    "Empty state",
    `<ui-empty heading="No orders yet" description="Orders you create show up here." style="flex: 1 1 100%">
       <button type="button" class="ui-button" data-ui-primary>New order</button>
       <button type="button" class="ui-button">Import from a file</button>
     </ui-empty>`,
  );
  section(
    frame,
    "Results",
    `<ui-result status="success" heading="Order sent" description="The customer gets an email with the details." style="flex: 1 1 16rem"></ui-result>
     <ui-result status="error" style="flex: 1 1 16rem"><button type="button" class="ui-button">Try again</button></ui-result>
     <ui-result status="403" style="flex: 1 1 16rem"></ui-result>
     <ui-result status="404" style="flex: 1 1 16rem"><a href="/gallery/overview">Back to the start</a></ui-result>`,
  );
  section(
    frame,
    "Lists",
    `<ui-list data-demo="recent" label="Recent orders" style="flex: 1 1 18rem"></ui-list>
     <ui-list data-demo="all" label="All orders" style="flex: 1 1 18rem; block-size: 20rem"></ui-list>`,
  );
  const names = ["Ana Lima", "Ben Moss", "Cara Park", "Émile Martin", "Dan Reed", "Ola Nowak"];
  const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
  const order = (i: number): UiListItem => ({
    id: i,
    title: `ORD-${String(i + 1).padStart(6, "0")}`,
    // Every seventh row has a longer note, so rows differ in height.
    description: i % 7 === 3 ? `${names[i % names.length]} · deliver to the back door, call ten minutes before arriving, the bell does not work` : (names[i % names.length] as string),
    meta: money.format(((i * 7919) % 50000) / 100),
    href: `#order-${i + 1}`,
  });
  const recent = frame.querySelector<UiList>("ui-list[data-demo=recent]");
  if (recent) recent.items = Array.from({ length: 4 }, (_, i) => order(i));
  const all = frame.querySelector<UiList>("ui-list[data-demo=all]");
  if (all) all.items = Array.from({ length: 100_000 }, (_, i) => order(i));
}
