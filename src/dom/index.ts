/**
 * kernway-ui/dom: what an app needs to add its own pieces to the browser side (architecture.md 6.7).
 * - `registerWidget` + `UiFieldElement`: a field of its own (a numeric keypad, a phone input) that a
 *   schema names with `"widget"` and that binds to the form like a built-in one.
 * - `el`: the small element builder the built-in fields use.
 * - `addMessages`, `t`, `errorText`, `localeOf`, `numberLocaleOf`: messages in the app's locales.
 * - `uiTags`, `uiLoad`, `uiStyle`: load the app's tags on first use and give them styles in `@layer`.
 * - `inlineKey`, `isRtl`: arrow keys that follow the writing direction.
 * - `UiStateStore`: where per-person choices (shown columns) are kept, if not localStorage.
 * - `registerRowRenderer`: what an expanded ui-table row shows, by name (`"expand": { "type": name }`).
 * - `registerExporter`: a file format in ui-table's export menu, by name.
 */
export { registerWidget, widgetNames, widgetTag } from "./widgets.ts";
export { UiFieldElement, el, labelFromPath } from "./field-element.ts";
export { addMessages, loadLocale, frameworkMessages, t, errorText, labelText, localeOf, numberLocaleOf, dateLocaleOf, onLocaleChange, textsStamp, localize } from "./i18n.ts";
export { uiNavigate } from "./navigate.ts";
export { uiTags, uiLoad, uiLoadIn, uiAutoload } from "./loader.ts";
export { uiStyle } from "./styles.ts";
export { uiConfirm, uiReveal, UiConfirm, type UiConfirmOptions, type UiRevealOptions } from "../components/confirm/ui-confirm.ts";
export { inlineKey, isRtl } from "./direction.ts";
export { localStateStore, type UiStateStore } from "./state-store.ts";
export { registerRowRenderer, type UiRowRenderer, type UiRowRenderContext } from "../components/table/table-renderers.ts";
export { registerExporter, type UiExporter } from "../components/table/table-exporters.ts";
