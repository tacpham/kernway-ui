/**
 * <ui-gantt resource="tasks" scale="week" editable label="Launch plan"> (components.md 14): tasks
 * as bars on a time axis, with their outline and finish-to-start links.
 * - Tasks come from `resource`, read through the data client (`data`, else the one an ancestor
 *   provides), or from `tasks` set by hand. Record field names: `fields` (JSON, gantt-model's
 *   `UiTaskFields`; default name, start, end, progress, dependsOn, parent, milestone). Dates are days;
 *   `end` is the last day.
 * - The outline: a parent's bar spans its children (a summary, not edited by hand) and folds them;
 *   a milestone is a diamond. Links run from the end of a task to the start of the one after it; a
 *   task starting before what it waits for has ended is marked and says so.
 * - Scales: day, week, month (buttons, or `scale`); Today scrolls to today (`today`, a date, sets
 *   the day the plan is seen from; default the real one). The task names stay in
 *   place while the time scrolls across; on a narrow box only the names show.
 * - Each bar is a button: its label says the name, the dates, the progress and the links. Up/Down
 *   go from task to task, Home/End to the first and last; Enter fires `ui-task-open` { task, record }.
 * - With `editable`: drag a bar to move it, its end to change its length; from the keyboard,
 *   Alt + Left/Right move a task a day (a week in the month scale), Alt + Shift + Left/Right its end.
 *   Every change fires `ui-task-change` { task, record, start, end } first (cancel it to handle it);
 *   otherwise the bar moves at once, it is read out, and the dates are saved through the client; a
 *   save that fails reads the tasks again and says so.
 */
import { effect, signal, type UiCleanup } from "../../core/signal.ts";
import type { UiDataClient } from "../../data/client.ts";
import type { UiRecord } from "../../data/types.ts";
import { consume } from "../../dom/context.ts";
import { el } from "../../dom/field-element.ts";
import { localeOf, t } from "../../dom/i18n.ts";
import { swallowClick } from "../../dom/transfer.ts";
import { conflicts, DEFAULT_FIELDS, daysBetween, outline, range, shift, shownRows, taskOf, ticks, type UiGanttRow, type UiGanttScale, type UiTask, type UiTaskFields } from "./gantt-model.ts";

const SVG = "http://www.w3.org/2000/svg";
const SCALES: UiGanttScale[] = ["day", "week", "month"];

export class UiGantt extends HTMLElement {
  static readonly observedAttributes = ["resource", "scale", "fields", "label", "lang", "editable", "today"];
  #client = signal<UiDataClient | null>(null);
  #given: UiDataClient | null = null;
  #records: UiRecord[] = [];
  #own = false;
  #collapsed = new Set<string | number>();
  #current: string | number | null = null;
  #cleanups: UiCleanup[] = [];
  #built = false;
  #request = 0;
  #saving = new Map<unknown, Promise<void>>();
  #bar!: HTMLElement;
  #scroll!: HTMLElement;
  #status!: HTMLElement;
  #live!: HTMLElement;
  #grid: HTMLElement | null = null;
  #from = "";
  #resize = new ResizeObserver(() => this.#links());

  /** The data client to read and save through (else the one an ancestor provides). */
  get data(): UiDataClient | null {
    return this.#client.peek();
  }
  set data(c: UiDataClient | null) {
    this.#given = c;
    this.#client.value = c;
  }

  /** Task records set by hand (`resource` is then not read). */
  get tasks(): UiRecord[] {
    return this.#records;
  }
  set tasks(list: UiRecord[]) {
    this.#own = true;
    this.#records = [...list];
    if (this.#built) this.#draw();
  }

  get #fields(): UiTaskFields {
    try {
      return { ...DEFAULT_FIELDS, ...(JSON.parse(this.getAttribute("fields") || "{}") as Partial<UiTaskFields>) };
    } catch {
      return DEFAULT_FIELDS;
    }
  }

  get #today(): string {
    const d = this.getAttribute("today");
    return d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : new Date().toISOString().slice(0, 10);
  }

  get #scale(): UiGanttScale {
    const s = this.getAttribute("scale") as UiGanttScale;
    return SCALES.includes(s) ? s : "day";
  }

  connectedCallback(): void {
    if (!this.#built) this.#build();
    if (!this.#given) this.#cleanups.push(consume<UiDataClient>(this, "data", (d) => (this.#client.value = d.peek())));
    this.#cleanups.push(
      effect(() => {
        const client = this.#client.value;
        if (!this.#own && client) this.#read(client);
      }),
    );
    this.#draw();
  }

  disconnectedCallback(): void {
    this.#cleanups.splice(0).forEach((c) => c());
    this.#resize.disconnect();
  }

  attributeChangedCallback(name: string, old: string | null, now: string | null): void {
    if (!this.#built || old === now) return;
    if (name === "resource" && !this.#own) {
      const client = this.#client.peek();
      if (client) this.#read(client);
      return;
    }
    this.#draw();
  }

  /** Reads every task again. */
  reload(): void {
    const client = this.#client.peek();
    if (client && !this.#own) this.#read(client);
  }

  #build(): void {
    this.#built = true;
    this.classList.add("ui-gantt");
    this.setAttribute("role", "region");
    this.#bar = el("div", { class: "ui-gantt__toolbar" });
    this.#scroll = el("div", { class: "ui-gantt__scroll" });
    this.#status = el("p", { class: "ui-gantt__status" });
    this.#status.setAttribute("role", "status");
    this.#live = el("p", { class: "ui-visually-hidden" });
    this.#live.setAttribute("aria-live", "polite");
    this.append(this.#bar, this.#scroll, this.#status, this.#live);
    this.#scroll.addEventListener("click", (e) => this.#click(e));
    this.#scroll.addEventListener("keydown", (e) => this.#key(e));
    this.#scroll.addEventListener("pointerdown", (e) => this.#drag(e));
  }

  #read(client: UiDataClient): void {
    const resource = this.getAttribute("resource");
    if (!resource) return;
    const request = ++this.#request;
    this.#say("ui.gantt.loading");
    client.list(resource, { limit: 2000 }).then(
      (page) => {
        if (request !== this.#request) return;
        this.#records = page.items;
        this.#say("");
        this.#draw();
      },
      () => request === this.#request && this.#say("ui.gantt.failed"),
    );
  }

  #say(key: string): void {
    this.#status.textContent = key ? t(localeOf(this), key) : "";
  }

  #tasks(): UiTask[] {
    const f = this.#fields;
    return this.#records.map((r) => taskOf(r, f)).filter((x): x is UiTask => x !== null);
  }

  #toolbar(): void {
    const locale = localeOf(this);
    const scales = el("div", { class: "ui-gantt__scales" });
    scales.setAttribute("role", "group");
    scales.setAttribute("aria-label", t(locale, "ui.gantt.scale"));
    for (const s of SCALES) {
      const b = el("button", { type: "button", class: "ui-button", ariaPressed: String(s === this.#scale) }, t(locale, `ui.gantt.${s}`));
      b.addEventListener("click", () => this.setAttribute("scale", s));
      scales.append(b);
    }
    const today = el("button", { type: "button", class: "ui-button" }, t(locale, "ui.gantt.today"));
    today.addEventListener("click", () => this.scrollToDay(this.#today));
    this.#bar.replaceChildren(scales, today);
  }

  /** Scrolls the time axis so `date` is near the start of what shows. */
  scrollToDay(date: string): void {
    const grid = this.#grid;
    if (!grid) return;
    const chart = grid.querySelector<HTMLElement>(".ui-gantt__head")!;
    const days = Number(grid.style.getPropertyValue("--_days"));
    const at = (daysBetween(this.#from, date) / days) * chart.offsetWidth;
    const rtl = getComputedStyle(this).direction === "rtl";
    this.#scroll.scrollLeft = (rtl ? -1 : 1) * Math.max(0, at - chart.offsetWidth * 0.02);
  }

  #label(task: UiTask, row: UiGanttRow, names: Map<string | number, string>, late: (string | number)[] | undefined): string {
    const locale = localeOf(this);
    const date = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
    const d = (s: string): string => date.format(Date.parse(`${s}T00:00:00Z`));
    const parts = [task.milestone ? t(locale, "ui.gantt.milestone", { name: task.name, date: d(task.start) }) : t(locale, "ui.gantt.dates", { name: task.name, start: d(task.start), end: d(task.end), days: daysBetween(task.start, task.end) + 1 })];
    if (task.progress !== undefined && !task.milestone) parts.push(t(locale, "ui.gantt.progress", { percent: task.progress }));
    if (row.children.length) parts.push(t(locale, "ui.gantt.summary", { count: row.children.length }));
    const deps = (task.dependsOn ?? []).map((id) => names.get(id)).filter((n): n is string => !!n);
    if (deps.length) parts.push(t(locale, "ui.gantt.after", { names: deps.join(", ") }));
    if (late?.length) parts.push(t(locale, "ui.gantt.late", { names: late.map((id) => names.get(id) ?? String(id)).join(", ") }));
    return parts.join(". ");
  }

  #draw(): void {
    if (!this.#built) return;
    const locale = localeOf(this);
    this.setAttribute("aria-label", this.getAttribute("label") || t(locale, "ui.gantt.label"));
    this.#toolbar();
    const tasks = this.#tasks();
    const all = outline(tasks);
    const rows = shownRows(all, this.#collapsed);
    const scale = this.#scale;
    const today = this.#today;
    const { from, to } = range(tasks, scale, today);
    this.#from = from;
    const days = daysBetween(from, to) + 1;
    const names = new Map(all.map((r) => [r.task.id, r.task.name] as const));
    const late = conflicts(all.map((r) => r.task));
    const editable = this.hasAttribute("editable");
    const keep = this.#scroll.scrollLeft;
    const hadFocus = this.contains(document.activeElement) && document.activeElement?.classList.contains("ui-gantt__bar");

    const grid = el("div", { class: "ui-gantt__grid", "data-ui-scale": scale });
    grid.style.setProperty("--_days", String(days));
    grid.style.setProperty("--_rows", String(rows.length));
    const [top, bottom] = ticks(from, to, scale, locale);
    const line = (list: typeof top, cls: string): HTMLElement =>
      el("div", { class: cls }, ...list.map((tk) => {
        const cell = el("span", { class: "ui-gantt__tick", title: tk.title }, tk.label);
        cell.style.setProperty("--_at", String(tk.at));
        cell.style.setProperty("--_len", String(tk.days));
        return cell;
      }));
    const head = el("div", { class: "ui-gantt__head" }, line(top, "ui-gantt__ticks"), line(bottom, "ui-gantt__ticks"));
    head.setAttribute("aria-hidden", "true");
    const corner = el("div", { class: "ui-gantt__corner" }, t(locale, "ui.gantt.task"));
    corner.setAttribute("aria-hidden", "true");
    grid.append(corner, head);
    // Lines under each bottom tick, and today.
    const lines = el("div", { class: "ui-gantt__lines" }, ...bottom.map((tk) => {
      const l = el("span", {});
      l.style.setProperty("--_at", String(tk.at));
      return l;
    }));
    lines.setAttribute("aria-hidden", "true");
    const now = daysBetween(from, today);
    if (now >= 0 && now < days) {
      const mark = el("span", { class: "ui-gantt__today" });
      mark.style.setProperty("--_at", String(now));
      lines.append(mark);
    }
    grid.append(lines);
    if (!this.#current || !rows.some((r) => r.task.id === this.#current)) this.#current = rows[0]?.task.id ?? null;
    const dateText = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", timeZone: "UTC" });
    rows.forEach((row, i) => {
      const task = row.task;
      const key = JSON.stringify(task.id);
      const name = el("div", { class: "ui-gantt__name" });
      name.style.setProperty("--_depth", String(row.depth));
      name.style.setProperty("--_row", String(i + 2));
      if (row.children.length) {
        const open = !this.#collapsed.has(task.id);
        const toggle = el("button", { type: "button", class: "ui-button ui-gantt__toggle", "data-ui-quiet": "", "data-ui-task": key, ariaExpanded: String(open) }, open ? "▾" : "▸");
        toggle.setAttribute("aria-label", t(locale, open ? "ui.gantt.collapse" : "ui.gantt.expand", { name: task.name }));
        name.append(toggle);
      }
      const text = el("span", { class: "ui-gantt__text" }, el("span", { class: "ui-gantt__title" }, task.name), el("span", { class: "ui-gantt__when" }, task.milestone ? dateText.format(Date.parse(`${task.start}T00:00:00Z`)) : `${dateText.format(Date.parse(`${task.start}T00:00:00Z`))} – ${dateText.format(Date.parse(`${task.end}T00:00:00Z`))}`));
      text.setAttribute("aria-hidden", "true");
      name.append(text);
      const track = el("div", { class: "ui-gantt__track" });
      track.style.setProperty("--_row", String(i + 2));
      const bar = el("button", { type: "button", class: "ui-gantt__bar", "data-ui-task": key, tabIndex: task.id === this.#current ? 0 : -1 });
      bar.style.setProperty("--_from", String(daysBetween(from, task.start)));
      bar.style.setProperty("--_len", String(daysBetween(task.start, task.end) + 1));
      bar.style.setProperty("--_done", `${task.progress ?? 0}%`);
      if (row.children.length) bar.dataset["uiSummary"] = "";
      if (task.milestone) bar.dataset["uiMilestone"] = "";
      if (late.has(task.id)) bar.dataset["uiConflict"] = "";
      bar.setAttribute("aria-label", this.#label(task, row, names, late.get(task.id)));
      if (editable && !row.children.length) bar.setAttribute("aria-keyshortcuts", "Alt+ArrowLeft Alt+ArrowRight Alt+Shift+ArrowLeft Alt+Shift+ArrowRight");
      bar.append(el("span", { class: "ui-gantt__done" }), el("span", { class: "ui-gantt__bar-text" }, task.name));
      if (editable && !row.children.length && !task.milestone) bar.append(el("span", { class: "ui-gantt__end" }));
      track.append(bar);
      grid.append(name, track);
    });
    if (!rows.length) grid.append(el("p", { class: "ui-gantt__empty" }, t(locale, "ui.gantt.empty")));
    const svg = document.createElementNS(SVG, "svg");
    svg.classList.add("ui-gantt__links");
    svg.setAttribute("aria-hidden", "true");
    grid.append(svg);
    this.#grid = grid;
    this.#scroll.replaceChildren(grid);
    this.#scroll.scrollLeft = keep;
    this.#resize.disconnect();
    this.#resize.observe(grid);
    this.#links();
    if (hadFocus) this.#focusCurrent();
  }

  /** The links, drawn from the bars where they are now. */
  #links(): void {
    const grid = this.#grid;
    const svg = grid?.querySelector<SVGSVGElement>(".ui-gantt__links");
    if (!grid || !svg) return;
    const box = svg.getBoundingClientRect();
    if (!box.width) return;
    svg.setAttribute("viewBox", `0 0 ${box.width} ${box.height}`);
    const rtl = getComputedStyle(this).direction === "rtl";
    const bars = new Map([...grid.querySelectorAll<HTMLElement>(".ui-gantt__bar")].map((b) => [b.dataset["uiTask"]!, b] as const));
    const tasks = new Map(this.#tasks().map((task) => [JSON.stringify(task.id), task] as const));
    const late = conflicts([...tasks.values()]);
    const unit = parseFloat(getComputedStyle(grid).getPropertyValue("--ui-space-2")) || 8;
    const paths: SVGElement[] = [];
    for (const [key, bar] of bars) {
      const task = tasks.get(key);
      for (const dep of task?.dependsOn ?? []) {
        const from = bars.get(JSON.stringify(dep));
        if (!from) continue;
        const a = from.getBoundingClientRect();
        const b = bar.getBoundingClientRect();
        const dir = rtl ? -1 : 1;
        const x1 = (rtl ? a.left : a.right) - box.left;
        const y1 = a.top + a.height / 2 - box.top;
        const x2 = (rtl ? b.right : b.left) - box.left;
        const y2 = b.top + b.height / 2 - box.top;
        const out = x1 + dir * unit;
        const d = (x2 - out) * dir >= unit
          ? `M${x1} ${y1}H${out}V${y2}H${x2 - dir * 2}`
          : `M${x1} ${y1}H${out}V${(y1 + y2) / 2}H${x2 - dir * unit}V${y2}H${x2 - dir * 2}`;
        const p = document.createElementNS(SVG, "path");
        p.setAttribute("d", d);
        p.setAttribute("marker-end", "url(#ui-gantt-arrow)");
        if (task && late.get(task.id)?.includes(dep)) p.dataset["uiConflict"] = "";
        paths.push(p);
      }
    }
    const defs = document.createElementNS(SVG, "defs");
    const marker = document.createElementNS(SVG, "marker");
    for (const [k, v] of Object.entries({ id: "ui-gantt-arrow", viewBox: "0 0 6 6", refX: "5", refY: "3", markerWidth: "6", markerHeight: "6", orient: "auto-start-reverse" })) marker.setAttribute(k, v);
    const head = document.createElementNS(SVG, "path");
    head.setAttribute("d", "M0 0L6 3L0 6z");
    marker.append(head);
    defs.append(marker);
    svg.replaceChildren(defs, ...paths);
  }

  #bars(): HTMLElement[] {
    return [...this.#scroll.querySelectorAll<HTMLElement>(".ui-gantt__bar")];
  }

  #focusCurrent(): void {
    this.#bars().find((b) => b.tabIndex === 0)?.focus({ preventScroll: false });
  }

  #record(id: string | number): UiRecord | undefined {
    return this.#records.find((r) => r["id"] === id);
  }

  #taskOf(key: string | undefined): { task: UiTask; row: UiGanttRow } | null {
    if (!key) return null;
    const row = outline(this.#tasks()).find((r) => JSON.stringify(r.task.id) === key);
    return row ? { task: row.task, row } : null;
  }

  #click(e: Event): void {
    const target = e.target as HTMLElement;
    const toggle = target.closest<HTMLElement>(".ui-gantt__toggle");
    if (toggle) {
      const id = JSON.parse(toggle.dataset["uiTask"]!) as string | number;
      if (!this.#collapsed.delete(id)) this.#collapsed.add(id);
      this.#draw();
      this.#scroll.querySelector<HTMLElement>(`.ui-gantt__toggle[data-ui-task="${CSS.escape(toggle.dataset["uiTask"]!)}"]`)?.focus();
      return;
    }
    const bar = target.closest<HTMLElement>(".ui-gantt__bar");
    const found = this.#taskOf(bar?.dataset["uiTask"]);
    if (!bar || !found) return;
    this.#current = found.task.id;
    this.#bars().forEach((b) => (b.tabIndex = b === bar ? 0 : -1));
    this.dispatchEvent(new CustomEvent("ui-task-open", { detail: { task: found.task, record: this.#record(found.task.id) }, bubbles: true }));
  }

  #key(e: KeyboardEvent): void {
    const bar = (e.target as HTMLElement).closest<HTMLElement>(".ui-gantt__bar");
    if (!bar) return;
    const bars = this.#bars();
    const i = bars.indexOf(bar);
    const go = (n: number): void => {
      const next = bars[Math.max(0, Math.min(bars.length - 1, n))];
      if (!next) return;
      e.preventDefault();
      bars.forEach((b) => (b.tabIndex = b === next ? 0 : -1));
      this.#current = (this.#taskOf(next.dataset["uiTask"]))?.task.id ?? null;
      next.focus();
    };
    if (!e.altKey) {
      if (e.key === "ArrowDown") go(i + 1);
      else if (e.key === "ArrowUp") go(i - 1);
      else if (e.key === "Home") go(0);
      else if (e.key === "End") go(bars.length - 1);
      return;
    }
    if (!this.hasAttribute("editable") || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return;
    const found = this.#taskOf(bar.dataset["uiTask"]);
    if (!found || found.row.children.length) return;
    e.preventDefault();
    const rtl = getComputedStyle(this).direction === "rtl";
    const step = (e.key === "ArrowRight" ? 1 : -1) * (rtl ? -1 : 1) * (this.#scale === "month" ? 7 : 1);
    this.#change(found.task, shift(found.task, step, e.shiftKey ? "end" : "move"));
  }

  #drag(e: PointerEvent): void {
    if (!this.hasAttribute("editable") || e.button !== 0) return;
    const bar = (e.target as HTMLElement).closest<HTMLElement>(".ui-gantt__bar");
    const found = this.#taskOf(bar?.dataset["uiTask"]);
    if (!bar || !found || found.row.children.length) return;
    const mode = (e.target as HTMLElement).closest(".ui-gantt__end") ? "end" : "move";
    const track = bar.parentElement!;
    const perDay = track.getBoundingClientRect().width / Number(this.#grid!.style.getPropertyValue("--_days"));
    const rtl = getComputedStyle(this).direction === "rtl";
    const x0 = e.clientX;
    let days = 0;
    const place = (n: number): void => {
      const s = shift(found.task, n, mode);
      bar.style.setProperty("--_from", String(daysBetween(this.#from, s.start)));
      bar.style.setProperty("--_len", String(daysBetween(s.start, s.end) + 1));
    };
    const move = (m: PointerEvent): void => {
      const n = Math.round(((m.clientX - x0) * (rtl ? -1 : 1)) / perDay);
      if (n === days) return;
      days = n;
      this.#grid?.setAttribute("data-ui-dragging", "");
      place(n);
      this.#links();
    };
    const end = (commit: boolean): void => {
      removeEventListener("pointermove", move);
      removeEventListener("pointerup", up);
      removeEventListener("pointercancel", cancel);
      removeEventListener("keydown", escape, true);
      this.#grid?.removeAttribute("data-ui-dragging");
      if (!days) return;
      swallowClick();
      if (commit) this.#change(found.task, shift(found.task, days, mode));
      else {
        place(0);
        this.#links();
      }
    };
    const up = (): void => end(true);
    const cancel = (): void => end(false);
    const escape = (k: KeyboardEvent): void => {
      if (k.key !== "Escape") return;
      k.stopPropagation();
      end(false);
    };
    try {
      bar.setPointerCapture(e.pointerId);
    } catch {
      // Synthetic pointers cannot be captured; window listeners follow them anyway.
    }
    addEventListener("pointermove", move);
    addEventListener("pointerup", up);
    addEventListener("pointercancel", cancel);
    addEventListener("keydown", escape, true);
  }

  #change(task: UiTask, dates: { start: string; end: string }): void {
    if (dates.start === task.start && dates.end === task.end) return;
    const locale = localeOf(this);
    const record = this.#record(task.id);
    if (!record) return;
    const detail = { task, record, ...dates };
    if (!this.dispatchEvent(new CustomEvent("ui-task-change", { detail, bubbles: true, cancelable: true }))) return this.#draw();
    const f = this.#fields;
    const change: UiRecord = { [f.start]: dates.start, [f.end]: dates.end };
    this.#records = this.#records.map((r) => (r === record ? { ...r, ...change } : r));
    this.#current = task.id;
    this.#draw();
    this.#focusCurrent();
    const date = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", timeZone: "UTC" });
    const d = (s: string): string => date.format(Date.parse(`${s}T00:00:00Z`));
    this.#live.textContent = t(locale, "ui.gantt.moved", { name: task.name, start: d(dates.start), end: d(dates.end) });
    const client = this.#client.peek();
    const resource = this.getAttribute("resource");
    if (this.#own || !client || !resource) return;
    const key = task.id;
    const done = (this.#saving.get(key) ?? Promise.resolve()).then(async () => {
      try {
        const now = this.#records.find((r) => r["id"] === key) ?? record;
        const saved = await client.patch(resource, now, change);
        this.#records = this.#records.map((r) => (r["id"] === key ? { ...r, version: saved["version"] } : r));
      } catch {
        this.#status.textContent = t(locale, "ui.gantt.notSaved", { name: task.name });
        this.#read(client);
      }
    });
    this.#saving.set(key, done);
    void done.then(() => this.#saving.get(key) === done && this.#saving.delete(key));
  }
}

if (!customElements.get("ui-gantt")) customElements.define("ui-gantt", UiGantt);
