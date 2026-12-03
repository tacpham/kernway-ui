// Gallery shell. URL: /gallery/<page>?theme=light|dark|high-contrast&width=<px>&lang=de&check=1
import { watchErrors, check, writeReport } from "./check.ts";
import * as overview from "./pages/overview.ts";
import * as form from "./pages/form.ts";
import * as inputs from "./pages/inputs.ts";
import * as select from "./pages/select.ts";
import * as table from "./pages/table.ts";
import * as pageTemplates from "./pages/page.ts";

interface Page { render(frame: HTMLElement): void | Promise<void> }
const pages: Record<string, Page> = { overview, form, inputs, select, table, page: pageTemplates };

const params = new URLSearchParams(location.search);
if (params.has("check")) watchErrors();

const theme = params.get("theme");
if (theme === "dark" || theme === "high-contrast" || theme === "light") document.documentElement.dataset["uiTheme"] = theme;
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

const page = pages[name];
const status = document.getElementById("ui-check") as HTMLElement;
try {
  if (page) await page.render(frame);
  else frame.textContent = `Unknown gallery page "${name}".`;
} catch (err) {
  frame.textContent = `Page "${name}" failed: ${String(err)}`;
  if (!params.has("check")) throw err;
}

if (params.has("check")) {
  // Let pages that load data settle: wait (up to 3 s) until nothing in the frame is busy.
  for (let i = 0; i < 60 && frame.querySelector("[aria-busy='true']"); i++) await new Promise((r) => setTimeout(r, 50));
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  const problems = check(frame);
  if (!page) problems.unshift({ rule: "page", message: `unknown gallery page "${name}"` });
  writeReport(status, problems);
}
