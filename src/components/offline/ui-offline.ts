/**
 * <ui-offline> (components.md 7): a bar that says when the connection is lost, how many changes
 * wait for it (writes held by `resilient`), and when it is back. Put it once, near the top of the app.
 * - Offline: "You are offline. Your changes are kept and saved when the connection is back." with
 *   the number of changes waiting.
 * - Back: "Back online." (and "Sending 2 changes…" while they go), then it hides after a few seconds.
 * - Read out politely (role=status); nothing is shown while all is well.
 * - `connection`: a connection state of one's own (default: the page's, `uiConnection()`).
 */
import { effect, type UiCleanup } from "../../core/signal.ts";
import { localeOf, t } from "../../dom/i18n.ts";
import { uiConnection, type UiConnection } from "../../data/resilient.ts";

const BACK_MS = 4000;

export class UiOffline extends HTMLElement {
  #connection: UiConnection | null = null;
  #stop: UiCleanup = () => {};
  #timer: ReturnType<typeof setTimeout> | undefined;
  /** Lost since the bar was last empty: coming back is worth saying. */
  #lost = false;

  set connection(c: UiConnection) {
    this.#connection = c;
    if (this.isConnected) this.connectedCallback();
  }

  connectedCallback(): void {
    this.#stop();
    this.classList.add("ui-offline");
    this.setAttribute("role", "status");
    const conn = this.#connection ?? uiConnection();
    this.#stop = effect(() => this.#draw(conn.online.value, conn.waiting.value));
  }

  disconnectedCallback(): void {
    this.#stop();
    clearTimeout(this.#timer);
  }

  #draw(online: boolean, waiting: number): void {
    const locale = localeOf(this);
    clearTimeout(this.#timer);
    if (!online) this.#lost = true;
    let text = "";
    if (!online) text = `${t(locale, "ui.offline.lost")}${waiting ? ` ${t(locale, "ui.offline.waiting", { count: waiting })}` : ""}`;
    else if (waiting) text = t(locale, "ui.offline.sending", { count: waiting });
    else if (this.#lost) {
      text = t(locale, "ui.offline.back");
      this.#timer = setTimeout(() => this.#show("", ""), BACK_MS);
    }
    this.#show(text, !online ? "lost" : "back");
  }

  #show(text: string, state: string): void {
    if (!text) this.#lost = false;
    this.dataset["uiState"] = text ? state : "";
    this.hidden = !text;
    if (this.textContent !== text) this.textContent = text;
  }
}

if (!customElements.get("ui-offline")) customElements.define("ui-offline", UiOffline);
