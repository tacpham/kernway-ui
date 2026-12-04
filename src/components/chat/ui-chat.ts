/**
 * <ui-chat label="Order ORD-0042" me="u1"> (coverage.md): a conversation — messages in a log, grouped
 * by day, the person's own at the end side — and a box to write the next one.
 *
 *   chat.messages = [{ id: "m1", author: "u2", name: "Ben Ito", text: "Shipped today", at: "2027-03-09T10:02:00Z" }];
 *   chat.addEventListener("ui-send", (e) => api.post(e.detail.text));   // cancel it to keep the text
 *   chat.add({ id, author: "u1", name: "Ann Lee", text, at });           // the server's answer, or another person's message
 *
 * - The log is `role="log"`: new messages are read out as they come. When the reader has scrolled up,
 *   it does not jump; a "New messages" button goes down.
 * - Enter sends, Shift+Enter starts a new line. Text only (no markup is read from messages).
 * - `pending: true` on a message shows it as sending; `failed: true` as not sent.
 */
import { el, uid } from "../../dom/field-element.ts";
import { localeOf, t } from "../../dom/i18n.ts";
import { initials } from "../avatar/initials.ts";

export interface UiChatMessage {
  id: string;
  /** Who wrote it: compared with the `me` attribute. */
  author: string;
  /** The author's name as shown. */
  name?: string;
  text: string;
  /** ISO date-time. */
  at: string;
  pending?: boolean;
  failed?: boolean;
}

export class UiChat extends HTMLElement {
  static readonly observedAttributes = ["label", "me", "lang", "placeholder"];
  #messages: UiChatMessage[] = [];
  #log!: HTMLElement;
  #box!: HTMLTextAreaElement;
  #jump!: HTMLButtonElement;
  readonly #id = uid("ui-chat");

  get messages(): UiChatMessage[] {
    return this.#messages;
  }
  set messages(list: UiChatMessage[]) {
    this.#messages = [...list].sort((a, b) => a.at.localeCompare(b.at));
    this.#draw(true);
  }

  /** Adds a message, or replaces the one with its id (a pending one confirmed). */
  add(m: UiChatMessage): void {
    const i = this.#messages.findIndex((x) => x.id === m.id);
    if (i >= 0) this.#messages[i] = m;
    else this.#messages.push(m);
    this.#messages.sort((a, b) => a.at.localeCompare(b.at));
    const near = this.#atBottom();
    this.#draw(near || m.author === this.getAttribute("me"));
    if (!near && i < 0 && m.author !== this.getAttribute("me")) this.#jump.hidden = false;
  }

  connectedCallback(): void {
    if (!this.#log) this.#build();
    this.#draw(true);
  }

  attributeChangedCallback(): void {
    if (!this.#log) return;
    this.#labels();
    this.#draw(false);
  }

  #build(): void {
    this.classList.add("ui-chat");
    this.#log = el("div", { class: "ui-chat__log", tabIndex: 0, id: `${this.#id}-log` });
    this.#log.setAttribute("role", "log");
    this.#log.addEventListener("scroll", () => {
      if (this.#atBottom()) this.#jump.hidden = true;
    });
    this.#jump = el("button", { type: "button", class: "ui-button ui-chat__jump", hidden: true });
    this.#jump.addEventListener("click", () => {
      this.#log.scrollTop = this.#log.scrollHeight;
      this.#jump.hidden = true;
    });
    this.#box = el("textarea", { class: "ui-control ui-chat__box", id: `${this.#id}-box`, rows: 1 });
    this.#box.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        form.requestSubmit();
      }
    });
    const send = el("button", { type: "submit", class: "ui-button", "data-ui-primary": "" });
    const label = el("label", { class: "ui-visually-hidden", htmlFor: this.#box.id });
    const form = el("form", { class: "ui-chat__form" }, label, this.#box, send);
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const text = this.#box.value.trim();
      if (!text) return;
      if (this.dispatchEvent(new CustomEvent("ui-send", { detail: { text }, bubbles: true, cancelable: true }))) {
        this.#box.value = "";
        this.#log.scrollTop = this.#log.scrollHeight;
      }
    });
    this.append(el("div", { class: "ui-chat__view" }, this.#log, this.#jump), form);
    this.#labels();
  }

  #labels(): void {
    const locale = localeOf(this);
    this.#log.setAttribute("aria-label", this.getAttribute("label") || t(locale, "ui.chat.label"));
    this.#jump.textContent = t(locale, "ui.chat.new");
    this.#box.placeholder = this.getAttribute("placeholder") || t(locale, "ui.chat.placeholder");
    const form = this.#box.form!;
    form.querySelector("label")!.textContent = t(locale, "ui.chat.message");
    form.querySelector("button")!.textContent = t(locale, "ui.chat.send");
  }

  #atBottom(): boolean {
    return this.#log.scrollHeight - this.#log.scrollTop - this.#log.clientHeight < 32;
  }

  #draw(bottom: boolean): void {
    if (!this.#log) return;
    const locale = localeOf(this);
    const me = this.getAttribute("me");
    const day = new Intl.DateTimeFormat(locale, { dateStyle: "medium" });
    const time = new Intl.DateTimeFormat(locale, { timeStyle: "short" });
    const nodes: HTMLElement[] = [];
    let lastDay = "";
    let lastAuthor = "";
    for (const m of this.#messages) {
      const at = new Date(m.at);
      const d = Number.isNaN(at.getTime()) ? "" : day.format(at);
      if (d && d !== lastDay) {
        nodes.push(el("p", { class: "ui-chat__day" }, d));
        lastDay = d;
        lastAuthor = "";
      }
      const mine = m.author === me;
      const who = m.name ?? m.author;
      const first = m.author !== lastAuthor;
      lastAuthor = m.author;
      const meta = el("span", { class: "ui-chat__meta" });
      if (first && !mine) meta.append(el("strong", {}, who), " ");
      const stamp = el("time", { dateTime: m.at }, d ? time.format(at) : "");
      meta.append(stamp);
      if (m.pending) meta.append(" · ", t(locale, "ui.chat.sending"));
      if (m.failed) meta.append(" · ", el("span", { class: "ui-chat__failed" }, t(locale, "ui.chat.failed")));
      const row = el("article", { class: "ui-chat__msg", "data-ui-id": m.id });
      if (mine) row.setAttribute("data-ui-mine", "");
      if (m.pending) row.setAttribute("aria-busy", "true");
      if (!mine) row.append(el("span", { class: "ui-chat__avatar", ariaHidden: "true" }, first ? initials(who, locale) : ""));
      // Read as "Ben Ito: Shipped today": the name even when the bubble does not show it.
      const body = el("div", { class: "ui-chat__bubble" }, el("span", { class: "ui-visually-hidden" }, `${mine ? t(locale, "ui.chat.you") : who}: `), el("p", { class: "ui-chat__text" }, m.text), meta);
      row.append(body);
      nodes.push(row);
    }
    if (!nodes.length) nodes.push(el("p", { class: "ui-chat__empty" }, t(locale, "ui.chat.empty")));
    this.#log.replaceChildren(...nodes);
    if (bottom) this.#log.scrollTop = this.#log.scrollHeight;
  }
}

if (!customElements.get("ui-chat")) customElements.define("ui-chat", UiChat);
