import assert from "node:assert/strict";
import { test } from "node:test";
import { uiCommand, uiCommands } from "../../src/dom/command.ts";

/** A stand-in element: commands only need events and a document. */
function target(): HTMLElement {
  const t = new EventTarget() as EventTarget & { ownerDocument: EventTarget };
  t.ownerDocument = new EventTarget();
  return t as unknown as HTMLElement;
}

test("commands: a known command runs its handler and reports it was handled", () => {
  const el = target();
  const runs: string[] = [];
  const stop = uiCommands(el, { submit: () => runs.push("submit"), "clear-selection": () => runs.push("clear") });
  assert.equal(uiCommand(el, "submit"), true);
  assert.equal(uiCommand(el, "clear-selection"), true);
  assert.deepEqual(runs, ["submit", "clear"]);
  assert.equal(uiCommand(el, "unknown"), false);
  stop();
  assert.equal(uiCommand(el, "submit"), false);
  assert.deepEqual(runs, ["submit", "clear"]);
});

test("commands: the source reaches the handler; native commands are ignored", () => {
  const el = target();
  let from: unknown = "none";
  uiCommands(el, { export: (source) => (from = source) });
  const button = {} as Element;
  uiCommand(el, "export", button);
  assert.equal(from, button);
  const e = new Event("command", { cancelable: true });
  Object.defineProperty(e, "command", { value: "toggle-popover" });
  assert.equal(el.dispatchEvent(e), true);
});
