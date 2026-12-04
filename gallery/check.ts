// In-page checker (?check=1). Runs inside the gallery page and writes its findings into the
// role="status" region, one line each, so a flow reads them with reins_snapshot:
//   "ui-check: fail <rule>: <message>"   per problem
//   "ui-check: done (<n> problem(s))"   always last
// Rules: accessible names, duplicate ids, target size, content wider than the frame, clipped text,
// content spilling out of its box,
// runtime errors.

export interface UiCheckProblem { rule: string; message: string }

// A grid cell counts once it can take focus (an empty cell of a totals row is not a control).
const INTERACTIVE = [
  "button", "a[href]", "input:not([type=hidden])", "select", "textarea", "summary",
  '[role="button"]', '[role="checkbox"]', '[role="radio"]', '[role="tab"]', '[role="menuitem"]',
  '[role="option"]', '[role="switch"]', '[role="slider"]', '[role="combobox"]', '[role="textbox"]',
  '[role="gridcell"][tabindex]', '[role="link"]', '[tabindex]:not([tabindex="-1"])',
].join(",");

const errors: string[] = [];

/** Starts collecting uncaught errors; call before the page renders. */
export function watchErrors(): void {
  addEventListener("error", (e) => errors.push(e.message));
  addEventListener("unhandledrejection", (e) => errors.push(String(e.reason)));
}

function visible(el: Element): boolean {
  if (el.closest("[hidden],[inert],[aria-hidden=true]")) return false;
  const r = el.getBoundingClientRect();
  return r.width > 0 || r.height > 0;
}

function describe(el: Element): string {
  const id = el.id ? `#${el.id}` : "";
  const role = el.getAttribute("role");
  const cls = [...el.classList].find((c) => c.startsWith("ui-"));
  // A few words of its text, so a line in the report points at one element.
  const text = (el.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 24);
  return `<${el.localName}${id}${cls ? `.${cls}` : ""}${role ? ` role=${role}` : ""}>${text ? ` "${text}"` : ""}`;
}

/** Approximate accessible name (accname 1.2 order, the parts that matter for controls). */
export function accessibleName(el: Element): string {
  const labelledby = el.getAttribute("aria-labelledby");
  if (labelledby) {
    const text = labelledby.split(/\s+/).map((id) => document.getElementById(id)?.textContent ?? "").join(" ").trim();
    if (text) return text;
  }
  const label = el.getAttribute("aria-label")?.trim();
  if (label) return label;
  if (el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement) {
    const text = [...(el.labels ?? [])].map((l) => l.textContent ?? "").join(" ").trim();
    if (text) return text;
    if (el instanceof HTMLInputElement && ["button", "submit", "reset"].includes(el.type) && el.value) return el.value;
  }
  const content = (el.textContent ?? "").trim();
  if (content && !(el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement)) return content;
  // Name from content also takes the names of controls inside (a grid cell holding a labelled checkbox).
  const inner = [...el.querySelectorAll("[aria-label], [aria-labelledby]")].map((c) => accessibleName(c)).join(" ").trim();
  if (inner) return inner;
  const alt = el.querySelector("img[alt]")?.getAttribute("alt")?.trim();
  if (alt) return alt;
  return el.getAttribute("title")?.trim() || el.getAttribute("placeholder")?.trim() || "";
}

export function check(frame: HTMLElement): UiCheckProblem[] {
  const out: UiCheckProblem[] = [];
  const coarse = matchMedia("(pointer: coarse)").matches;
  const minTarget = coarse ? 44 : 24;

  for (const el of frame.querySelectorAll(INTERACTIVE)) {
    if (!visible(el)) continue;
    if (!accessibleName(el)) out.push({ rule: "name", message: `${describe(el)} has no accessible name` });
    const r = el.getBoundingClientRect();
    // WCAG 2.5.8 exempts a link inside a sentence: in a p/li/td, or among other text of its parent.
    const inline = el.localName === "a" && (el.closest("p,li,td") !== null || (el.parentElement?.textContent ?? "").trim().length > (el.textContent ?? "").trim().length);
    // A hit area widened by an absolutely placed ::before (a splitter's thin bar) counts at its size.
    const hit = getComputedStyle(el, "::before");
    const grown = hit.content !== "none" && hit.position === "absolute";
    const px = (v: string): number => (v.endsWith("px") ? parseFloat(v) : 0);
    const w = grown ? Math.max(r.width, r.width - px(hit.left) - px(hit.right)) : r.width;
    const h = grown ? Math.max(r.height, r.height - px(hit.top) - px(hit.bottom)) : r.height;
    if (!inline && (w < minTarget || h < minTarget)) {
      out.push({ rule: "target-size", message: `${describe(el)} is ${Math.round(r.width)}x${Math.round(r.height)}, needs ${minTarget}x${minTarget}${coarse ? " (touch)" : ""}` });
    }
  }

  const ids = new Map<string, number>();
  for (const el of document.querySelectorAll("[id]")) ids.set(el.id, (ids.get(el.id) ?? 0) + 1);
  for (const [id, n] of ids) if (n > 1) out.push({ rule: "duplicate-id", message: `id "${id}" is used ${n} times` });

  if (frame.scrollWidth > frame.clientWidth + 1) {
    // Name the outermost element that reaches past the frame, to know where to look.
    const edge = frame.getBoundingClientRect().right;
    let culprit: HTMLElement | undefined;
    for (const el of frame.querySelectorAll<HTMLElement>("*")) {
      if (!visible(el) || el.getBoundingClientRect().right <= edge + 1) continue;
      culprit = el;
      break;
    }
    out.push({ rule: "overflow", message: `content is ${frame.scrollWidth}px wide in a ${frame.clientWidth}px frame${culprit ? `, first past it: ${describe(culprit)}` : ""}` });
  }

  for (const el of frame.querySelectorAll<HTMLElement>("*")) {
    if (!visible(el)) continue;
    const style = getComputedStyle(el);
    const clips = style.overflowX === "hidden" || style.overflowX === "clip";
    // Text for screen readers only (clipped to nothing on purpose) is not cut-off text.
    const srOnly = style.clipPath === "inset(50%)";
    if (clips && !srOnly) {
      if (el.scrollWidth > el.clientWidth + 1 && style.textOverflow !== "ellipsis") {
        out.push({ rule: "clipped", message: `${describe(el)} cuts its content without an ellipsis` });
      }
      continue;
    }
    // Text that does not fit the content box (scrollWidth misses this on buttons and inputs).
    // Inline boxes have no clientWidth; their line box is checked through the block around them.
    if (hiddenForSight(el)) continue;
    if (style.display === "inline" || style.overflowX !== "visible" || ![...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim())) continue;
    // The children in the flow (an absolutely placed handle, like a column's resize grip, sits in
    // the padding on purpose).
    const range = document.createRange();
    let left = Infinity;
    let right = -Infinity;
    const placed = (n: Element | null): boolean => !!n && n !== el && (/absolute|fixed/.test(getComputedStyle(n).position) || placed(n.parentElement));
    for (const n of el.childNodes) {
      if (n instanceof HTMLElement && /absolute|fixed/.test(getComputedStyle(n).position)) continue;
      // An inline child is measured by its own text, leaving out what sits outside the flow in it
      // (a hidden "removed:" for screen readers inside a <del>).
      const parts: Node[] = [];
      if (n instanceof HTMLElement && getComputedStyle(n).display === "inline") {
        const walk = document.createTreeWalker(n, NodeFilter.SHOW_TEXT);
        for (let t = walk.nextNode(); t; t = walk.nextNode()) if (!placed(t.parentElement)) parts.push(t);
      } else parts.push(n);
      for (const part of parts) {
        range.selectNode(part);
        const r = range.getBoundingClientRect();
        if (!r.width) continue;
        left = Math.min(left, r.left);
        right = Math.max(right, r.right);
      }
    }
    const text = Math.max(0, right - left);
    const box = el.clientWidth - parseFloat(style.paddingInlineStart) - parseFloat(style.paddingInlineEnd);
    if (text > box + 1) {
      out.push({ rule: "spill", message: `${describe(el)} text is ${Math.round(text)}px wide, its box ${Math.round(box)}px` });
    }
  }

  for (const e of errors) out.push({ rule: "runtime", message: e });
  return out;
}

/** Inside something clipped to nothing on purpose (text for screen readers only). */
function hiddenForSight(el: Element | null): boolean {
  for (let e = el; e; e = e.parentElement) if (getComputedStyle(e).clipPath === "inset(50%)") return true;
  return false;
}

export function writeReport(status: HTMLElement, problems: UiCheckProblem[]): void {
  status.hidden = false;
  const lines = problems.map((p) => `ui-check: fail ${p.rule}: ${p.message}`);
  lines.push(`ui-check: done (${problems.length} problem(s))`);
  status.replaceChildren(...lines.map((text) => Object.assign(document.createElement("p"), { textContent: text })));
  // Also in the console, so a tool reading it need not scroll to the end of a long page.
  console.info(lines.join("\n"));
}
