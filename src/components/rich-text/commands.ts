/**
 * The editing commands of ui-rich-text, in one place. They go through the browser's own editing
 * (`document.execCommand`, which every browser still runs and which keeps the native undo stack);
 * should that ever go, only this module changes.
 */

export type UiRichMark = "bold" | "italic" | "underline" | "strikeThrough" | "subscript" | "superscript";
export type UiRichBlock = "p" | "h2" | "h3" | "h4" | "blockquote" | "pre";

const run = (command: string, value?: string): boolean => document.execCommand(command, false, value);

export const richCommands = {
  prepare(): void {
    run("styleWithCSS", "false");
    run("defaultParagraphSeparator", "p");
  },
  mark(mark: UiRichMark): boolean {
    return run(mark);
  },
  block(block: UiRichBlock): boolean {
    return run("formatBlock", `<${block}>`);
  },
  list(ordered: boolean): boolean {
    return run(ordered ? "insertOrderedList" : "insertUnorderedList");
  },
  link(href: string): boolean {
    return run("createLink", href);
  },
  unlink(): boolean {
    return run("unlink");
  },
  insertHtml(html: string): boolean {
    return run("insertHTML", html);
  },
  clear(): boolean {
    run("removeFormat");
    return run("unlink");
  },
  undo(): boolean {
    return run("undo");
  },
  redo(): boolean {
    return run("redo");
  },
  /** Whether the selection has `what` (a mark or a list). */
  state(what: UiRichMark | "insertOrderedList" | "insertUnorderedList"): boolean {
    try {
      return document.queryCommandState(what);
    } catch {
      return false;
    }
  },
  /** The block the selection is in ("p", "h2", …). */
  currentBlock(): string {
    try {
      return String(document.queryCommandValue("formatBlock") || "p").toLowerCase().replace(/[<>]/g, "");
    } catch {
      return "p";
    }
  },
};
