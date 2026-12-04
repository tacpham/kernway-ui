/**
 * The open record of ui-page kept honest (architecture.md 5.3): when someone else changes it (real
 * time, or a save refused with 409), an untouched form simply takes the new version; a form with
 * unsaved changes keeps them and shows what differs (ui-diff, loaded when first needed), with
 * "Keep mine" (the next save overwrites theirs, knowingly) and "Use theirs". A record deleted
 * elsewhere is said so.
 */
import type { UiDataClient } from "../../data/client.ts";
import type { UiId, UiRecord } from "../../data/types.ts";
import { el } from "../../dom/field-element.ts";
import { t } from "../../dom/i18n.ts";
import type { UiSchema } from "../../schema/types.ts";

export interface UiLiveRecord {
  client: UiDataClient;
  resource: string;
  schema: UiSchema;
  locale(): string;
  /** The record as last loaded or saved. */
  current(): UiRecord;
  /** The form's draft and whether it has unsaved changes. */
  draft(): UiRecord;
  dirty(): boolean;
  /** Puts a newer version in the form (and makes it the current one). */
  take(record: UiRecord): void;
  /** Keeps the draft over a newer version: the next save goes with `version`. */
  keep(version: unknown): void;
  /** Where the notice goes. */
  notice: HTMLElement;
  /** A short outcome read out (status). */
  say(text: string): void;
}

/** Follows the record's changes; returns the way to stop. */
export function followRecord(h: UiLiveRecord): () => void {
  return h.client.onChange((c) => {
    const id = h.current()["id"] as UiId | undefined;
    if (c.resource !== h.resource || id === undefined || String(c.id) !== String(id)) return;
    if (c.op === "delete") return void notice(h, t(h.locale(), "ui.page.goneElsewhere"));
    if (c.version !== undefined && c.version <= Number(h.current()["version"] ?? 0)) return;
    void newer(h);
  });
}

/** Reads the record again and shows the newer version: in place, or beside the draft. */
export async function newer(h: UiLiveRecord): Promise<void> {
  const id = h.current()["id"] as UiId;
  let theirs: UiRecord;
  try {
    theirs = await h.client.get(h.resource, id);
  } catch {
    return notice(h, t(h.locale(), "ui.page.goneElsewhere"));
  }
  if (!h.dirty()) {
    h.take(theirs);
    h.say(t(h.locale(), "ui.page.refreshed"));
    return;
  }
  const locale = h.locale();
  const { UiDiff } = await import("../diff/ui-diff.ts");
  const diff = new UiDiff();
  diff.setAttribute("previous-label", t(locale, "ui.page.mine"));
  diff.setAttribute("current-label", t(locale, "ui.page.theirs"));
  diff.setAttribute("only-changed", "");
  diff.schema = h.schema;
  diff.previous = h.draft();
  diff.current = theirs;
  const keep = el("button", { type: "button", class: "ui-button" }, t(locale, "ui.page.keepMine"));
  const take = el("button", { type: "button", class: "ui-button" }, t(locale, "ui.page.useTheirs"));
  keep.addEventListener("click", () => {
    h.keep(theirs["version"]);
    h.notice.hidden = true;
    h.say(t(locale, "ui.page.keptMine"));
  });
  take.addEventListener("click", () => {
    h.take(theirs);
    h.notice.hidden = true;
    h.say(t(locale, "ui.page.refreshed"));
  });
  notice(h, t(locale, "ui.page.changedElsewhere"), diff, el("div", { class: "ui-page__notice-actions" }, keep, take));
}

function notice(h: UiLiveRecord, text: string, ...more: HTMLElement[]): void {
  h.notice.replaceChildren(el("p", {}, text), ...more);
  // Typing in the form does not hide it (unlike the "unsaved changes" notice).
  h.notice.dataset["uiLive"] = "";
  h.notice.hidden = false;
}
