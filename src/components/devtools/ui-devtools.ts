/**
 * <ui-devtools> (architecture.md 6.6): a panel for developers, docked at the bottom of the window,
 * showing what the framework is doing. For development builds only.
 *   <ui-devtools></ui-devtools>     <!-- Ctrl+Shift+D opens and closes it; or the `open` attribute -->
 * - Requests: every adapter call wrapped with `recorded(adapter)` (request-log.ts): method, target,
 *   outcome, time; pending ones show as such.
 * - Cache: the data client's cached reads (`client.inspect()`) and labels; the client is `data`, or
 *   the one the page provides.
 * - Forms: each `ui-form` on the page: value, dirty, valid, errors and the final schema.
 * - Queries: the shared query stores: their resource, state and selection.
 * Tabs follow the WAI-ARIA tabs pattern (arrows move between them); everything else is plain text
 * and tables, so it can be read and copied.
 */
import { effect, type UiCleanup } from "../../core/signal.ts";
import type { UiDataClient } from "../../data/client.ts";
import { queryStores } from "../../data/query-store.ts";
import { consume } from "../../dom/context.ts";
import { el, uid } from "../../dom/field-element.ts";
import { localeOf, localize, t } from "../../dom/i18n.ts";
import type { UiFormElement } from "../form/ui-form.ts";
import { clearRequestLog, requestLog } from "./request-log.ts";
import { inlineKey } from "../../dom/direction.ts";

const TABS = ["requests", "cache", "forms", "queries"] as const;
type Tab = (typeof TABS)[number];

const table = (head: string[], rows: (string | number)[][]): HTMLTableElement =>
  el("table", { class: "ui-devtools__table" }, el("thead", {}, el("tr", {}, ...head.map((h) => el("th", { scope: "col" }, h)))), el("tbody", {}, ...rows.map((r) => el("tr", {}, ...r.map((c) => el("td", {}, String(c)))))));

const json = (v: unknown): HTMLElement => el("pre", { class: "ui-devtools__json" }, JSON.stringify(v, null, 2) ?? "undefined");

export class UiDevtools extends HTMLElement {
  static readonly observedAttributes = ["open"];
  #client: UiDataClient | null = null;
  #tab: Tab = "requests";
  #tabs: HTMLButtonElement[] = [];
  #panel!: HTMLElement;
  #cleanups: UiCleanup[] = [];
  #timer: ReturnType<typeof setInterval> | undefined;
  readonly #id = uid("ui-devtools");
  readonly #onKey = (e: KeyboardEvent): void => {
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "d") {
      e.preventDefault();
      this.toggleAttribute("open");
    }
  };

  set data(c: UiDataClient | null) {
    this.#client = c;
  }

  connectedCallback(): void {
    if (!this.#panel) this.#build();
    document.addEventListener("keydown", this.#onKey);
    this.#cleanups.push(
      consume<UiDataClient>(this, "data", (d) => (this.#client ??= d.peek())),
      effect(() => {
        requestLog.value;
        if (this.#tab === "requests" && this.hasAttribute("open")) this.#draw();
      }),
    );
    this.attributeChangedCallback();
  }

  disconnectedCallback(): void {
    document.removeEventListener("keydown", this.#onKey);
    this.#cleanups.splice(0).forEach((c) => c());
    clearInterval(this.#timer);
  }

  attributeChangedCallback(): void {
    if (!this.#panel) return;
    const open = this.hasAttribute("open");
    // In the top layer, over everything the page has.
    if (open !== this.matches(":popover-open")) {
      if (open) this.showPopover();
      else this.hidePopover();
    }
    clearInterval(this.#timer);
    if (!open) return;
    this.#draw();
    // Cache, forms and queries change without telling: looked at again every second.
    this.#timer = setInterval(() => this.#tab !== "requests" && this.#draw(), 1000);
  }

  #build(): void {
    const locale = localeOf(this);
    this.classList.add("ui-devtools");
    this.setAttribute("popover", "manual");
    this.setAttribute("role", "region");
    localize(this, "ui.devtools.label", "aria-label", this);
    const list = el("div", { class: "ui-devtools__tabs" });
    list.setAttribute("role", "tablist");
    this.#panel = el("div", { class: "ui-devtools__panel", id: `${this.#id}-panel`, tabIndex: 0 });
    this.#panel.setAttribute("role", "tabpanel");
    this.#tabs = TABS.map((name, i) => {
      const b = el("button", { type: "button", class: "ui-devtools__tab", id: `${this.#id}-${name}` }, t(locale, `ui.devtools.${name}`));
      b.setAttribute("role", "tab");
      b.setAttribute("aria-controls", this.#panel.id);
      b.addEventListener("click", () => this.#pick(name));
      b.addEventListener("keydown", (e) => {
        const to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: TABS.length - 1 }[inlineKey(e.key, this)];
        if (to === undefined) return;
        e.preventDefault();
        const n = (to + TABS.length) % TABS.length;
        this.#pick(TABS[n]!);
        this.#tabs[n]!.focus();
      });
      return b;
    });
    list.append(...this.#tabs);
    const close = el("button", { type: "button", class: "ui-button ui-devtools__close", "data-ui-quiet": "" }, "×");
    localize(close, "ui.devtools.close", "aria-label", this);
    close.addEventListener("click", () => this.removeAttribute("open"));
    this.append(el("div", { class: "ui-devtools__bar" }, list, close), this.#panel);
    this.#pick(this.#tab);
  }

  #pick(tab: Tab): void {
    this.#tab = tab;
    this.#tabs.forEach((b) => {
      const on = b.id.endsWith(`-${tab}`);
      b.setAttribute("aria-selected", String(on));
      b.tabIndex = on ? 0 : -1;
      if (on) this.#panel.setAttribute("aria-labelledby", b.id);
    });
    this.#draw();
  }

  #draw(): void {
    if (!this.hasAttribute("open")) return;
    const locale = localeOf(this);
    const parts: HTMLElement[] = [];
    if (this.#tab === "requests") {
      const log = requestLog.peek();
      const clear = localize(el("button", { type: "button", class: "ui-button" }), "ui.devtools.clear", null, this);
      clear.addEventListener("click", () => clearRequestLog());
      parts.push(clear, log.length ? table(["#", "Method", "Target", "Outcome", "ms", "Detail"], [...log].reverse().map((e) => [e.id, e.method, e.target, e.outcome, e.ms ?? "…", e.detail ?? ""])) : localize(el("p", {}), "ui.devtools.noRequests", null, this));
    } else if (this.#tab === "cache") {
      const c = this.#client?.inspect();
      if (!c) parts.push(localize(el("p", {}), "ui.devtools.noClient", null, this));
      else parts.push(el("p", {}, t(locale, "ui.devtools.labels", { count: c.labels })), table(["Read", "Loading", "Waiting", "Rows", "Total"], c.reads.map((r) => [r.key, r.loading ? "yes" : "", r.waiting, r.rows, r.total ?? ""])));
    } else if (this.#tab === "forms") {
      const forms = [...document.querySelectorAll<UiFormElement>("ui-form")];
      if (!forms.length) parts.push(localize(el("p", {}), "ui.devtools.noForms", null, this));
      forms.forEach((f, i) => {
        const form = f.form;
        const name = f.id || f.getAttribute("aria-label") || `ui-form ${i + 1}`;
        const state = { dirty: form.dirty.peek(), valid: form.valid.peek(), errors: form.errors.peek(), value: form.value.peek() };
        parts.push(el("details", { class: "ui-devtools__item", open: i === 0 }, el("summary", {}, `${name}${state.dirty ? " · dirty" : ""}${state.valid ? "" : " · invalid"}`), json(state), el("details", {}, el("summary", {}, "schema"), json(form.schema))));
      });
    } else {
      const stores = queryStores();
      if (!stores.length) parts.push(localize(el("p", {}), "ui.devtools.noQueries", null, this));
      for (const s of stores) parts.push(el("details", { class: "ui-devtools__item", open: true }, el("summary", {}, `${s.name} (${s.resource})`), json({ state: s.state.peek(), selected: s.selected.peek() })));
    }
    // Keep open details open across redraws.
    const was = new Set([...this.#panel.querySelectorAll("details[open] > summary")].map((s) => s.textContent));
    this.#panel.replaceChildren(...parts);
    if (was.size) this.#panel.querySelectorAll("details").forEach((d) => (d.open = was.has(d.querySelector(":scope > summary")?.textContent ?? "")));
  }
}

if (!customElements.get("ui-devtools")) customElements.define("ui-devtools", UiDevtools);
