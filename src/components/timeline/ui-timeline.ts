/**
 * <ui-timeline label="History" time-zone="Europe/Berlin" order="asc">: what happened when
 * (components.md 10.2), from `items` (`UiTimelineItem[]`). Events are grouped under a heading per day
 * ("Today", "Yesterday", else the date in the page's language), each with its time in a `<time>`
 * element, a title, a note and who did it; `tone` marks the dot. A list of lists, so screen readers
 * count the days and the events. Newest first unless `order="asc"`; the days are of `time-zone`
 * (default the browser's). `level` sets the day headings' level (default 3).
 */
import { el } from "../../dom/field-element.ts";
import { localeOf, t } from "../../dom/i18n.ts";
import { dayOf, daysFrom, groupByDay, isDateOnly, type UiTimelineItem } from "./timeline-model.ts";

export type { UiTimelineItem } from "./timeline-model.ts";

const upperFirst = (s: string, locale: string): string => s.charAt(0).toLocaleUpperCase(locale) + s.slice(1);

export class UiTimeline extends HTMLElement {
  static readonly observedAttributes = ["label", "time-zone", "order", "level", "lang"];
  #items: UiTimelineItem[] = [];
  #list: HTMLOListElement | null = null;

  get items(): UiTimelineItem[] {
    return this.#items;
  }
  set items(items: UiTimelineItem[]) {
    this.#items = [...items];
    this.#draw();
  }

  connectedCallback(): void {
    if (this.#list) return;
    this.classList.add("ui-timeline");
    this.#list = el("ol", { class: "ui-timeline__days" });
    this.append(this.#list);
    this.#draw();
  }

  attributeChangedCallback(): void {
    this.#draw();
  }

  #draw(): void {
    if (!this.#list) return;
    const locale = localeOf(this);
    const zone = this.getAttribute("time-zone") ?? undefined;
    const label = this.getAttribute("label");
    if (label) this.#list.setAttribute("aria-label", label);
    else this.#list.removeAttribute("aria-label");
    const level = Math.min(6, Math.max(2, Number(this.getAttribute("level")) || 3));
    const today = dayOf(new Date().toISOString(), zone);
    const relative = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
    const date = new Intl.DateTimeFormat(locale, { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
    const time = new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit", timeZone: zone });
    const full = new Intl.DateTimeFormat(locale, { dateStyle: "full", timeStyle: "short", timeZone: zone });
    const days = groupByDay(this.#items, zone, this.getAttribute("order") === "asc");
    if (!days.length) {
      this.#list.replaceChildren(el("li", { class: "ui-timeline__empty" }, t(locale, "ui.timeline.empty")));
      return;
    }
    this.#list.replaceChildren(
      ...days.map(({ day, items }) => {
        const n = daysFrom(today, day);
        const name = date.format(new Date(`${day}T00:00:00Z`));
        const head = el(`h${level}` as "h3", { class: "ui-timeline__day" });
        const when = el("time", { dateTime: day }, Math.abs(n) <= 1 ? upperFirst(relative.format(n, "day"), locale) : name);
        if (Math.abs(n) <= 1) when.title = name;
        head.append(when);
        const events = el(
          "ol",
          { class: "ui-timeline__events" },
          ...items.map((item) => {
            const li = el("li", { class: "ui-timeline__event" });
            if (item.tone) li.dataset["uiTone"] = item.tone;
            if (!isDateOnly(item.at)) {
              const at = new Date(item.at);
              const stamp = el("time", { class: "ui-timeline__time", dateTime: item.at }, time.format(at));
              stamp.title = full.format(at);
              li.append(stamp);
            }
            li.append(el("p", { class: "ui-timeline__title" }, item.title));
            if (item.text) li.append(el("p", { class: "ui-timeline__text" }, item.text));
            if (item.by) li.append(el("p", { class: "ui-timeline__by" }, item.by));
            return li;
          }),
        );
        return el("li", { class: "ui-timeline__group" }, head, events);
      }),
    );
  }
}

if (!customElements.get("ui-timeline")) customElements.define("ui-timeline", UiTimeline);
