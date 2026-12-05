/**
 * <ui-confirm>: asks before a step that cannot be undone (a delete), in a modal <dialog>
 * (components.md 1.9).
 *
 *   if (await uiConfirm(this, { title, message, confirm: "Delete", danger: true })) …
 *
 * - Focus starts on Cancel (the safe answer); Escape or a click on the backdrop cancels.
 * - Focus goes back to where it was when the dialog closes.
 * - The texts come from the caller; the button labels default to `ui.confirm.ok` / `ui.confirm.cancel`
 *   in the locale of `host`.
 *
 * `uiReveal(host, { title, message, value })` shows a value once (a new password, a key) in the same
 * kind of dialog: the value selected in a read-only box, Copy, and Close.
 */
import { el, uid } from "../../dom/field-element.ts";
import { localeOf, t } from "../../dom/i18n.ts";

export interface UiConfirmOptions {
  title: string;
  message?: string;
  confirm?: string;
  cancel?: string;
  danger?: boolean;
}

export class UiConfirm extends HTMLElement {
  readonly #id = uid("ui-confirm");

  /** Shows the question; resolves true when the person confirms. */
  ask(opts: UiConfirmOptions, locale: string): Promise<boolean> {
    this.classList.add("ui-confirm");
    const back = document.activeElement as HTMLElement | null;
    const title = el("h2", { class: "ui-confirm__title", id: `${this.#id}-title` }, opts.title);
    const message = el("p", { class: "ui-confirm__message", id: `${this.#id}-message` }, opts.message ?? "");
    const cancel = el("button", { type: "button", class: "ui-button ui-form__button", value: "cancel" }, opts.cancel ?? t(locale, "ui.confirm.cancel"));
    const ok = el("button", { type: "button", class: "ui-button ui-form__button", value: "ok" }, opts.confirm ?? t(locale, "ui.confirm.ok"));
    ok.dataset["uiPrimary"] = "";
    if (opts.danger) ok.dataset["uiDanger"] = "";
    const dialog = el("dialog", { class: "ui-surface ui-confirm__dialog" }, title, message, el("div", { class: "ui-confirm__actions" }, cancel, ok));
    dialog.setAttribute("role", "alertdialog");
    dialog.setAttribute("aria-labelledby", title.id);
    if (opts.message) dialog.setAttribute("aria-describedby", message.id);
    else message.hidden = true;
    this.replaceChildren(dialog);
    return new Promise((resolve) => {
      let answer = false;
      ok.addEventListener("click", () => {
        answer = true;
        dialog.close();
      });
      cancel.addEventListener("click", () => dialog.close());
      // A click on the backdrop (the dialog box itself, outside its content) cancels.
      dialog.addEventListener("click", (e) => {
        if (e.target === dialog) {
          const r = dialog.getBoundingClientRect();
          const inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
          if (!inside) dialog.close();
        }
      });
      dialog.addEventListener("close", () => {
        this.replaceChildren();
        back?.focus();
        resolve(answer);
      });
      dialog.showModal();
      cancel.focus();
    });
  }
}

if (!customElements.get("ui-confirm")) customElements.define("ui-confirm", UiConfirm);

export interface UiRevealOptions {
  title: string;
  message?: string;
  /** What is shown once, to be copied. */
  value: string;
}

/** Shows `opts.value` once with Copy and Close; resolves when it is closed. */
export function uiReveal(host: Element, opts: UiRevealOptions): Promise<void> {
  const locale = localeOf(host);
  const id = uid("ui-reveal");
  const back = document.activeElement as HTMLElement | null;
  const title = el("h2", { class: "ui-confirm__title", id: `${id}-title` }, opts.title);
  const message = el("p", { class: "ui-confirm__message", id: `${id}-message`, hidden: !opts.message }, opts.message ?? "");
  const value = el("input", { class: "ui-control ui-confirm__value", type: "text", readOnly: true, value: opts.value, spellcheck: false });
  value.setAttribute("aria-labelledby", title.id);
  const status = el("span", { class: "ui-confirm__status" });
  status.setAttribute("role", "status");
  const copy = el("button", { type: "button", class: "ui-button ui-form__button" }, t(locale, "ui.reveal.copy"));
  const close = el("button", { type: "button", class: "ui-button ui-form__button", "data-ui-primary": "" }, t(locale, "ui.reveal.close"));
  const dialog = el("dialog", { class: "ui-surface ui-confirm__dialog" }, title, message, value, el("div", { class: "ui-confirm__actions" }, status, copy, close));
  dialog.setAttribute("aria-labelledby", title.id);
  if (opts.message) dialog.setAttribute("aria-describedby", message.id);
  const box = new UiConfirm();
  box.classList.add("ui-confirm");
  box.append(dialog);
  document.body.append(box);
  copy.addEventListener("click", () => {
    void navigator.clipboard?.writeText(opts.value).then(
      () => (status.textContent = t(locale, "ui.reveal.copied")),
      () => value.select(),
    );
  });
  close.addEventListener("click", () => dialog.close());
  return new Promise((resolve) => {
    dialog.addEventListener("close", () => {
      // Nothing of the value stays in the page.
      box.remove();
      back?.focus();
      resolve();
    });
    dialog.showModal();
    value.select();
    value.focus();
  });
}

/** Asks `opts` in the locale of `host`; one dialog element is shared by the page. */
export function uiConfirm(host: Element, opts: UiConfirmOptions): Promise<boolean> {
  let box = document.querySelector<UiConfirm>("body > ui-confirm");
  if (!box) {
    box = new UiConfirm();
    document.body.append(box);
  }
  return box.ask(opts, localeOf(host));
}
