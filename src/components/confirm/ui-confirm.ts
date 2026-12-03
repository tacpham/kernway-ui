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

/** Asks `opts` in the locale of `host`; one dialog element is shared by the page. */
export function uiConfirm(host: Element, opts: UiConfirmOptions): Promise<boolean> {
  let box = document.querySelector<UiConfirm>("body > ui-confirm");
  if (!box) {
    box = new UiConfirm();
    document.body.append(box);
  }
  return box.ask(opts, localeOf(host));
}
