/**
 * <ui-resource-timeline resource="bookings" resources="rooms" view="day" tz="Europe/Berlin" editable>:
 * a calendar by resource (components.md 12.3): a row per resource (person, room, machine), time
 * across, each booking a bar in its resource's row (overlaps in lanes). It is ui-scheduler (12.2)
 * with another drawing: the same reads, series, toolbar, events and saving.
 *
 * Rows come from `resources` read through the data client (`resource-label`, default "name"), or
 * from `rows` set by hand; an event belongs to the row named by its `resource-field` (default
 * "resource"); events of no known row go in a last "Unassigned" row. Views: day (hours) and week
 * (days). With `editable`: drag on an empty part of a row to make a range (`ui-create` with the
 * resource), drag a bar along its row or to another row, its end edge to change its end; from the
 * keyboard, Alt + Left/Right move a bar by a slot, Alt + Shift + Left/Right change its end, Alt +
 * Up/Down move it to the row above or below. A change of row comes in `ui-event-change` under the
 * `resource-field` name, and is saved in that field.
 */
import { el } from "../../dom/field-element.ts";
import { localeOf, t } from "../../dom/i18n.ts";
import { utcToLocal } from "../date/date-format.ts";
import { addDays, instant, placeDay, snap, type UiOccurrence } from "../scheduler/schedule-model.ts";
import type { UiSchedulerHost } from "../scheduler/scheduler-time.ts";
import { UiScheduler } from "../scheduler/ui-scheduler.ts";

/** A row: a resource's id and name. */
export interface UiTimelineRow {
  id: string | number;
  label: string;
}

const DAY = 86_400_000;
const NONE = "\u0000none";

export class UiResourceTimeline extends UiScheduler {
  static override readonly observedAttributes = [...UiScheduler.observedAttributes, "resources", "resource-field", "resource-label"];
  #rows: UiTimelineRow[] | null = null;
  #own = false;
  #loading = "";

  protected override labelKey = "ui.timeline.label";

  /** Rows set by hand (`resources` is then ignored). */
  get rows(): UiTimelineRow[] {
    return this.#rows ?? [];
  }
  set rows(list: UiTimelineRow[]) {
    this.#own = true;
    this.#rows = [...list];
    this.redraw();
  }

  get #field(): string {
    return this.getAttribute("resource-field") || "resource";
  }

  override attributeChangedCallback(name: string, old: string | null, now: string | null): void {
    if ((name === "resources" || name === "resource-label") && old !== now && !this.#own) {
      this.#rows = null;
      this.#loading = "";
    }
    super.attributeChangedCallback(name, old, now);
    if (name === "resources" || name === "resource-label" || name === "resource-field") this.redraw();
  }

  protected override viewNames(): readonly string[] {
    return ["day", "week"];
  }

  protected override narrowView(view: string): "day" | "week" {
    return view === "week" ? "week" : "day";
  }

  /** Reads the rows once (again when `resources` changes). */
  #loadRows(): void {
    const name = this.getAttribute("resources");
    const client = this.data;
    if (this.#own || !name || !client || this.#loading === name) return;
    this.#loading = name;
    const label = this.getAttribute("resource-label") || "name";
    client.list(name, { limit: 500, sort: label }).then(
      (page) => {
        if (this.#loading !== name) return;
        this.#rows = page.items.map((r) => ({ id: r["id"] as string | number, label: String(r[label] ?? r["id"]) }));
        this.redraw();
      },
      () => {
        if (this.#loading === name) this.#loading = "";
      },
    );
  }

  protected override renderView(view: string, host: UiSchedulerHost, days: string[], list: UiOccurrence[]): HTMLElement {
    this.#loadRows();
    const locale = host.locale;
    const zone = host.zone;
    const first = days[0]!;
    const total = days.length * DAY;
    const base = Date.parse(`${first}T00:00:00Z`);
    // Wall-clock position: a day is the same width on a clock-change day.
    const pos = (ms: number, allDay: boolean): number => {
      const wall = allDay ? ms : Date.parse(`${utcToLocal(new Date(ms).toISOString(), zone)}:00Z`);
      return Math.min(1, Math.max(0, (wall - base) / total));
    };
    const field = this.#field;
    const rows = [...(this.#rows ?? [])];
    const known = new Set(rows.map((r) => String(r.id)));
    const rowOf = (o: UiOccurrence): string => {
      const v = o.event[field];
      return v !== undefined && v !== null && known.has(String(v)) ? String(v) : NONE;
    };
    if (list.some((o) => rowOf(o) === NONE)) rows.push({ id: NONE, label: t(locale, "ui.timeline.unassigned") });
    const ticks = view === "day" ? 24 : days.length;
    const grid = el("div", { class: "ui-timeline__grid" });
    grid.style.setProperty("--_ticks", String(ticks));
    grid.dataset["uiView"] = view;
    const head = el("div", { class: "ui-timeline__ticks" });
    head.setAttribute("aria-hidden", "true");
    const hourFmt = new Intl.DateTimeFormat(locale, { hour: "numeric", timeZone: "UTC" });
    const dayFmt = new Intl.DateTimeFormat(locale, { weekday: "short", day: "numeric", timeZone: "UTC" });
    for (let i = 0; i < ticks; i++) head.append(el("span", { class: "ui-timeline__tick" }, view === "day" ? hourFmt.format(Date.UTC(2024, 0, 1, i)) : dayFmt.format(Date.parse(`${days[i]}T00:00:00Z`))));
    grid.append(el("span", { class: "ui-timeline__corner" }), head);
    const tracks: HTMLElement[] = [];
    rows.forEach((row, r) => {
      const id = `${this.id || "ui-timeline"}-row-${r}`;
      const name = el("div", { class: "ui-timeline__name", id }, row.label);
      const track = el("div", { class: "ui-timeline__track", "data-ui-resource": String(row.id) });
      track.setAttribute("role", "group");
      track.setAttribute("aria-labelledby", id);
      const mine = list.filter((o) => rowOf(o) === String(row.id));
      // Lanes: the side-by-side columns of a day, turned across.
      const placed = placeDay(
        mine.map((o) => ({ ...o, allDay: false, start: pos(o.start, o.allDay) * total, end: Math.max(pos(o.end, o.allDay) * total, pos(o.start, o.allDay) * total + 1) })),
        0,
        total,
        0.004,
      );
      let lanes = 1;
      for (const p of placed) {
        const o = host.occurrence(p.o.key)!;
        const b = host.eventButton(o, true);
        b.setAttribute("aria-label", `${b.getAttribute("aria-label")}, ${row.label}`);
        b.style.insetInlineStart = `${p.top * 100}%`;
        b.style.inlineSize = `${p.height * 100}%`;
        b.style.setProperty("--_lane", String(p.col));
        lanes = Math.max(lanes, p.col + 1);
        if (pos(o.start, o.allDay) === 0 && o.start < instant(first, zone)) b.dataset["uiBefore"] = "";
        if (pos(o.end, o.allDay) === 1 && o.end > instant(addDays(days.at(-1)!, 1), zone)) b.dataset["uiAfter"] = "";
        if (host.editable && !o.allDay) b.append(el("span", { class: "ui-timeline__resize" }));
        track.append(b);
      }
      track.style.setProperty("--_lanes", String(lanes));
      const from = instant(first, zone);
      const to = instant(addDays(days.at(-1)!, 1), zone);
      if (host.now >= from && host.now < to) {
        const now = el("span", { class: "ui-timeline__now" });
        now.setAttribute("aria-hidden", "true");
        now.style.insetInlineStart = `${pos(host.now, false) * 100}%`;
        track.append(now);
      }
      tracks.push(track);
      grid.append(name, track);
    });
    if (!rows.length) grid.append(el("p", { class: "ui-timeline__empty" }, t(locale, "ui.timeline.noRows")));
    // Instant at a fraction of the axis (the inverse of `pos`).
    const at = (f: number): number => {
      const wall = Math.min(1, Math.max(0, f)) * total;
      const d = Math.min(days.length - 1, Math.floor(wall / DAY));
      const minutes = Math.round((wall - d * DAY) / 60_000);
      if (minutes >= 1440) return instant(addDays(days[d]!, 1), zone);
      return instant(days[d]!, zone, `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`);
    };
    if (host.editable) this.#drag(host, grid, tracks, at);
    return el("div", { class: "ui-timeline__scroll" }, grid);
  }

  #drag(host: UiSchedulerHost, grid: HTMLElement, tracks: HTMLElement[], at: (f: number) => number): void {
    const slot = host.slot;
    const rtl = (): boolean => getComputedStyle(this).direction === "rtl";
    const fraction = (track: HTMLElement, x: number): number => {
      const r = track.getBoundingClientRect();
      const f = (x - r.left) / r.width;
      return rtl() ? 1 - f : f;
    };
    const trackAt = (y: number): HTMLElement | undefined => tracks.find((tr) => {
      const r = tr.getBoundingClientRect();
      return y >= r.top && y < r.bottom;
    });
    let s: { mode: "move" | "resize" | "create"; o?: UiOccurrence; track: HTMLElement; ms: number; x: number; y: number; moved: boolean; ghost: HTMLElement | null; range: [number, number] | null; row: string } | null = null;
    const stop = (): void => {
      window.removeEventListener("keydown", escape, true);
      s?.ghost?.remove();
      grid.removeAttribute("data-ui-dragging");
      s = null;
    };
    const escape = (e: KeyboardEvent): void => {
      if (e.key !== "Escape" || !s) return;
      e.preventDefault();
      stop();
    };
    grid.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      const target = e.target as Element;
      const track = target.closest<HTMLElement>(".ui-timeline__track");
      if (!track) return;
      const b = target.closest<HTMLElement>(".ui-scheduler__event");
      const o = b ? host.occurrence(b.dataset["uiKey"]!) : undefined;
      if (b && (!o || o.allDay)) return;
      const ms = at(fraction(track, e.clientX));
      s = { mode: target.closest(".ui-timeline__resize") ? "resize" : o ? "move" : "create", ...(o ? { o } : {}), track, ms, x: e.clientX, y: e.clientY, moved: false, ghost: null, range: null, row: track.dataset["uiResource"]! };
      grid.setPointerCapture(e.pointerId);
      window.addEventListener("keydown", escape, true);
    });
    grid.addEventListener("pointermove", (e) => {
      if (!s) return;
      if (!s.moved && Math.hypot(e.clientX - s.x, e.clientY - s.y) < 5) return;
      s.moved = true;
      grid.dataset["uiDragging"] = "";
      const track = s.mode === "move" ? trackAt(e.clientY) ?? s.track : s.track;
      const now = at(fraction(track, e.clientX));
      let range: [number, number];
      if (s.mode === "move" && s.o) {
        const start = snap(s.o.start + (now - s.ms), slot);
        range = [start, start + (s.o.end - s.o.start)];
      } else if (s.mode === "resize" && s.o) range = [s.o.start, Math.max(s.o.start + slot * 60_000, snap(now, slot))];
      else {
        const a = snap(Math.min(s.ms, now), slot);
        range = [a, Math.max(a + slot * 60_000, snap(Math.max(s.ms, now), slot))];
      }
      s.range = range;
      s.row = track.dataset["uiResource"]!;
      if (!s.ghost) s.ghost = el("span", { class: "ui-timeline__ghost" });
      const f0 = (range[0] - at(0)) / (at(1) - at(0));
      const f1 = (range[1] - at(0)) / (at(1) - at(0));
      s.ghost.style.insetInlineStart = `${Math.max(0, f0) * 100}%`;
      s.ghost.style.inlineSize = `${(Math.min(1, f1) - Math.max(0, f0)) * 100}%`;
      s.ghost.textContent = new Intl.DateTimeFormat(host.locale, { hour: "numeric", minute: "2-digit", ...(host.zone ? { timeZone: host.zone } : {}) }).formatRange(range[0], range[1]);
      if (s.ghost.parentElement !== track) track.append(s.ghost);
    });
    grid.addEventListener("pointerup", () => {
      if (!s) return;
      const { mode, o, moved, range, row } = s;
      stop();
      if (!moved || !range) return;
      grid.addEventListener("click", (e) => e.stopPropagation(), { capture: true, once: true });
      const resource = row === NONE ? null : this.#id(row);
      if (mode === "create") {
        this.dispatchEvent(new CustomEvent("ui-create", { detail: { start: new Date(range[0]).toISOString(), end: new Date(range[1]).toISOString(), allDay: false, resource }, bubbles: true }));
        return;
      }
      if (!o) return;
      const moves = mode === "move" && String(o.event[this.#field] ?? NONE) !== row;
      if (range[0] !== o.start || range[1] !== o.end || moves) host.change(o, range[0], range[1], moves ? { [this.#field]: resource } : {});
    });
    grid.addEventListener("pointercancel", stop);
  }

  /** A row's id as the rows have it (a number stays a number). */
  #id(row: string): string | number {
    return (this.#rows ?? []).find((r) => String(r.id) === row)?.id ?? row;
  }

  protected override keyChange(o: UiOccurrence, e: KeyboardEvent, slot: number, rtl: boolean): [number, number, Record<string, unknown>?] | null {
    const across = { ArrowLeft: rtl ? 1 : -1, ArrowRight: rtl ? -1 : 1 }[e.key];
    const rowStep = { ArrowUp: -1, ArrowDown: 1 }[e.key];
    const step = o.allDay ? DAY : slot;
    if (across !== undefined) return e.shiftKey ? [o.start, Math.max(o.start + step, o.end + across * step)] : [o.start + across * step, o.end + across * step];
    if (rowStep === undefined) return null;
    const rows = this.#rows ?? [];
    const here = rows.findIndex((r) => String(r.id) === String(o.event[this.#field]));
    const next = rows[here < 0 ? (rowStep > 0 ? 0 : rows.length - 1) : here + rowStep];
    if (!next) return null;
    return [o.start, o.end, { [this.#field]: next.id }];
  }
}

if (!customElements.get("ui-resource-timeline")) customElements.define("ui-resource-timeline", UiResourceTimeline);
