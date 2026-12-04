/**
 * The week and day views of ui-scheduler (components.md 12.2): a header with the days, a row of
 * all-day events, then a column per day on a 24-hour axis, events side by side where they overlap
 * and a line at the current time. With `editable`, a drag on an empty column makes a new range, a
 * drag on an event moves it (to another day too), a drag on its lower edge changes its end; all snap
 * to `slot` minutes and Escape cancels.
 */
import { el } from "../../dom/field-element.ts";
import { addDays, dayIn, instant, placeDay, placeRow, snap, type UiOccurrence } from "./schedule-model.ts";

/** What the views need from the scheduler. */
export interface UiSchedulerHost {
  zone: string | undefined;
  locale: string;
  slot: number;
  editable: boolean;
  today: string;
  now: number;
  /** An event as a button (title, time, its colour); `compact` for bars. */
  eventButton(o: UiOccurrence, compact?: boolean): HTMLElement;
  /** A day's header: a button that opens that day. */
  dayButton(day: string, text: string): HTMLButtonElement;
  /** Occurrence `o` should move to [start, end) (and change the fields in `extra`, e.g. its resource). */
  change(o: UiOccurrence, start: number, end: number, extra?: Record<string, unknown>): void;
  /** A new range was dragged out. */
  create(start: number, end: number, allDay: boolean): void;
  occurrence(key: string): UiOccurrence | undefined;
}

const HOUR = 3_600_000;

export function renderTime(host: UiSchedulerHost, days: string[], list: UiOccurrence[]): HTMLElement {
  const { zone, locale } = host;
  const cols = `--_days: ${days.length}`;
  const head = el("div", { class: "ui-scheduler__head" }, el("span", { class: "ui-scheduler__gutter" }));
  head.setAttribute("style", cols);
  const dayName = new Intl.DateTimeFormat(locale, { weekday: "short", day: "numeric", timeZone: "UTC" });
  for (const d of days) head.append(host.dayButton(d, dayName.format(Date.parse(`${d}T00:00:00Z`))));
  // All-day and multi-day events: bars in lanes.
  const longOnes = list.filter((o) => o.allDay || o.end - o.start >= 24 * HOUR);
  const allDay = el("div", { class: "ui-scheduler__allday" }, el("span", { class: "ui-scheduler__gutter" }));
  allDay.setAttribute("style", cols);
  days.forEach((d, i) => {
    const cell = el("div", { class: "ui-scheduler__allday-cell", "data-ui-day": d });
    cell.style.gridColumn = String(i + 2);
    cell.style.gridRow = "1 / -1";
    allDay.append(cell);
  });
  for (const bar of placeRow(longOnes, days, zone)) {
    const b = host.eventButton(bar.o, true);
    b.style.gridColumn = `${bar.col + 2} / span ${bar.span}`;
    b.style.gridRow = String(bar.lane + 1);
    if (bar.before) b.dataset["uiBefore"] = "";
    if (bar.after) b.dataset["uiAfter"] = "";
    allDay.append(b);
  }
  allDay.hidden = longOnes.length === 0 && !host.editable;
  // The hours.
  const grid = el("div", { class: "ui-scheduler__grid" });
  grid.setAttribute("style", cols);
  const hours = el("div", { class: "ui-scheduler__hours" });
  hours.setAttribute("aria-hidden", "true");
  const hourFmt = new Intl.DateTimeFormat(locale, { hour: "numeric", timeZone: "UTC" });
  for (let h = 0; h < 24; h++) hours.append(el("span", { class: "ui-scheduler__hour" }, h ? hourFmt.format(Date.UTC(2024, 0, 1, h)) : ""));
  grid.append(hours);
  const columns: HTMLElement[] = [];
  for (const d of days) {
    const start = instant(d, zone);
    const end = instant(addDays(d, 1), zone);
    const col = el("div", { class: "ui-scheduler__col", "data-ui-day": d });
    if (d === host.today) col.dataset["uiToday"] = "";
    for (const p of placeDay(list.filter((o) => !longOnes.includes(o)), start, end, 0.6 / 24)) {
      const b = host.eventButton(p.o);
      b.style.insetBlockStart = `${p.top * 100}%`;
      b.style.blockSize = `${p.height * 100}%`;
      b.style.insetInlineStart = `${(p.col / p.cols) * 100}%`;
      b.style.inlineSize = `${100 / p.cols}%`;
      // Under an hour: time and title on one line.
      if (p.o.end - p.o.start < HOUR) b.dataset["uiShort"] = "";
      if (host.editable && p.o.end <= end) b.append(el("span", { class: "ui-scheduler__resize" }));
      col.append(b);
    }
    if (host.now >= start && host.now < end) {
      const now = el("span", { class: "ui-scheduler__now" });
      now.setAttribute("aria-hidden", "true");
      now.style.insetBlockStart = `${((host.now - start) / (end - start)) * 100}%`;
      col.append(now);
    }
    columns.push(col);
    grid.append(col);
  }
  const scroll = el("div", { class: "ui-scheduler__scroll" }, grid);
  if (host.editable) drag(host, grid, columns);
  const view = el("div", { class: "ui-scheduler__time" }, head, allDay, scroll);
  return view;
}

/** The day and instant under a pointer, from the columns. */
function at(columns: HTMLElement[], x: number, y: number, zone: string | undefined): { day: string; ms: number } | null {
  let col = columns.find((c) => {
    const r = c.getBoundingClientRect();
    return x >= r.left && x < r.right;
  });
  if (!col) col = columns.reduce((a, c) => (Math.abs(c.getBoundingClientRect().left - x) < Math.abs(a.getBoundingClientRect().left - x) ? c : a), columns[0]!);
  if (!col) return null;
  const r = col.getBoundingClientRect();
  const day = col.dataset["uiDay"]!;
  const start = instant(day, zone);
  const end = instant(addDays(day, 1), zone);
  const f = Math.min(1, Math.max(0, (y - r.top) / r.height));
  return { day, ms: start + f * (end - start) };
}

function drag(host: UiSchedulerHost, grid: HTMLElement, columns: HTMLElement[]): void {
  const slot = host.slot * 60_000;
  let state: { mode: "move" | "resize" | "create"; o?: UiOccurrence; from: { day: string; ms: number }; x: number; y: number; moved: boolean; ghost: HTMLElement | null; range: [number, number] | null } | null = null;
  const place = (range: [number, number]): void => {
    if (!state) return;
    const day = dayIn(range[0], host.zone);
    const col = columns.find((c) => c.dataset["uiDay"] === day) ?? columns[0]!;
    const start = instant(day, host.zone);
    const end = instant(addDays(day, 1), host.zone);
    if (!state.ghost) state.ghost = el("span", { class: "ui-scheduler__ghost" });
    state.ghost.style.insetBlockStart = `${((range[0] - start) / (end - start)) * 100}%`;
    state.ghost.style.blockSize = `${((Math.min(range[1], end) - range[0]) / (end - start)) * 100}%`;
    const fmt = new Intl.DateTimeFormat(host.locale, { hour: "numeric", minute: "2-digit", ...(host.zone ? { timeZone: host.zone } : {}) });
    state.ghost.textContent = fmt.formatRange(range[0], range[1]);
    if (state.ghost.parentElement !== col) col.append(state.ghost);
    state.range = range;
  };
  const escape = (e: KeyboardEvent): void => {
    if (e.key !== "Escape" || !state) return;
    e.preventDefault();
    stop();
  };
  const stop = (): void => {
    window.removeEventListener("keydown", escape, true);
    state?.ghost?.remove();
    grid.removeAttribute("data-ui-dragging");
    state = null;
  };
  grid.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    const target = e.target as Element;
    const ev = target.closest<HTMLElement>(".ui-scheduler__event");
    const col = target.closest<HTMLElement>(".ui-scheduler__col");
    const from = at(columns, e.clientX, e.clientY, host.zone);
    if (!col || !from) return;
    const o = ev ? host.occurrence(ev.dataset["uiKey"]!) : undefined;
    if (ev && !o) return;
    state = { mode: target.closest(".ui-scheduler__resize") ? "resize" : o ? "move" : "create", ...(o ? { o } : {}), from, x: e.clientX, y: e.clientY, moved: false, ghost: null, range: null };
    grid.setPointerCapture(e.pointerId);
    window.addEventListener("keydown", escape, true);
  });
  grid.addEventListener("pointermove", (e) => {
    if (!state) return;
    if (!state.moved && Math.hypot(e.clientX - state.x, e.clientY - state.y) < 5) return;
    state.moved = true;
    grid.dataset["uiDragging"] = "";
    const now = at(columns, e.clientX, e.clientY, host.zone);
    if (!now) return;
    const { o, from } = state;
    if (state.mode === "move" && o) {
      const start = snap(o.start + (now.ms - from.ms), host.slot);
      place([start, start + (o.end - o.start)]);
    } else if (state.mode === "resize" && o) place([o.start, Math.max(o.start + slot, snap(now.ms, host.slot))]);
    else {
      const a = snap(Math.min(from.ms, now.ms), host.slot);
      const b = Math.max(a + slot, snap(Math.max(from.ms, now.ms), host.slot));
      place([a, b]);
    }
  });
  grid.addEventListener("pointerup", () => {
    if (!state) return;
    const { mode, o, moved, range } = state;
    stop();
    if (!moved || !range) return;
    // The click that follows a drag is not a click on the event.
    grid.addEventListener("click", (e) => e.stopPropagation(), { capture: true, once: true });
    if (mode === "create") host.create(range[0], range[1], false);
    else if (o && (range[0] !== o.start || range[1] !== o.end)) host.change(o, range[0], range[1]);
  });
  grid.addEventListener("pointercancel", stop);
}
