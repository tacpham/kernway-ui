/**
 * ui-table's Filter button and the place of its condition builder (table-where.ts, loaded on first
 * open). The table hands it the filterable columns, the applied conditions and how to apply new
 * ones; it keeps the button's label ("Filter (3)") and state in step.
 */
import { conditionSize, type UiConditionGroup } from "../../data/conditions.ts";
import { el } from "../../dom/field-element.ts";
import { t } from "../../dom/i18n.ts";
import type { UiResolvedColumn } from "./table-model.ts";
import type { UiConditionsPanel } from "./table-where.ts";

export interface UiWhereHost {
  locale(): string;
  /** The columns conditions may be built on. */
  fields(): UiResolvedColumn[];
  /** The applied conditions. */
  applied(): UiConditionGroup | undefined;
  apply(group: UiConditionGroup | undefined): void;
}

export class UiWhereControl {
  readonly button: HTMLButtonElement;
  /** Where the builder goes (under the toolbar). */
  readonly slot: HTMLElement = el("div", { class: "ui-table__where-slot" });
  #panel: UiConditionsPanel | null = null;
  readonly #id: string;
  readonly #host: UiWhereHost;

  constructor(id: string, host: UiWhereHost) {
    this.#id = id;
    this.#host = host;
    this.button = el("button", { type: "button", class: "ui-button ui-table__button ui-table__where" }, t(host.locale(), "ui.where.button"));
    this.button.setAttribute("aria-expanded", "false");
    this.button.setAttribute("aria-controls", id);
    this.button.addEventListener("click", () => this.toggle());
  }

  /** Opens or closes the builder, showing the applied conditions. */
  toggle(): void {
    const open = this.button.getAttribute("aria-expanded") !== "true";
    this.button.setAttribute("aria-expanded", String(open));
    if (!open) {
      if (this.#panel) this.#panel.element.hidden = true;
      return;
    }
    void import("./table-where.ts").then(({ conditionsPanel }) => {
      if (this.button.getAttribute("aria-expanded") !== "true") return;
      this.#panel ??= conditionsPanel(this.#id, this.#host.locale(), () => this.#host.fields(), (group) => this.#host.apply(group));
      if (!this.#panel.element.isConnected) this.slot.append(this.#panel.element);
      this.#panel.set(this.#host.applied());
      this.#panel.element.hidden = false;
      this.#panel.focus();
    });
  }

  /** Conditions applied from elsewhere (the address, a shared query, Clear): the draft follows. */
  show(group: UiConditionGroup | undefined): void {
    this.#panel?.set(group);
  }

  /** How many conditions are applied; the button says so, and hides with nothing to filter on. */
  update(group: UiConditionGroup | undefined): number {
    const count = group ? conditionSize(group).count : 0;
    const locale = this.#host.locale();
    this.button.hidden = !this.#host.fields().length;
    this.button.textContent = count ? t(locale, "ui.where.buttonCount", { count }) : t(locale, "ui.where.button");
    return count;
  }
}
