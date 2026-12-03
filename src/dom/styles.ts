/**
 * Component styles travel with the component (architecture.md 7.6). The build puts each component's
 * CSS in a module beside its JS (`ui-table.css.js`) that calls `uiStyle`; the first time the
 * component's module loads, its sheet joins `document.adoptedStyleSheets`. Each sheet is attached
 * once, however many elements use it, and not at all before the component is used.
 *
 * Shadow roots that want the same rules can call `uiAdopt(root)`.
 */
const sheets = new Map<string, CSSStyleSheet>();

/** Attaches `css` (named `name`, once) to the document. */
export function uiStyle(name: string, css: string): void {
  if (sheets.has(name) || typeof CSSStyleSheet === "undefined" || typeof document === "undefined") return;
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(css);
  sheets.set(name, sheet);
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
}

/** Gives a shadow root every component sheet attached so far. */
export function uiAdopt(root: ShadowRoot): void {
  const own = new Set(root.adoptedStyleSheets);
  root.adoptedStyleSheets = [...root.adoptedStyleSheets, ...[...sheets.values()].filter((s) => !own.has(s))];
}
