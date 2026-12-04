/**
 * ui-table's Views button (components.md 2.10): a menu of the saved views (the one in use ticked),
 * "Save view as…" and "Delete view …" (asked first). Saving asks for a name in a small form under the toolbar
 * (no dialog); the same name replaces that view. Picking a view gives the table its query and
 * columns back. The outcome is said in the table's status note.
 */
import { el } from "../../dom/field-element.ts";
import { t } from "../../dom/i18n.ts";
import { openMenu, type UiMenuItem } from "../menu/ui-menu.ts";
import { uiConfirm } from "../confirm/ui-confirm.ts";
import { sameView, type UiSavedView, type UiViewState, type UiViewStore } from "./table-views.ts";

export interface UiViewsHost {
  locale(): string;
  /** The table's key among views (its resource or title). */
  table(): string;
  store(): UiViewStore;
  /** The table's query and columns now. */
  state(): UiViewState;
  /** Puts a view's state on the table (checked by the table against its columns). */
  apply(state: unknown): void;
  /** Says something in the table's status note. */
  say(text: string): void;
}

export class UiViewsControl {
  readonly button: HTMLButtonElement;
  /** Where the name form goes (under the toolbar). */
  readonly slot: HTMLElement = el("div", { class: "ui-table__views-slot" });
  readonly #host: UiViewsHost;
  readonly #id: string;
  #views: UiSavedView[] = [];

  constructor(id: string, host: UiViewsHost) {
    this.#host = host;
    this.#id = id;
    this.button = el("button", { type: "button", class: "ui-button ui-table__button ui-table__views" }, t(host.locale(), "ui.views.button"));
    this.button.setAttribute("aria-haspopup", "menu");
    this.button.setAttribute("aria-expanded", "false");
    this.button.addEventListener("click", () => void this.open());
  }

  /** Reads the views and opens the menu. */
  async open(): Promise<void> {
    const locale = this.#host.locale();
    try {
      this.#views = await this.#host.store().list(this.#host.table());
    } catch {
      this.#host.say(t(locale, "ui.views.failed"));
      return;
    }
    const now = this.#host.state();
    const current = this.#views.find((v) => sameView(v.state, now));
    const items: UiMenuItem[] = this.#views.map((v) => ({ name: `view:${this.#views.indexOf(v)}`, label: v.name, checked: v === current, radio: true }));
    if (!items.length) items.push({ name: "none", label: t(locale, "ui.views.none"), disabled: true });
    items.push({ type: "separator" }, { name: "save", label: t(locale, "ui.views.saveAs") });
    if (current) items.push({ name: "delete", label: t(locale, "ui.views.delete", { name: current.name }), danger: true });
    openMenu({
      anchor: this.button,
      label: t(locale, "ui.views.button"),
      items,
      onPick: (item) => {
        if (item.name?.startsWith("view:")) {
          const view = this.#views[Number(item.name.slice(5))]!;
          this.#host.apply(view.state);
          this.#host.say(t(locale, "ui.views.shown", { name: view.name }));
        } else if (item.name === "save") this.#form(current?.name ?? "");
        else if (item.name === "delete" && current) void this.#remove(current);
      },
    });
  }

  /** The name form: Enter or Save keeps the view, Escape or Cancel leaves. */
  #form(name: string): void {
    const locale = this.#host.locale();
    const input = el("input", { type: "text", class: "ui-control", id: `${this.#id}-name`, value: name, maxLength: 80 });
    input.autocomplete = "off";
    // Checked here, not by the browser's own bubble.
    input.setAttribute("aria-required", "true");
    input.addEventListener("input", () => input.removeAttribute("aria-invalid"));
    const label = el("label", { htmlFor: input.id }, t(locale, "ui.views.name"));
    const save = el("button", { type: "submit", class: "ui-button", "data-ui-primary": "" }, t(locale, "ui.views.save"));
    const cancel = el("button", { type: "button", class: "ui-button" }, t(locale, "ui.views.cancel"));
    const form = el("form", { class: "ui-table__view-form" }, label, input, save, cancel);
    form.setAttribute("aria-label", t(locale, "ui.views.saveAs"));
    const close = (): void => {
      form.remove();
      this.button.focus();
    };
    cancel.addEventListener("click", close);
    form.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        close();
      }
    });
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const chosen = input.value.trim();
      if (!chosen) {
        input.setAttribute("aria-invalid", "true");
        return;
      }
      save.disabled = true;
      this.#host
        .store()
        .save(this.#host.table(), chosen, this.#host.state())
        .then(
          () => {
            close();
            this.#host.say(t(locale, "ui.views.saved", { name: chosen }));
          },
          () => {
            save.disabled = false;
            this.#host.say(t(locale, "ui.views.failed"));
          },
        );
    });
    this.slot.replaceChildren(form);
    input.focus();
    input.select();
  }

  async #remove(view: UiSavedView): Promise<void> {
    const locale = this.#host.locale();
    const sure = await uiConfirm(this.button, { title: t(locale, "ui.views.delete", { name: view.name }), confirm: t(locale, "ui.views.deleteYes"), danger: true });
    if (!sure) return;
    try {
      await this.#host.store().remove(this.#host.table(), view);
      this.#host.say(t(locale, "ui.views.deleted", { name: view.name }));
    } catch {
      this.#host.say(t(locale, "ui.views.failed"));
    }
  }
}
