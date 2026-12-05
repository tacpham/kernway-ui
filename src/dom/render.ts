/**
 * The renderer: a data schema → field elements. Objects become a group (`fieldset` + `legend`);
 * arrays of objects become a repeater; every other property becomes its widget, unless it has
 * `"x-ui-form": false` (a property for the table only).
 * Elements are created by tag only: whatever defines the tag (the loader, an import, the app)
 * brings its behaviour.
 */
import { deref } from "../schema/at.ts";
import { escapeToken } from "../schema/pointer.ts";
import type { UiSchema } from "../schema/types.ts";
import { labelFromPath } from "./field-element.ts";
import { widgetTag } from "./widgets.ts";

interface UiTab {
  title: string;
  fields: string[];
}

/**
 * The fields of `schema`. With `x-ui-tabs` they go into a <ui-tabs>, one panel per tab, in the
 * tab's order; properties no tab names go into the first panel. (`x-ui-steps` at the top is
 * drawn by <ui-form> as a wizard; deeper down its fields are drawn in place.) Names in `skip` are left
 * out (ui-form draws `x-ui-layout.aside` beside the rest).
 */
export function renderFields(root: UiSchema, schema: UiSchema = root, base = "", skip: ReadonlySet<string> = new Set()): DocumentFragment {
  const s = deref(root, schema) ?? schema;
  const tabs = s["x-ui-tabs"] as UiTab[] | undefined;
  const all = Object.keys(s.properties ?? {}).filter((n) => !skip.has(n));
  if (!Array.isArray(tabs) || tabs.length === 0) return renderNames(root, s, base, all);
  const named = new Set(tabs.flatMap((t) => t.fields));
  const rest = all.filter((n) => !named.has(n));
  const host = document.createElement("ui-tabs");
  tabs.forEach((tab, i) => {
    const panel = document.createElement("section");
    panel.dataset["uiTab"] = tab.title;
    panel.className = "ui-form__fields";
    panel.append(renderNames(root, s, base, (i === 0 ? [...tab.fields, ...rest] : tab.fields).filter((n) => !skip.has(n))));
    host.append(panel);
  });
  const out = document.createDocumentFragment();
  out.append(host);
  return out;
}

/** The named properties of `s` only, in that order (a wizard step, a tab). */
export function renderNames(root: UiSchema, s: UiSchema, base: string, names: readonly string[]): DocumentFragment {
  const out = document.createDocumentFragment();
  for (const name of names) {
    const raw = s.properties?.[name];
    if (raw === undefined) continue;
    const sub = deref(root, raw) ?? raw;
    // Kept for the table only (a column's labels, a server field): no field in the form.
    if (sub["x-ui-form"] === false) continue;
    const path = `${base}/${escapeToken(name)}`;
    const isObject = (sub.type === "object" || sub.properties !== undefined) && sub.widget === undefined && sub["x-ui-range"] === undefined;
    // Arrays: rows of objects (repeater), strings (chips) or a few choices (checkbox group); others
    // (arrays of numbers…) have no default widget yet.
    if (sub.type === "array" && sub.widget === undefined && !["ui-chips", "ui-checkbox-group", "ui-repeater", "ui-tree-select", "ui-transfer", "ui-file", "ui-image", "ui-week-hours"].includes(widgetTag(sub))) continue;
    if (isObject) {
      const group = document.createElement("fieldset");
      group.className = "ui-form__group";
      const legend = document.createElement("legend");
      legend.className = "ui-form__legend";
      legend.textContent = sub.title ?? labelFromPath(path);
      group.append(legend, renderFields(root, sub, path));
      out.append(group);
      continue;
    }
    const field = document.createElement(widgetTag(sub));
    field.setAttribute("path", path);
    // `"x-ui-span": "full"`: the field takes the whole row of the form's columns.
    if (sub["x-ui-span"] === "full") field.dataset["uiSpan"] = "full";
    out.append(field);
  }
  return out;
}
