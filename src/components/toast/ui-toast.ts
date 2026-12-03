/**
 * Toasts (components.md 1.9): a short note that something happened, with an optional action
 * (Undo) that lasts long enough to use.
 *
 *   uiToast(host, { message: "Order deleted", action: { label: "Undo", run: restore } });
 *
 * - They stack at the bottom of the window (end side), newest last, three at most.
 * - Read out politely (role="status"); a danger toast interrupts (role="alert").
 * - They leave after `duration` (5 s, 10 s with an action), but the timer stops while the pointer is
 *   on them or focus is inside (WCAG 2.2.1), and Escape or × closes one at once.
 * - Not for something the person must act on: that is ui-alert or a dialog.
 */
import { el } from "../../dom/field-element.ts";
import { localeOf, t } from "../../dom/i18n.ts";

export interface UiToastOptions {
  message: string;
  tone?: "neutral" | "success" | "warning" | "danger";
  action?: { label: string; run: () => void };
  /** Milliseconds before it leaves; 0 keeps it until closed. */
  duration?: number;
}

const MAX = 3;

/** The region toasts live in: one per page, in the top layer so dialogs do not cover it. */
function region(): HTMLElement {
  let r = document.querySelector<HTMLElement>("body > .ui-toast-region");
  if (!r) {
    r = el("div", { class: "ui-toast-region" });
    r.setAttribute("popover", "manual");
    document.body.append(r);
  }
  // Shown again on top of anything opened since (a modal dialog's top layer).
  if (r.matches(":popover-open")) r.hidePopover();
  r.showPopover();
  return r;
}

/** Shows a toast; returns a function that closes it. */
export function uiToast(host: Element, opts: UiToastOptions): () => void {
  const locale = localeOf(host);
  const r = region();
  const tone = opts.tone ?? "neutral";
  const toast = el("div", { class: "ui-toast", "data-ui-tone": tone });
  toast.setAttribute("role", tone === "danger" ? "alert" : "status");
  const text = el("p", { class: "ui-toast__message" }, opts.message);
  const close = el("button", { type: "button", class: "ui-button ui-toast__close", "data-ui-quiet": "", "data-ui-size": "small" }, "×");
  close.setAttribute("aria-label", t(locale, "ui.dialog.close"));
  toast.append(text);
  if (opts.action) {
    const { label, run } = opts.action;
    const act = el("button", { type: "button", class: "ui-button ui-toast__action", "data-ui-quiet": "", "data-ui-size": "small" }, label);
    act.addEventListener("click", () => {
      run();
      done();
    });
    toast.append(act);
  }
  toast.append(close);

  const duration = opts.duration ?? (opts.action ? 10_000 : 5_000);
  let left = duration;
  let started = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const run = (): void => {
    if (duration === 0) return;
    started = Date.now();
    timer = setTimeout(done, left);
  };
  const pause = (): void => {
    if (timer === undefined) return;
    clearTimeout(timer);
    timer = undefined;
    left = Math.max(1000, left - (Date.now() - started));
  };
  const resume = (): void => {
    if (!toast.matches(":hover, :focus-within")) run();
  };
  function done(): void {
    clearTimeout(timer);
    if (!toast.isConnected) return;
    toast.remove();
    if (!r.childElementCount) r.hidePopover();
  }
  close.addEventListener("click", done);
  toast.addEventListener("pointerenter", pause);
  toast.addEventListener("pointerleave", resume);
  toast.addEventListener("focusin", pause);
  toast.addEventListener("focusout", resume);
  toast.addEventListener("keydown", (e) => {
    if (e.key === "Escape") done();
  });
  r.append(toast);
  while (r.childElementCount > MAX) r.firstElementChild?.remove();
  run();
  return done;
}
