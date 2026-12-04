// Gallery shell. URL: /gallery/<page>?style=crisp|soft&theme=light|dark|high-contrast
//   &density=compact|normal|comfortable&width=<px>&lang=de&check=1
import { watchErrors, check, writeReport } from "./check.ts";
import { uiAutoload, uiLoadIn } from "../src/dom/loader.ts";
import * as overview from "./pages/overview.ts";
import * as form from "./pages/form.ts";
import * as inputs from "./pages/inputs.ts";
import * as select from "./pages/select.ts";
import * as table from "./pages/table.ts";
import * as pageTemplates from "./pages/page.ts";
import * as display from "./pages/display.ts";
import * as feedback from "./pages/feedback.ts";
import * as navigation from "./pages/navigation.ts";
import * as shell from "./pages/shell.ts";
import * as importPage from "./pages/import.ts";
import * as tree from "./pages/tree.ts";
import * as files from "./pages/files.ts";
import * as playground from "./pages/playground.ts";
import * as charts from "./pages/charts.ts";
import * as scheduler from "./pages/scheduler.ts";
import * as kanban from "./pages/kanban.ts";
import * as gantt from "./pages/gantt.ts";
import * as dashboard from "./pages/dashboard.ts";
import * as designer from "./pages/designer.ts";
import * as parts from "./pages/parts.ts";

interface Page { render(frame: HTMLElement): void | Promise<void> }
const pages: Record<string, Page> = { overview, form, inputs, select, tree, table, import: importPage, files, display, feedback, navigation, shell, page: pageTemplates, playground, charts, scheduler, kanban, gantt, dashboard, designer, parts };

const params = new URLSearchParams(location.search);
if (params.has("check")) watchErrors();

/** Look switches: each one is a URL parameter and a data-ui-* attribute on <html>, changed live. */
const LOOKS = {
  style: { attr: "uiStyle", values: ["crisp", "soft"] },
  theme: { attr: "uiTheme", values: ["light", "dark", "high-contrast"] },
  density: { attr: "uiDensity", values: ["compact", "normal", "comfortable"] },
} as const;
for (const [key, look] of Object.entries(LOOKS)) {
  const v = params.get(key);
  if (v && (look.values as readonly string[]).includes(v)) document.documentElement.dataset[look.attr] = v;
}
const lang = params.get("lang");
if (lang) document.documentElement.lang = lang;

const frame = document.getElementById("gallery-frame") as HTMLElement;
const width = Number(params.get("width"));
if (width > 0) frame.style.inlineSize = `${width}px`;

const name = location.pathname.replace(/^\/gallery\/?/, "") || "overview";
const nav = document.getElementById("gallery-nav") as HTMLElement;
for (const key of Object.keys(pages)) {
  const a = document.createElement("a");
  a.href = `/gallery/${key}${location.search}`;
  a.textContent = key;
  if (key === name) a.setAttribute("aria-current", "page");
  nav.append(a);
}
document.title = `${name} · kernway-ui gallery`;

const looks = document.getElementById("gallery-looks") as HTMLElement;
for (const [key, look] of Object.entries(LOOKS)) {
  const label = document.createElement("label");
  const select = document.createElement("select");
  for (const v of look.values) select.append(new Option(v, v));
  select.value = document.documentElement.dataset[look.attr] ?? look.values[key === "density" ? 1 : 0];
  select.addEventListener("change", () => {
    document.documentElement.dataset[look.attr] = select.value;
    params.set(key, select.value);
    history.replaceState(history.state, "", `${location.pathname}?${params}`);
    for (const a of nav.querySelectorAll("a")) a.search = `?${params}`;
  });
  label.append(`${key} `, select);
  looks.append(label);
}

const page = pages[name];
const status = document.getElementById("ui-check") as HTMLElement;
try {
  uiAutoload(frame);
  if (page) await page.render(frame);
  else frame.textContent = `Unknown gallery page "${name}".`;
  // Tags the page uses without importing them are loaded before the checks run.
  await uiLoadIn(frame);
} catch (err) {
  frame.textContent = `Page "${name}" failed: ${String(err)}`;
  if (!params.has("check")) throw err;
}

if (params.has("check")) {
  // Let pages that load data settle: wait (up to 3 s) until nothing in the frame is busy.
  for (let i = 0; i < 60 && frame.querySelector("[aria-busy='true']"); i++) await new Promise((r) => setTimeout(r, 50));
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  // Every animation (spinners, skeleton shimmer) held at its first frame, so screenshots taken after
  // "ui-check: done" are the same picture on every run (tools/visual.ts).
  for (const a of document.getAnimations()) {
    a.pause();
    a.currentTime = 0;
  }
  const problems = check(frame);
  if (!page) problems.unshift({ rule: "page", message: `unknown gallery page "${name}"` });
  writeReport(status, problems);
}
