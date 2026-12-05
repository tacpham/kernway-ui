// Dialogs and menus: the dialog's close button is named in the page's language (and follows a change
// of it), shows the word only when asked; a menu hung from a button may be asked to be as wide as it.
import "../../src/components/dialog/ui-dialog.ts";
import { openMenu } from "../../src/components/menu/ui-menu.ts";
import type { UiDialog } from "../../src/components/dialog/ui-dialog.ts";
import { addMessages } from "../../src/dom/i18n.ts";

const tick = (ms = 0): Promise<void> => new Promise((r) => setTimeout(r, ms));
const check = (ok: boolean, what: string): void => {
  if (!ok) throw new Error(what);
};

export const overlayTests: [string, () => Promise<void>][] = [
  [
    "ui-dialog close button: named Close in the page's language, following it; the word shown with close-label=\"text\"",
    async () => {
      addMessages("fr", { "ui.dialog.close": "Fermer" });
      const box = document.createElement("div");
      box.lang = "en";
      box.innerHTML = `<ui-dialog heading="Edit"><p>Body</p></ui-dialog>`;
      document.getElementById("stage")?.append(box);
      const d = box.querySelector("ui-dialog") as UiDialog;
      try {
        await tick();
        const close = d.querySelector<HTMLButtonElement>(".ui-dialog__close")!;
        const word = close.querySelector<HTMLElement>(".ui-dialog__close-text")!;
        check(close.getAttribute("aria-label") === "Close", `name: ${close.getAttribute("aria-label")}`);
        void d.show();
        await tick(20);
        check(word.checkVisibility() === false, "the word hidden by default");
        box.lang = "fr";
        await tick(20);
        check(close.getAttribute("aria-label") === "Fermer" && word.textContent === "Fermer", `follows the language: ${close.getAttribute("aria-label")} / ${word.textContent}`);
        d.setAttribute("close-label", "text");
        await tick(20);
        check(word.checkVisibility(), "the word shown when asked");
        d.close();
      } finally {
        box.remove();
      }
    },
  ],
  [
    "ui-menu hung from a button: as wide as the button with data-ui-popup-width=\"anchor\", its own width without",
    async () => {
      const bar = document.createElement("div");
      const button = document.createElement("button");
      button.textContent = "A wide button for a short menu";
      button.style.inlineSize = "24rem";
      bar.append(button);
      document.getElementById("stage")?.append(bar);
      const open = async (): Promise<HTMLElement & { close(): void }> => {
        const menu = openMenu({ anchor: button, items: [{ label: "One" }, { label: "Two" }], onPick: () => {} })!;
        await tick(20);
        return menu;
      };
      try {
        let menu = await open();
        const plain = menu.getBoundingClientRect().width;
        menu.close();
        await tick(350);
        bar.dataset["uiPopupWidth"] = "anchor";
        menu = await open();
        const wide = menu.getBoundingClientRect().width;
        const want = button.getBoundingClientRect().width;
        menu.close();
        check(plain < want - 20, `its own width without: ${plain} vs ${want}`);
        check(Math.abs(wide - want) < 2, `as wide as the button: ${wide} vs ${want}`);
      } finally {
        bar.remove();
      }
    },
  ],
];
