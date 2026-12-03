/**
 * Saved drafts (architecture.md 5.3): what a person typed in a form is kept on this device until it
 * is saved or thrown away, so a closed tab or a crash loses nothing. No DOM: `storage` is
 * `localStorage` in the browser, any `Storage`-like object in tests.
 *
 * A draft remembers the record it started from (`base`), so on return the form can tell whether the
 * record changed on the server since, and say so before the draft is restored over it.
 */
import { jsonEqual } from "../schema/condition.ts";

export interface UiDraft {
  value: unknown;
  base: unknown;
  /** Milliseconds since 1970, when it was last written. */
  savedAt: number;
}

export interface UiDraftStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

const PREFIX = "ui-draft:";

/** Keeps `value` as the draft for `key`; drops it when the value is back to `base` (nothing to keep). */
export function saveDraft(storage: UiDraftStorage, key: string, value: unknown, base: unknown, now = Date.now()): void {
  try {
    if (jsonEqual(value, base)) storage.removeItem(PREFIX + key);
    else storage.setItem(PREFIX + key, JSON.stringify({ value, base, savedAt: now } satisfies UiDraft));
  } catch {
    // Storage full or turned off: the form still works, the draft just is not kept.
  }
}

/** The draft for `key`, or null (none, or not readable). */
export function loadDraft(storage: UiDraftStorage, key: string): UiDraft | null {
  try {
    const raw = storage.getItem(PREFIX + key);
    if (raw === null) return null;
    const d = JSON.parse(raw) as Partial<UiDraft>;
    if (typeof d !== "object" || d === null || typeof d.savedAt !== "number" || !("value" in d)) return null;
    return { value: d.value, base: d.base, savedAt: d.savedAt };
  } catch {
    return null;
  }
}

export function clearDraft(storage: UiDraftStorage, key: string): void {
  try {
    storage.removeItem(PREFIX + key);
  } catch {
    // Nothing to do: storage is unreachable.
  }
}

/**
 * What to offer for a draft against the record now: nothing (no draft, or it equals the record),
 * "restore", or "conflict" (the record changed since the draft began: restoring would overwrite
 * those changes).
 */
export function draftOffer(draft: UiDraft | null, record: unknown): "none" | "restore" | "conflict" {
  if (!draft || jsonEqual(draft.value, record)) return "none";
  return jsonEqual(draft.base, record) ? "restore" : "conflict";
}
