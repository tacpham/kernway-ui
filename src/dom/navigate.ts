/**
 * Going to another address of the app from inside a component (ui-page's New, ui-record's way back),
 * whatever router the app has. A cancelable `ui-navigate` { url, replace } bubbles first: an app with
 * its own router answers it (preventDefault) and moves itself. Otherwise the address changes here: a
 * "#…" address through the hash (a `hashchange` follows), any other through the history, with a
 * `popstate` so that routers listening to it (ui-resource-screen among them) follow. `quiet` changes
 * the address only (a new record's own address once it is saved: the screen already shows it).
 */
export function uiNavigate(from: Element, url: string, options: { replace?: boolean; quiet?: boolean } = {}): void {
  const replace = !!options.replace;
  const asked = new CustomEvent("ui-navigate", { bubbles: true, composed: true, cancelable: true, detail: { url, replace } });
  if (!from.dispatchEvent(asked)) return;
  const before = location.href;
  if (replace || options.quiet) history.replaceState(history.state, "", url);
  else history.pushState(null, "", url);
  if (options.quiet) return;
  if (url.startsWith("#")) window.dispatchEvent(new HashChangeEvent("hashchange", { oldURL: before, newURL: location.href }));
  else window.dispatchEvent(new PopStateEvent("popstate", { state: history.state }));
}
