/**
 * ui-table's condition builder (components.md 2.10): the user puts together conditions on the
 * filterable columns, matched all or any, with groups one level inside ("status is paid AND (total
 * at least 100 OR customer is one of …)"). It edits a draft; Apply (or Enter in a value) hands the
 * group to the table, which sends it as `$and` / `$or` (backend-contract.md 2).
 *
 * Each condition is a row of three native controls (field, condition, value) and a remove button,
 * labelled for screen readers by its place ("Field 2"); the value input follows the field's kind
 * (number, date, a list of choices, Yes/No). Narrow, a row wraps its controls under each other.
 */
import { conditionKind, conditionOps, conditionSize, isGroup, parseList, takesValue, type UiCondition, type UiConditionGroup, type UiConditionKind, type UiConditionOp } from "../../data/conditions.ts";
import { UI_FILTER_CONDITIONS } from "../../data/types.ts";
import { el } from "../../dom/field-element.ts";
import { t, labelText } from "../../dom/i18n.ts";
import type { UiResolvedColumn } from "./table-model.ts";

export interface UiConditionsPanel {
  readonly element: HTMLElement;
  /** Shows `group` (the table's applied one) as the draft. */
  set(group: UiConditionGroup | undefined): void;
  /** Focuses the first control. */
  focus(): void;
}

const copy = (g: UiConditionGroup): UiConditionGroup => JSON.parse(JSON.stringify(g)) as UiConditionGroup;

/** `columns`: the filterable ones. `apply` gets the draft (an empty group means none). */
export function conditionsPanel(id: string, locale: string, columns: () => readonly UiResolvedColumn[], apply: (group: UiConditionGroup | undefined) => void): UiConditionsPanel {
  let draft: UiConditionGroup = { match: "all", items: [] };
  const body = el("div", { class: "ui-where__body" });
  const note = el("p", { class: "ui-where__note" });
  note.setAttribute("role", "status");
  const applyButton = el("button", { type: "button", class: "ui-button", "data-ui-primary": "" }, t(locale, "ui.where.apply"));
  const clearButton = el("button", { type: "button", class: "ui-button" }, t(locale, "ui.where.clear"));
  const element = el("section", { class: "ui-where", id, hidden: true }, body, note, el("div", { class: "ui-where__actions" }, applyButton, clearButton));
  element.setAttribute("aria-label", t(locale, "ui.where.label"));

  const kindOf = (field: string): UiConditionKind => conditionKind(columns().find((c) => c.field === field)?.schema ?? {});
  const fresh = (): UiCondition => {
    const field = columns()[0]?.field ?? "";
    return { field, op: conditionOps(kindOf(field))[0]! };
  };
  const full = (): boolean => conditionSize(draft).count >= UI_FILTER_CONDITIONS;

  /** Draws the draft; `focus` names a control to focus afterwards (its data-ui-at). */
  const draw = (focus?: string): void => {
    let n = 0;
    const group = (g: UiConditionGroup, depth: number, label: string): HTMLElement => {
      const match = el("select", { class: "ui-control ui-where__match" });
      for (const m of ["all", "any"] as const) match.append(el("option", { value: m, selected: g.match === m }, t(locale, `ui.where.${m}`)));
      match.setAttribute("aria-label", depth ? `${label}: ${t(locale, "ui.where.match")}` : t(locale, "ui.where.match"));
      match.dataset["uiAt"] = `${label}:match`;
      match.addEventListener("change", () => (g.match = match.value as "all" | "any"));
      const head = el("div", { class: "ui-where__head" }, el("span", {}, t(locale, "ui.where.match")), match);
      const list = el("div", { class: "ui-where__items" });
      for (const item of g.items) {
        if (isGroup(item)) {
          const inner = group(item, depth + 1, t(locale, "ui.where.group", { n: g.items.indexOf(item) + 1 }));
          const drop = el("button", { type: "button", class: "ui-button ui-where__remove" }, "×");
          drop.setAttribute("aria-label", `${t(locale, "ui.where.removeGroup")} ${g.items.indexOf(item) + 1}`);
          drop.addEventListener("click", () => {
            g.items.splice(g.items.indexOf(item), 1);
            draw(`${label}:add`);
          });
          inner.querySelector(".ui-where__head")!.append(drop);
          list.append(inner);
        } else list.append(row(item, g, ++n, label));
      }
      if (!g.items.length && depth === 0) list.append(el("p", { class: "ui-where__none" }, t(locale, "ui.where.none")));
      const add = el("button", { type: "button", class: "ui-button" }, t(locale, "ui.where.add"));
      add.dataset["uiAt"] = `${label}:add`;
      add.disabled = full() || !columns().length;
      add.addEventListener("click", () => {
        g.items.push(fresh());
        draw(`${label}:last`);
      });
      const adds = el("div", { class: "ui-where__adds" }, add);
      if (depth === 0) {
        const addGroup = el("button", { type: "button", class: "ui-button" }, t(locale, "ui.where.addGroup"));
        addGroup.disabled = full() || !columns().length;
        addGroup.addEventListener("click", () => {
          const inner: UiConditionGroup = { match: g.match === "all" ? "any" : "all", items: [fresh()] };
          g.items.push(inner);
          draw(`${t(locale, "ui.where.group", { n: g.items.length })}:match`);
        });
        adds.append(addGroup);
      }
      const box = el(depth ? "fieldset" : "div", { class: depth ? "ui-where__group" : "ui-where__root" }, head, list, adds);
      if (depth) box.setAttribute("aria-label", label);
      return box;
    };

    const row = (c: UiCondition, g: UiConditionGroup, index: number, scope: string): HTMLElement => {
      const kind = kindOf(c.field);
      const at = `${scope}:${index}`;
      const field = el("select", { class: "ui-control ui-where__field" });
      for (const col of columns()) field.append(el("option", { value: col.field, selected: col.field === c.field }, col.title));
      field.setAttribute("aria-label", `${t(locale, "ui.where.field")} ${index}`);
      field.dataset["uiAt"] = `${at}:field`;
      field.addEventListener("change", () => {
        c.field = field.value;
        const ops = conditionOps(kindOf(c.field));
        if (!ops.includes(c.op)) c.op = ops[0]!;
        delete c.value;
        draw(`${at}:field`);
      });
      const op = el("select", { class: "ui-control ui-where__op" });
      for (const o of conditionOps(kind)) op.append(el("option", { value: o, selected: o === c.op }, t(locale, `ui.where.op.${o}`)));
      op.setAttribute("aria-label", `${t(locale, "ui.where.op")} ${index}`);
      op.dataset["uiAt"] = `${at}:op`;
      op.addEventListener("change", () => {
        const before = c.op;
        c.op = op.value as UiConditionOp;
        if (!takesValue(c.op) || (before === "in") !== (c.op === "in")) delete c.value;
        draw(`${at}:op`);
      });
      const parts: HTMLElement[] = [field, op];
      if (takesValue(c.op)) parts.push(valueInput(c, kind, `${t(locale, "ui.where.value")} ${index}`, `${at}:value`));
      const drop = el("button", { type: "button", class: "ui-button ui-where__remove" }, "×");
      drop.setAttribute("aria-label", t(locale, "ui.where.remove", { n: index }));
      drop.addEventListener("click", () => {
        g.items.splice(g.items.indexOf(c), 1);
        // An inner group left empty goes too.
        if (!g.items.length && g !== draft) draft.items.splice(draft.items.indexOf(g), 1);
        draw(`${scope}:add`);
      });
      parts.push(drop);
      return el("div", { class: "ui-where__row", "data-ui-at": at }, ...parts);
    };

    const valueInput = (c: UiCondition, kind: UiConditionKind, label: string, at: string): HTMLElement => {
      let input: HTMLInputElement | HTMLSelectElement;
      const col = columns().find((x) => x.field === c.field);
      if (c.op !== "in" && (kind === "boolean" || kind === "choice")) {
        const select = el("select", { class: "ui-control ui-where__value" });
        const values: unknown[] = kind === "boolean" ? [true, false] : ((col?.schema.enum as unknown[]) ?? []);
        if (c.value === undefined) c.value = values[0];
        for (const v of values) {
          const labels = (col?.schema["x-ui-options"] as { labels?: Record<string, string> } | undefined)?.labels;
          const text = kind === "boolean" ? t(locale, v ? "ui.value.yes" : "ui.value.no") : labelText(locale, labels, v);
          select.append(el("option", { value: JSON.stringify(v), selected: JSON.stringify(v) === JSON.stringify(c.value) }, text));
        }
        select.addEventListener("change", () => (c.value = JSON.parse(select.value) as unknown));
        input = select;
      } else {
        const type = c.op === "in" ? "text" : kind === "number" ? "number" : kind === "date" ? "date" : kind === "datetime" ? "datetime-local" : "text";
        const box = el("input", { type, class: "ui-control ui-where__value" });
        if (kind === "number" && c.op !== "in") box.step = "any";
        if (c.op === "in") {
          box.placeholder = t(locale, "ui.where.listHint");
          box.value = Array.isArray(c.value) ? c.value.join(", ") : "";
        } else if (kind === "datetime" && typeof c.value === "string") {
          // Shown as the local wall clock, kept as an instant.
          const d = new Date(c.value);
          box.value = Number.isNaN(d.getTime()) ? "" : new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
        } else box.value = c.value === undefined ? "" : String(c.value);
        box.addEventListener("input", () => {
          const v = box.value;
          if (c.op === "in") c.value = parseList(v, kind);
          else if (kind === "number") c.value = v === "" || Number.isNaN(Number(v)) ? undefined : Number(v);
          else if (kind === "datetime") c.value = v ? new Date(v).toISOString() : undefined;
          else c.value = v || undefined;
        });
        box.addEventListener("keydown", (e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            applyButton.click();
          }
        });
        input = box;
      }
      input.setAttribute("aria-label", label);
      input.dataset["uiAt"] = at;
      return input;
    };

    body.replaceChildren(group(draft, 0, "root"));
    note.textContent = full() ? t(locale, "ui.where.tooMany", { max: UI_FILTER_CONDITIONS }) : "";
    if (focus) {
      const last = focus.endsWith(":last") ? [...body.querySelectorAll<HTMLElement>(`[data-ui-at^="${focus.slice(0, -5)}:"][data-ui-at$=":field"]`)].pop() : null;
      (last ?? body.querySelector<HTMLElement>(`[data-ui-at="${focus}"]`) ?? body.querySelector<HTMLElement>("select, button"))?.focus();
    }
  };

  applyButton.addEventListener("click", () => apply(draft.items.length ? copy(draft) : undefined));
  clearButton.addEventListener("click", () => {
    draft = { match: "all", items: [] };
    draw("root:add");
    apply(undefined);
  });

  draw();
  return {
    element,
    set(group) {
      draft = group ? copy(group) : { match: "all", items: [] };
      draw();
    },
    focus() {
      body.querySelector<HTMLElement>("select, input, button:not(:disabled)")?.focus();
    },
  };
}
