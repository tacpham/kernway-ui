/**
 * <ui-scheduler resource="events" view="week" date="2026-12-04" tz="Europe/Berlin" editable>: an
 * event calendar (components.md 12.2) in month, week, day and list views. Events come from a data
 * client (`data`, or the one an ancestor provides) reading `resource` for the window shown (two reads:
 * single events touching it, and the series that may), or from `events` set by hand. Series (`rrule`)
 * are expanded on their zone's wall clock. A narrow container shows the day and list views.
 *
 * Toolbar: Today, Previous, Next, the period shown (read out when it changes) and the views. An event
 * is a button: activating it fires `ui-event-open`. With `editable`: drag to create (`ui-create`),
 * move or resize (week and day views; move by days in the month view and the all-day row); from the
 * keyboard, Alt + arrows move a focused event by a slot or a day, Alt + Shift + Up/Down change its
 * end. Each change fires `ui-event-change` { event, key, start, end, series } first: cancel it to
 * handle it; otherwise a single event is saved through the client (the calendar shows it at once) or
 * changed in `events`. A series is never changed here: the app asks "this one or all?".
 */
import { effect, signal, type UiCleanup } from "../../core/signal.ts";
import type { UiDataClient } from "../../data/client.ts";
import type { UiRecord } from "../../data/types.ts";
import { consume } from "../../dom/context.ts";
import { el } from "../../dom/field-element.ts";
import { swallowClick } from "../../dom/transfer.ts";
import { localeOf, localize, t } from "../../dom/i18n.ts";
import { addDays, dayIn, daysOf, expand, instant, moveAnchor, placeRow, viewDays, type UiEvent, type UiOccurrence, type UiView } from "./schedule-model.ts";
import { renderTime, type UiSchedulerHost } from "./scheduler-time.ts";

export type { UiEvent, UiOccurrence, UiView } from "./schedule-model.ts";

const VIEWS: readonly UiView[] = ["month", "week", "day", "list"];
const DAY = 86_400_000;

export class UiScheduler extends HTMLElement {
  static readonly observedAttributes = ["view", "date", "resource", "tz", "week-start", "label", "slot", "lang", "editable", "day-start"];
  #events = signal<UiEvent[]>([]);
  #own = false;
  #client = signal<UiDataClient | null>(null);
  #given: UiDataClient | null = null;
  #narrow = signal(false);
  #tick = signal(0);
  #cleanups: UiCleanup[] = [];
  #built = false;
  #title!: HTMLElement;
  #body!: HTMLElement;
  #views!: HTMLElement;
  #live!: HTMLElement;
  #status!: HTMLElement;
  #occ = new Map<string, UiOccurrence>();
  #request = 0;
  #scrolled = false;
  #saving = new Map<string | number, Promise<void>>();
  #versions = new Map<string | number, unknown>();

  /** Events set by hand (the data attributes are then ignored). */
  get events(): UiEvent[] {
    return this.#events.peek();
  }
  set events(list: UiEvent[]) {
    this.#own = true;
    this.#events.value = [...list];
  }

  /** The data client to read and save through (else the one an ancestor provides). */
  get data(): UiDataClient | null {
    return this.#client.peek();
  }
  set data(c: UiDataClient | null) {
    this.#given = c;
    this.#client.value = c;
  }

  /** The view asked for; a narrow container shows day for week and list for month. */
  get view(): UiView {
    const v = this.getAttribute("view") as UiView;
    const names = this.viewNames();
    const asked = (names.includes(v) ? v : (names[1] ?? names[0]!)) as UiView;
    return this.#narrow.value ? this.narrowView(asked) : asked;
  }

  /** The day the view is around ("2026-12-04"; default today). */
  get date(): string {
    const d = this.getAttribute("date");
    return d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : this.#today();
  }

  get #zone(): string | undefined {
    return this.getAttribute("tz") || undefined;
  }

  #today(): string {
    return dayIn(Date.now(), this.#zone);
  }

  connectedCallback(): void {
    if (!this.#built) this.#build();
    if (!this.#given) this.#cleanups.push(consume<UiDataClient>(this, "data", (d) => (this.#client.value = d.peek())));
    // The first drawing already fits the width; later changes are drawn in the next frame, not
    // inside the observer (which would report a loop).
    if (this.clientWidth > 0) this.#narrow.value = this.clientWidth < 640;
    let frame = 0;
    const resize = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => (this.#narrow.value = this.clientWidth > 0 && this.clientWidth < 640));
    });
    resize.observe(this);
    this.#cleanups.push(() => resize.disconnect());
    // The current-time line moves every minute.
    const timer = setInterval(() => this.#tick.value++, 60_000);
    this.#cleanups.push(() => clearInterval(timer));
    this.#cleanups.push(effect(() => this.#load()));
    this.#cleanups.push(effect(() => (this.#events.value, this.#narrow.value, this.#tick.value, this.#render())));
  }

  disconnectedCallback(): void {
    this.#cleanups.splice(0).forEach((c) => c());
  }

  attributeChangedCallback(name: string, old: string | null, now: string | null): void {
    if (!this.#built || old === now) return;
    if (name === "resource" || name === "date" || name === "view" || name === "tz" || name === "week-start") this.#tick.value++;
    else this.#render();
  }

  #build(): void {
    this.#built = true;
    const locale = localeOf(this);
    this.classList.add("ui-scheduler");
    const button = (key: string, text: string, run: () => void, label = t(locale, `ui.scheduler.${key}`)): HTMLButtonElement => {
      const b = el("button", { class: "ui-button", type: "button", "data-ui-size": "small" }, text);
      if (label !== text) b.setAttribute("aria-label", label);
      b.addEventListener("click", run);
      return b;
    };
    const go = (step: number): void => this.setAttribute("date", step ? moveAnchor(this.view, this.date, step) : this.#today());
    this.#title = el("p", { class: "ui-scheduler__title" });
    this.#title.setAttribute("aria-live", "polite");
    this.#views = el("div", { class: "ui-scheduler__views" });
    this.#views.setAttribute("role", "group");
    localize(this.#views, "ui.scheduler.views", "aria-label", this);
    for (const v of this.viewNames()) {
      const b = button(v, t(locale, `ui.scheduler.${v}`), () => this.setAttribute("view", v));
      b.dataset["uiView"] = v;
      this.#views.append(b);
    }
    const nav = el("div", { class: "ui-scheduler__nav" }, button("today", t(locale, "ui.scheduler.today"), () => go(0)), button("prev", "‹", () => go(-1)), button("next", "›", () => go(1)));
    this.#status = el("p", { class: "ui-scheduler__status", hidden: true });
    this.#status.setAttribute("role", "status");
    this.#body = el("div", { class: "ui-scheduler__body" });
    this.#live = el("p", { class: "ui-visually-hidden" });
    this.#live.setAttribute("aria-live", "polite");
    this.replaceChildren(el("div", { class: "ui-scheduler__bar" }, nav, this.#title, this.#views), this.#status, this.#body, this.#live);
    this.setAttribute("role", "region");
    this.#body.addEventListener("keydown", (e) => this.#key(e));
  }

  /** The window the view shows, as instants. */
  #window(): [number, number, string[]] {
    const view = this.view;
    const ws = Number(this.getAttribute("week-start") ?? 0) || 0;
    const days = view === "list" ? monthDays(this.date) : viewDays(view, this.date, ws);
    return [instant(days[0]!, this.#zone), instant(addDays(days.at(-1)!, 1), this.#zone), days];
  }

  /** Reads the window's events: single ones touching it, and the series that start before its end. */
  #load(): void {
    this.#tick.value;
    const client = this.#client.value;
    const resource = this.getAttribute("resource");
    if (this.#own || !client || !resource) return;
    client.revision(resource).value;
    const [from, to] = this.#window();
    const iso = (ms: number): string => new Date(ms).toISOString();
    const request = ++this.#request;
    // Dates of all-day events compare as text with instants: a day before and after is enough.
    const singles = client.list(resource, { limit: 2000, filter: { rrule: { null: true }, start: { lt: iso(to + DAY) }, end: { gt: iso(from - DAY) } } });
    const series = client.list(resource, { limit: 2000, filter: { rrule: { null: false }, start: { lt: iso(to + DAY) } } });
    Promise.all([singles, series]).then(
      ([a, b]) => {
        if (request !== this.#request) return;
        this.#say("");
        if (!this.#saving.size) this.#versions.clear();
        this.#events.value = [...a.items, ...b.items] as UiEvent[];
      },
      (err: unknown) => {
        if (request !== this.#request || (err as Error)?.name === "AbortError") return;
        this.#say(t(localeOf(this), "ui.scheduler.failed"));
      },
    );
  }

  #say(text: string): void {
    this.#status.textContent = text;
    this.#status.hidden = !text;
  }

  #host(): UiSchedulerHost {
    const locale = localeOf(this);
    const zone = this.#zone;
    return {
      zone,
      locale,
      slot: Math.max(5, Number(this.getAttribute("slot") ?? 30) || 30),
      editable: this.hasAttribute("editable"),
      today: this.#today(),
      now: Date.now(),
      eventButton: (o, compact) => this.#eventButton(o, compact === true),
      dayButton: (day, text) => {
        const b = el("button", { class: "ui-scheduler__day", type: "button", "data-ui-day": day }, text);
        b.setAttribute("aria-label", new Intl.DateTimeFormat(locale, { dateStyle: "full", timeZone: "UTC" }).format(Date.parse(`${day}T00:00:00Z`)));
        if (day === this.#today()) b.setAttribute("aria-current", "date");
        b.addEventListener("click", () => this.#openDay(day));
        return b;
      },
      change: (o, start, end, extra) => this.#change(o, start, end, extra),
      create: (start, end, allDay) => this.#create(start, end, allDay),
      occurrence: (key) => this.#occ.get(key),
    };
  }

  #openDay(day: string): void {
    if (!this.dispatchEvent(new CustomEvent("ui-day-select", { detail: { day }, bubbles: true, cancelable: true }))) return;
    this.setAttribute("date", day);
    this.setAttribute("view", "day");
  }

  /** "09:00 – 10:00" (or "All day"), in the display zone. */
  #when(o: UiOccurrence): string {
    const locale = localeOf(this);
    if (o.allDay) return t(locale, "ui.scheduler.allDay");
    const fmt = new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit", ...(this.#zone ? { timeZone: this.#zone } : {}) });
    return fmt.formatRange(o.start, Math.max(o.start, o.end));
  }

  #eventButton(o: UiOccurrence, compact: boolean): HTMLElement {
    const locale = localeOf(this);
    const b = el("button", { class: compact ? "ui-scheduler__event ui-scheduler__event--bar" : "ui-scheduler__event", type: "button", "data-ui-key": o.key }, el("span", { class: "ui-scheduler__event-title" }, o.event.title));
    if (!compact && !o.allDay) b.prepend(el("span", { class: "ui-scheduler__event-time" }, this.#when(o)));
    const date = new Intl.DateTimeFormat(locale, { weekday: "long", month: "long", day: "numeric", timeZone: o.allDay ? "UTC" : this.#zone ?? Intl.DateTimeFormat().resolvedOptions().timeZone }).format(o.start);
    b.setAttribute("aria-label", `${o.event.title}, ${this.#when(o)}, ${date}${o.event.rrule ? `, ${t(locale, "ui.scheduler.repeats")}` : ""}`);
    b.style.setProperty("--_c", `var(--ui-chart-${((Number(o.event.color ?? 1) - 1) % 12 + 12) % 12 + 1})`);
    b.addEventListener("click", () => this.dispatchEvent(new CustomEvent("ui-event-open", { detail: { event: o.event, key: o.key, start: new Date(o.start).toISOString(), end: new Date(o.end).toISOString() }, bubbles: true })));
    if (this.hasAttribute("editable") && (compact || o.allDay)) this.#dragDays(b, o);
    return b;
  }

  /** Bars and month-view events move by whole days: dropped on another day. */
  #dragDays(b: HTMLElement, o: UiOccurrence): void {
    b.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      const x = e.clientX;
      const y = e.clientY;
      const from = (e.target as Element).closest<HTMLElement>("[data-ui-day]")?.dataset["uiDay"] ?? (document.elementsFromPoint(x, y).find((n) => n instanceof HTMLElement && n.dataset["uiDay"]) as HTMLElement | undefined)?.dataset["uiDay"];
      b.setPointerCapture(e.pointerId);
      const up = (u: PointerEvent): void => {
        b.removeEventListener("pointerup", up);
        if (Math.hypot(u.clientX - x, u.clientY - y) < 5 || !from) return;
        const to = (document.elementsFromPoint(u.clientX, u.clientY).find((n) => n !== b && n instanceof HTMLElement && n.dataset["uiDay"]) as HTMLElement | undefined)?.dataset["uiDay"];
        if (!to || to === from) return;
        swallowClick();
        const shift = (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`));
        this.#change(o, o.allDay ? o.start + shift : instantShift(o.start, shift, this.#zone), o.allDay ? o.end + shift : instantShift(o.end, shift, this.#zone));
      };
      b.addEventListener("pointerup", up);
    });
  }

  #key(e: KeyboardEvent): void {
    const b = (e.target as Element).closest<HTMLElement>(".ui-scheduler__event");
    if (!b || !e.altKey || !this.hasAttribute("editable")) return;
    const o = this.#occ.get(b.dataset["uiKey"]!);
    if (!o) return;
    const to = this.keyChange(o, e, this.#host().slot * 60_000, getComputedStyle(this).direction === "rtl");
    if (!to) return;
    e.preventDefault();
    this.#change(o, to[0], to[1], to[2]);
  }

  /** Alt + arrows on a focused event: move by a slot (Up/Down) or a day (Left/Right); with Shift, its end. Null: not a key for this view. */
  protected keyChange(o: UiOccurrence, e: KeyboardEvent, slot: number, rtl: boolean): [number, number, Record<string, unknown>?] | null {
    const day = { ArrowLeft: rtl ? 1 : -1, ArrowRight: rtl ? -1 : 1 }[e.key];
    const step = { ArrowUp: -1, ArrowDown: 1 }[e.key];
    if (day !== undefined) return [o.allDay ? o.start + day * DAY : instantShift(o.start, day * DAY, this.#zone), o.allDay ? o.end + day * DAY : instantShift(o.end, day * DAY, this.#zone)];
    if (step === undefined) return null;
    if (o.allDay) return [o.start, Math.max(o.start + DAY, o.end + (e.shiftKey ? step * DAY : 0))];
    if (e.shiftKey) return [o.start, Math.max(o.start + slot, o.end + step * slot)];
    return [o.start + step * slot, o.end + step * slot];
  }

  /** The views offered, in toolbar order (the second is the default). */
  protected viewNames(): readonly string[] {
    return VIEWS;
  }

  /** The view a narrow container shows for `view`. */
  protected narrowView(view: string): UiView {
    return (view === "week" ? "day" : view === "month" ? "list" : view) as UiView;
  }

  /** The i18n key of the default name. */
  protected labelKey = "ui.scheduler.label";

  /** Draws `view` for `days` with the occurrences `list`. */
  protected renderView(view: string, host: UiSchedulerHost, days: string[], list: UiOccurrence[]): HTMLElement {
    return view === "month" ? this.#month(host, days, list) : view === "list" ? this.#list(list) : renderTime(host, days, list);
  }

  /** Draws again (without reading again). */
  protected redraw(): void {
    this.#render();
  }

  /** Reads again and draws. */
  protected reload(): void {
    this.#tick.value++;
  }

  #iso(ms: number, allDay: boolean): string {
    return allDay ? new Date(ms).toISOString().slice(0, 10) : new Date(ms).toISOString();
  }

  /** Occurrence `o` moved to [start, end): told first, then saved (a single event) unless cancelled. */
  #change(o: UiOccurrence, start: number, end: number, extra: Record<string, unknown> = {}): void {
    const locale = localeOf(this);
    const detail = { event: o.event, key: o.key, start: this.#iso(start, o.allDay), end: this.#iso(end, o.allDay), ...extra, series: !!o.event.rrule };
    if (!this.dispatchEvent(new CustomEvent("ui-event-change", { detail, bubbles: true, cancelable: true })) || detail.series) return;
    const moved: UiOccurrence = { ...o, start, end };
    this.#live.textContent = t(locale, "ui.scheduler.moved", { title: o.event.title, when: `${new Intl.DateTimeFormat(locale, { weekday: "long", ...(o.allDay ? { timeZone: "UTC" } : this.#zone ? { timeZone: this.#zone } : {}) }).format(start)} ${this.#when(moved)}` });
    const change: Record<string, unknown> = { ...extra, start: detail.start, end: detail.end };
    const list = this.#events.peek().map((e) => (e === o.event ? { ...e, ...change } : e));
    const focusKey = o.key;
    this.#events.value = list;
    this.#body.querySelector<HTMLElement>(`[data-ui-key="${CSS.escape(focusKey)}"]`)?.focus();
    const client = this.#client.peek();
    const resource = this.getAttribute("resource");
    if (!this.#own && client && resource) {
      // Saves of one event go one after another, each with the version the last one returned.
      const id = o.event.id;
      const before = this.#saving.get(id) ?? Promise.resolve();
      const done = before.then(async () => {
        const record = { ...o.event, version: this.#versions.get(id) ?? o.event["version"] } as unknown as UiRecord;
        try {
          const saved = await client.patch(resource, record, change, { optimistic: true });
          this.#versions.set(id, saved["version"]);
        } catch {
          this.#say(t(locale, "ui.scheduler.notSaved", { title: o.event.title }));
          this.#versions.delete(id);
          this.#tick.value++;
        }
      });
      this.#saving.set(id, done);
      void done.then(() => {
        if (this.#saving.get(id) === done) this.#saving.delete(id);
      });
    }
  }

  #create(start: number, end: number, allDay: boolean): void {
    this.dispatchEvent(new CustomEvent("ui-create", { detail: { start: this.#iso(start, allDay), end: this.#iso(end, allDay), allDay }, bubbles: true }));
  }

  #render(): void {
    if (!this.#built) return;
    this.#tick.value;
    const locale = localeOf(this);
    const view = this.view;
    const [from, to, days] = this.#window();
    const list = expand(this.#events.value, from, to, this.#zone);
    this.#occ = new Map(list.map((o) => [o.key, o]));
    this.setAttribute("aria-label", this.getAttribute("label") ?? t(locale, this.labelKey));
    for (const b of this.#views.querySelectorAll<HTMLElement>("button")) {
      b.setAttribute("aria-pressed", String(b.dataset["uiView"] === view));
      b.hidden = this.#narrow.value && this.narrowView(b.dataset["uiView"]!) !== b.dataset["uiView"];
    }
    const title = view === "day" ? new Intl.DateTimeFormat(locale, { dateStyle: "full", timeZone: "UTC" }).format(Date.parse(`${days[0]}T00:00:00Z`)) : view === "week" ? new Intl.DateTimeFormat(locale, { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }).formatRange(Date.parse(`${days[0]}T00:00:00Z`), Date.parse(`${days.at(-1)}T00:00:00Z`)) : new Intl.DateTimeFormat(locale, { month: "long", year: "numeric", timeZone: "UTC" }).format(Date.parse(`${this.date}T00:00:00Z`));
    if (this.#title.textContent !== title) this.#title.textContent = title;
    const focused = (document.activeElement as HTMLElement | null)?.closest<HTMLElement>("[data-ui-key], [data-ui-day]");
    const keep = focused && this.#body.contains(focused) ? (focused.dataset["uiKey"] ? `[data-ui-key="${CSS.escape(focused.dataset["uiKey"])}"]` : `button[data-ui-day="${focused.dataset["uiDay"]}"]`) : null;
    const old = this.#body.querySelector(".ui-scheduler__scroll")?.scrollTop;
    const host = this.#host();
    const node = this.renderView(view, host, days, list);
    this.#body.replaceChildren(node);
    this.dataset["uiView"] = view;
    const scroll = this.#body.querySelector<HTMLElement>(".ui-scheduler__scroll");
    if (scroll) {
      if (old !== undefined && this.#scrolled) scroll.scrollTop = old;
      else {
        // First look: the working day (day-start, 08:00 by default) at the top.
        const start = Number((this.getAttribute("day-start") ?? "08:00").slice(0, 2)) || 0;
        requestAnimationFrame(() => (scroll.scrollTop = (scroll.scrollHeight / 24) * start));
        this.#scrolled = true;
      }
    }
    if (keep) this.#body.querySelector<HTMLElement>(keep)?.focus();
  }

  #month(host: UiSchedulerHost, days: string[], list: UiOccurrence[]): HTMLElement {
    const locale = host.locale;
    const month = this.date.slice(0, 7);
    const weekdays = el("div", { class: "ui-scheduler__weekdays" });
    weekdays.setAttribute("aria-hidden", "true");
    const wd = new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: "UTC" });
    for (const d of days.slice(0, 7)) weekdays.append(el("span", {}, wd.format(Date.parse(`${d}T00:00:00Z`))));
    const grid = el("div", { class: "ui-scheduler__month" }, weekdays);
    const most = 3;
    for (let w = 0; w < days.length; w += 7) {
      const week = days.slice(w, w + 7);
      const row = el("div", { class: "ui-scheduler__week" });
      week.forEach((d, i) => {
        const cell = el("div", { class: "ui-scheduler__cell", "data-ui-day": d });
        cell.style.gridColumn = String(i + 1);
        if (d.slice(0, 7) !== month) cell.dataset["uiOther"] = "";
        const b = host.dayButton(d, String(Number(d.slice(8))));
        b.style.gridColumn = String(i + 1);
        row.append(cell, b);
      });
      const bars = placeRow(list.filter((o) => daysOf(o, host.zone).some((d) => week.includes(d))), week, host.zone);
      const hidden = new Map<number, number>();
      for (const bar of bars) {
        if (bar.lane >= most) {
          for (let c = bar.col; c < bar.col + bar.span; c++) hidden.set(c, (hidden.get(c) ?? 0) + 1);
          continue;
        }
        const b = this.#eventButton(bar.o, true);
        if (!bar.o.allDay && bar.span === 1) b.prepend(el("span", { class: "ui-scheduler__event-time" }, new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit", ...(host.zone ? { timeZone: host.zone } : {}) }).format(bar.o.start)));
        if (!bar.o.allDay && bar.span === 1 && host.editable) this.#dragDays(b, bar.o);
        b.style.gridColumn = `${bar.col + 1} / span ${bar.span}`;
        b.style.gridRow = String(bar.lane + 2);
        if (bar.before) b.dataset["uiBefore"] = "";
        if (bar.after) b.dataset["uiAfter"] = "";
        row.append(b);
      }
      for (const [c, n] of hidden) {
        const more = el("button", { class: "ui-scheduler__more", type: "button" }, t(locale, "ui.scheduler.more", { n }));
        more.style.gridColumn = String(c + 1);
        more.style.gridRow = String(most + 2);
        more.addEventListener("click", () => this.#openDay(week[c]!));
        row.append(more);
      }
      grid.append(row);
    }
    return grid;
  }

  #list(list: UiOccurrence[]): HTMLElement {
    const locale = localeOf(this);
    const box = el("div", { class: "ui-scheduler__list" });
    const byDay = new Map<string, UiOccurrence[]>();
    for (const o of list) for (const d of daysOf(o, this.#zone)) if (d.slice(0, 7) === this.date.slice(0, 7)) byDay.set(d, [...(byDay.get(d) ?? []), o]);
    if (!byDay.size) box.append(localize(el("p", { class: "ui-scheduler__empty" }), "ui.scheduler.empty", null, this));
    const fmt = new Intl.DateTimeFormat(locale, { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" });
    for (const [d, items] of [...byDay].sort(([a], [b]) => (a < b ? -1 : 1))) {
      const head = el("h3", { class: "ui-scheduler__list-day" }, fmt.format(Date.parse(`${d}T00:00:00Z`)));
      if (d === this.#today()) head.setAttribute("aria-current", "date");
      const ul = el("ul", { class: "ui-scheduler__list-items" }, ...items.map((o) => el("li", {}, this.#eventButton(o, false))));
      box.append(head, ul);
    }
    return box;
  }
}

/** The days of the month of `date`. */
function monthDays(date: string): string[] {
  const first = `${date.slice(0, 7)}-01`;
  const out: string[] = [];
  for (let d = first; d.slice(0, 7) === first.slice(0, 7); d = addDays(d, 1)) out.push(d);
  return out;
}

/** An instant moved by whole days on the wall clock of `zone` (09:00 stays 09:00 across a clock change). */
function instantShift(ms: number, by: number, zone: string | undefined): number {
  const day = dayIn(ms, zone);
  const time = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", ...(zone ? { timeZone: zone } : {}) }).format(ms);
  return instant(addDays(day, Math.round(by / DAY)), zone, time);
}

if (!customElements.get("ui-scheduler")) customElements.define("ui-scheduler", UiScheduler);
