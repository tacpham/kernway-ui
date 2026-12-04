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
import "../../src/components/image-view/ui-image-view.ts";
import "../../src/components/qrcode/ui-qrcode.ts";
import "../../src/components/barcode/ui-barcode.ts";
import { UiTimeline } from "../../src/components/timeline/ui-timeline.ts";
import { UiDiff } from "../../src/components/diff/ui-diff.ts";
import { UiGallery } from "../../src/components/image-view/ui-gallery.ts";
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

  // Pictures (ui-gallery, ui-image-view): drawn as SVG here, so the gallery needs no image files.
  const pics = document.createElement("h2");
  pics.className = "gallery-subtitle";
  pics.textContent = "Pictures (ui-gallery, ui-image-view)";
  const gallery = new UiGallery();
  gallery.setAttribute("label", "Shop photos");
  gallery.images = PICTURES.map(([name, hue], i) => ({ src: picture(name, hue, 1600, 1200), thumb: picture(name, hue, 400, 300), alt: `${name} (picture ${i + 1})`, caption: `${name}: a drawn placeholder` }));
  const out = document.createElement("output");
  out.className = "gallery-log";
  gallery.addEventListener("ui-change", (e) => (out.textContent = `index: ${(e as CustomEvent<{ index: number }>).detail.index}`));
  const view = document.createElement("ui-image-view");
  view.setAttribute("src", picture("Floor plan", 200, 1200, 800));
  view.setAttribute("alt", "Floor plan of the shop");
  const note = document.createElement("p");
  note.textContent = "Double click, pinch, Ctrl + wheel or + − 0 to zoom; drag or the arrows to move. Full screen opens the viewer.";
  frame.append(pics, gallery, out, note, view);

  const history = document.createElement("h2");
  history.className = "gallery-subtitle";
  history.textContent = "History (ui-timeline)";
  const timeline = new UiTimeline();
  timeline.setAttribute("label", "Order history");
  const ago = (days: number, hours: number): string => new Date(Date.now() - days * 86_400_000 - hours * 3_600_000).toISOString();
  timeline.items = [
    { at: ago(0, 1), title: "Delivered", text: "Left at the front desk.", by: "Courier", tone: "success" },
    { at: ago(0, 5), title: "Out for delivery", by: "Courier" },
    { at: ago(1, 2), title: "Payment failed, retried", text: "The card was declined once.", tone: "warning" },
    { at: ago(1, 3), title: "Paid", by: "Ann Lee" },
    { at: ago(4, 0), title: "Order placed", by: "Ann Lee", tone: "info" },
    { at: new Date(Date.now() - 9 * 86_400_000).toISOString().slice(0, 10), title: "Quote sent", text: "A day without a time." },
  ];
  frame.append(history, timeline);

  const changes = document.createElement("h2");
  changes.className = "gallery-subtitle";
  changes.textContent = "Changes (ui-diff)";
  const diff = new UiDiff();
  diff.setAttribute("label", "Order ORD-0042");
  diff.setAttribute("previous-label", "Your version");
  diff.setAttribute("current-label", "Latest version");
  diff.setAttribute("only-changed", "");
  diff.schema = ordersSchema;
  diff.previous = { code: "ORD-0042", customer: "Cara Park", total: 1249000, paid: false, note: "Deliver to the back door before noon." };
  diff.current = { code: "ORD-0042", customer: "Cara Park", total: 1299000, paid: true, note: "Deliver to the front door before 10 am.", status: "paid" };
  frame.append(changes, diff);
  section(
    frame,
    "QR codes and barcodes",
    `<ui-qrcode value="https://example.com/orders/ORD-0042" label="Link to order ORD-0042"></ui-qrcode>
     <ui-qrcode value="Order ORD-0042, 3 items, paid" level="H" style="--ui-qrcode-size: 7rem"></ui-qrcode>
     <ui-barcode value="ORD-0042"></ui-barcode>
     <ui-barcode value="400638133393" format="ean13"></ui-barcode>`,
  );
}

const PICTURES: [string, number][] = [["Front door", 12], ["Counter", 48], ["Shelves", 140], ["Store room", 210], ["Garden", 100]];

/** A placeholder picture: a gradient, a grid to see the zoom, and its name. */
function picture(name: string, hue: number, w: number, h: number): string {
  const lines = Array.from({ length: 9 }, (_, i) => `<path d="M${(w * (i + 1)) / 10} 0V${h}M0 ${(h * (i + 1)) / 10}H${w}"/>`).join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><defs><linearGradient id="g" x2="1" y2="1"><stop offset="0" stop-color="hsl(${hue} 70% 55%)"/><stop offset="1" stop-color="hsl(${hue + 40} 60% 30%)"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#g)"/><g stroke="#fff" stroke-opacity=".25" stroke-width="${w / 400}">${lines}</g><text x="50%" y="50%" fill="#fff" font-family="sans-serif" font-size="${w / 12}" text-anchor="middle" dominant-baseline="middle">${name}</text></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}
