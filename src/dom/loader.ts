/**
 * The loader (roadmap W1 core): a page imports only what it shows. Each `ui-*` tag found in the page
 * loads its module the first time it appears; the module defines the element and the platform
 * upgrades every instance.
 *
 *   uiAutoload();                       // the whole document, now and as it changes (call it: importing
 *                                       // "kernway-ui/loader" alone defines nothing)
 *   await uiLoad("ui-table");           // one tag, before using it from code
 *
 * Tags come from the generated manifest (tools/manifest.ts); an app adds its own with `uiTags`.
 * A module that fails to load is reported once in the console and with `ui-load-error` { tag, error }
 * on the document, and tried again the next time the tag appears.
 */
import { UI_ELEMENTS } from "./manifest.ts";

const extra = new Map<string, string | URL>();
const loading = new Map<string, Promise<void>>();

/** Adds tags the loader knows: tag → module URL (absolute, or relative to the page). */
export function uiTags(map: Readonly<Record<string, string | URL>>): void {
  for (const [tag, url] of Object.entries(map)) extra.set(tag, url);
}

function moduleOf(tag: string): string | URL | null {
  const own = extra.get(tag);
  if (own !== undefined) return own;
  const rel = UI_ELEMENTS[tag];
  return rel === undefined ? null : new URL(rel, import.meta.url);
}

/** Loads the module that defines `tag` (once); resolves when the tag is defined. */
export function uiLoad(tag: string): Promise<void> {
  if (customElements.get(tag)) return Promise.resolve();
  const known = loading.get(tag);
  if (known) return known;
  const url = moduleOf(tag);
  if (url === null) return Promise.reject(new Error(`UI1203: no module is known for <${tag}>`));
  const p = import(/* @vite-ignore */ String(url))
    .then(() => customElements.whenDefined(tag))
    .then(() => undefined)
    .catch((error: unknown) => {
      loading.delete(tag);
      // Said in the console too: a failed load otherwise leaves only an empty box.
      console.warn(`UI1206: <${tag}> could not be loaded from ${String(url)}`, error);
      document.dispatchEvent(new CustomEvent("ui-load-error", { detail: { tag, error } }));
      throw error;
    });
  loading.set(tag, p);
  return p;
}

const warned = new Set<string>();

/**
 * A tag no module is known for, still undefined a moment later (the app did not import it, nor
 * gave its URL with `uiTags`): said once in the console, since the element stays an empty box.
 */
function unknown(tag: string): void {
  if (warned.has(tag)) return;
  warned.add(tag);
  setTimeout(() => {
    if (!customElements.get(tag)) console.warn(`UI1205: <${tag}> is not defined; import its module, or give the loader its URL with uiTags`);
  }, 2000);
}

/** Loads every undefined, known tag in `root` (an element or the document). */
export function uiLoadIn(root: ParentNode): Promise<void> {
  const tags = new Set<string>();
  const visit = (el: Element): void => {
    if (!el.localName.includes("-") || customElements.get(el.localName)) return;
    if (moduleOf(el.localName) !== null) tags.add(el.localName);
    else if (el.localName.startsWith("ui-")) unknown(el.localName);
  };
  if (root instanceof Element) visit(root);
  for (const el of root.querySelectorAll(":not(:defined)")) visit(el);
  return Promise.all([...tags].map((t) => uiLoad(t).catch(() => undefined))).then(() => undefined);
}

/** Loads the tags in `root` now and whenever elements are added under it; returns a stop function. */
export function uiAutoload(root: Document | Element = document): () => void {
  void uiLoadIn(root);
  const watch = new MutationObserver((changes) => {
    for (const c of changes) for (const n of c.addedNodes) if (n instanceof Element) void uiLoadIn(n);
  });
  watch.observe(root, { childList: true, subtree: true });
  return () => watch.disconnect();
}
