/**
 * Commands (architecture.md 4.5): one component asks another to act without touching its DOM.
 * Built on the platform's invoker commands: a button with `commandfor` (the target's id) and
 * `command` ("--submit": a custom command starts with "--") fires a `command` event on the target.
 *
 *   <button commandfor="customer" command="--submit">Save</button>
 *   <ui-form id="customer">…</ui-form>
 *
 *   uiCommand(form, "submit");      // the same from code
 *
 * A component lists what it answers to in `static commands` (the manifest records it) and handles
 * them with `uiCommands(this, { submit: () => this.submit() })`. Built-in commands of native
 * elements (show-modal, toggle-popover…) are left to the platform.
 *
 * Where the browser has no invoker commands yet, `installCommands()` (called by `uiCommands`)
 * adds the same behaviour once for the document: a click on such a button fires the event.
 */

export type UiCommandHandlers = Readonly<Record<string, (source: Element | null) => unknown>>;

/** The event a target receives (the platform's CommandEvent, or ours where it is missing). */
export interface UiCommandEvent extends Event {
  readonly command: string;
  readonly source: Element | null;
}

let installed = false;

function native(): boolean {
  return typeof HTMLButtonElement !== "undefined" && "commandForElement" in HTMLButtonElement.prototype;
}

function fire(target: Element, command: string, source: Element | null): boolean {
  const e = new Event("command", { cancelable: true }) as Event & { command: string; source: Element | null };
  Object.defineProperties(e, { command: { value: command }, source: { value: source } });
  return target.dispatchEvent(e);
}

/** Makes `<button commandfor command>` work where the browser lacks invoker commands. */
export function installCommands(doc: Document = document): void {
  if (installed || native()) return;
  installed = true;
  doc.addEventListener("click", (e) => {
    const button = (e.target as Element | null)?.closest?.("button[commandfor]");
    if (!(button instanceof HTMLButtonElement) || button.disabled) return;
    const id = button.getAttribute("commandfor") ?? "";
    const command = button.getAttribute("command") ?? "";
    const root = button.getRootNode() as Document | ShadowRoot;
    const target = root.getElementById?.(id) ?? doc.getElementById(id);
    if (target && command.startsWith("--")) fire(target, command, button);
  });
}

/** Asks `target` to run `name` (without the "--"); false when it did not answer to it. */
export function uiCommand(target: Element, name: string, source: Element | null = null): boolean {
  return !fire(target, `--${name}`, source);
}

/** Handles the custom commands in `handlers` on `el`; returns a stop function. */
export function uiCommands(el: HTMLElement, handlers: UiCommandHandlers): () => void {
  installCommands(el.ownerDocument);
  const on = (e: Event): void => {
    const { command, source } = e as UiCommandEvent;
    if (!command?.startsWith("--")) return;
    const run = handlers[command.slice(2)];
    if (!run) return;
    e.preventDefault();
    void run(source ?? null);
  };
  el.addEventListener("command", on);
  return () => el.removeEventListener("command", on);
}
