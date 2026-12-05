/**
 * A new release of the app on the server (backend-contract.md 16): the page knows the release it was
 * loaded with (`<meta name="ui-release" content="…">` in index.html, which is never cached); every API
 * response carries the server's (header `X-Release`). When they differ, `ui-release` is sent once per
 * new release, on `document`: `{ current, next }`. The app offers a reload; nothing reloads by itself
 * (a form may hold unsaved changes).
 *
 *   document.addEventListener("ui-release", () => banner.hidden = false);
 *
 * `ui-adapter-rest` watches its responses by itself when the page has the meta (`release: false`
 * turns it off; `release: { header }` names another header). A server on another origin than the
 * page lists the header in `Access-Control-Expose-Headers`, or it cannot be read.
 */

export interface UiReleaseOptions {
  /** The response header that carries the server's release (default "X-Release"). */
  header?: string;
  /** The page's release (default: `<meta name="ui-release">`); none: nothing is watched. */
  current?: string | null;
  /** Where `ui-release` is sent (default `document`). */
  target?: EventTarget | null;
}

export interface UiReleaseDetail {
  /** The release the page runs. */
  current: string;
  /** The release the server now serves. */
  next: string;
}

/** The release the page was loaded with: `<meta name="ui-release" content="…">`, or null. */
export function pageRelease(doc: Document | undefined = globalThis.document): string | null {
  return doc?.querySelector('meta[name="ui-release"]')?.getAttribute("content")?.trim() || null;
}

/**
 * A watcher of responses: hand it each `Response`; it sends `ui-release` the first time a release
 * other than the page's (and other than the last one told) is seen. Null when the page has no release.
 */
export function releaseWatcher(o: UiReleaseOptions = {}): ((res: Response) => void) | null {
  const current = o.current === undefined ? pageRelease() : o.current;
  if (!current) return null;
  const header = o.header ?? "X-Release";
  let told = current;
  return (res) => {
    const next = res.headers.get(header)?.trim();
    if (!next || next === told) return;
    told = next;
    // Back to the page's own release (a rollback): in step again, nothing to tell.
    if (next === current) return;
    (o.target ?? globalThis.document)?.dispatchEvent(new CustomEvent<UiReleaseDetail>("ui-release", { detail: { current, next } }));
  };
}
