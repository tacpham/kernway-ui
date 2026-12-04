// Navigation and layout: breadcrumb, pagination, steps, accordion, divider, stack and grid, anchor,
// split panes.
import "../../src/components/breadcrumb/ui-breadcrumb.ts";
import "../../src/components/pagination/ui-pagination.ts";
import "../../src/components/steps/ui-steps.ts";
// ui-accordion is not imported: the loader (started in gallery.ts) brings it when it appears.
import "../../src/components/layout/ui-layout.ts";
import "../../src/components/split/ui-split.ts";
import type { UiSteps } from "../../src/components/steps/ui-steps.ts";

function section(frame: HTMLElement, title: string, html: string, id: string): HTMLElement {
  const h = document.createElement("h2");
  h.className = "gallery-subtitle";
  h.textContent = title;
  h.id = id;
  const box = document.createElement("div");
  box.className = "gallery-demo";
  box.innerHTML = html;
  frame.append(h, box);
  return box;
}

export function render(frame: HTMLElement): void {
  const top = document.createElement("ui-anchor");
  top.setAttribute("for", frame.id || (frame.id = `gallery-nav-${Math.random().toString(36).slice(2, 8)}`));
  frame.append(top);

  section(
    frame,
    "Breadcrumb",
    `<ui-breadcrumb style="flex: 1 1 100%"><a href="#home">Home</a><a href="#orders">Orders</a><span>ORD-0042</span></ui-breadcrumb>
     <ui-breadcrumb style="flex: 1 1 100%"><a href="#home">Home</a><a href="#sales">Sales</a><a href="#regions">Regions</a><a href="#north">North</a><a href="#stores">Stores</a><span>Store 12</span></ui-breadcrumb>`,
    "nav-breadcrumb",
  );

  const pages = section(frame, "Pagination", `<ui-pagination page="3" total="248" size="20" sizes="10 20 50" style="flex: 1 1 100%"></ui-pagination>`, "nav-pagination");
  pages.addEventListener("ui-page", (e) => {
    const { page, size } = (e as CustomEvent<{ page: number; size: number }>).detail;
    const p = pages.querySelector("ui-pagination");
    p?.setAttribute("size", String(size));
    p?.setAttribute("page", String(page));
  });

  const steps = section(
    frame,
    "Steps",
    `<ui-steps current="3" clickable steps="Customer,Items,Delivery,Review" style="flex: 1 1 100%"></ui-steps>
     <ui-steps current="2" style="flex: 1 1 100%"></ui-steps>
     <button type="button" class="ui-button" data-back>Back</button>
     <button type="button" class="ui-button" data-ui-primary data-next>Next</button>`,
    "nav-steps",
  );
  const withHints = steps.querySelectorAll<UiSteps>("ui-steps")[1];
  if (withHints) withHints.steps = [{ label: "Upload", hint: "CSV or XLSX" }, { label: "Match columns", hint: "3 need a choice", error: true }, { label: "Import" }];
  const wizard = steps.querySelector<UiSteps>("ui-steps");
  const go = (n: number): void => wizard?.setAttribute("current", String(Math.min(5, Math.max(1, n))));
  steps.addEventListener("ui-step", (e) => go((e as CustomEvent<{ index: number }>).detail.index));
  steps.querySelector("[data-back]")?.addEventListener("click", () => go(Number(wizard?.getAttribute("current")) - 1));
  steps.querySelector("[data-next]")?.addEventListener("click", () => go(Number(wizard?.getAttribute("current")) + 1));

  section(
    frame,
    "Accordion",
    `<ui-accordion single style="flex: 1 1 100%">
       <details open><summary>Shipping</summary><p>Orders placed before 14:00 leave the same day.</p></details>
       <details><summary>Returns</summary><p>Unopened items can be returned within 30 days.</p></details>
       <details><summary>Payment</summary><p>Card, bank transfer or invoice for business customers.</p></details>
     </ui-accordion>`,
    "nav-accordion",
  );

  section(
    frame,
    "Grid, stack and divider",
    `<ui-grid min="10rem" gap="3" style="flex: 1 1 100%">
       <div class="gallery-panel">North</div><div class="gallery-panel">South</div><div class="gallery-panel">East</div>
       <div class="gallery-panel" data-ui-span="full">All regions</div>
     </ui-grid>
     <ui-divider label="or" style="flex: 1 1 100%"></ui-divider>
     <ui-stack direction="row" gap="2" align="center" wrap>
       <button type="button" class="ui-button">Import</button><ui-divider vertical></ui-divider><button type="button" class="ui-button">Export</button>
     </ui-stack>`,
    "nav-layout",
  );
  const split = section(
    frame,
    "Split panes (ui-split)",
    `<ui-split label="Folders" at="30" min="15" max="70" style="flex: 1 1 100%; block-size: 14rem">
       <div class="gallery-panel" style="block-size: 100%; box-sizing: border-box; margin: 0">Folders: drag the bar, or focus it and use the arrows (Shift by 10), Home, End; Enter folds this pane.</div>
       <ui-split vertical label="Preview" at="60" style="block-size: 100%">
         <div class="gallery-panel" style="block-size: 100%; box-sizing: border-box; margin: 0">Messages</div>
         <div class="gallery-panel" style="block-size: 100%; box-sizing: border-box; margin: 0">Preview</div>
       </ui-split>
     </ui-split>
     <output class="gallery-log"></output>`,
    "nav-split",
  );
  split.addEventListener("ui-change", (e) => (split.querySelector("output")!.textContent = `at: ${(e as CustomEvent<{ at: number }>).detail.at}%`));
}
