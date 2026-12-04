// ui-kanban: a read per column with "Show more"; limits; keyboard moves save group and rank; a drag
// between columns; arrows go from card to card.
import "../../src/components/kanban/ui-kanban.ts";
import type { UiKanban } from "../../src/components/kanban/ui-kanban.ts";
import { UiDataClient } from "../../src/data/client.ts";
import { UiMemoryAdapter } from "../../src/data/memory-adapter.ts";

const until = async (ok: () => boolean | Promise<boolean>, what: string): Promise<void> => {
  for (let i = 0; i < 150; i++, await new Promise((r) => setTimeout(r, 20))) if (await ok()) return;
  throw new Error(`timed out: ${what}`);
};

export const kanbanTests: [string, () => Promise<void>][] = [
  [
    "ui-kanban: columns read apart, Show more, over a limit; Alt+Down and Alt+Right save group and rank; arrows move focus; a drag moves a card",
    async () => {
      const rows = [
        ...[1, 2, 3, 4, 5].map((i) => ({ id: i, version: 1, title: `Todo ${i}`, status: "todo", rank: i })),
        { id: 6, version: 1, title: "Doing 1", status: "doing", rank: 1 },
        { id: 7, version: 1, title: "Doing 2", status: "doing", rank: 2 },
      ];
      let reads = 0;
      const db = new UiMemoryAdapter({ tasks: rows }, { onRequest: (r) => void (r.query && reads++) });
      const board = document.createElement("ui-kanban") as UiKanban;
      for (const [k, v] of Object.entries({ resource: "tasks", group: "status", order: "rank", "page-size": "3", lang: "en-US" })) board.setAttribute(k, v);
      board.columns = [{ value: "todo", label: "To do" }, { value: "doing", label: "Doing", limit: 1 }, { value: "done", label: "Done" }];
      board.style.inlineSize = "900px";
      board.data = new UiDataClient(db);
      document.getElementById("stage")!.append(board);
      const titles = (col: number): string => [...board.querySelectorAll(".ui-kanban__column")[col]!.querySelectorAll(".ui-kanban__title")].map((n) => n.textContent).join();
      try {
        await until(() => titles(0) === "Todo 1,Todo 2,Todo 3", "first page");
        if (reads !== 3) throw new Error(`a read per column: ${reads}`);
        const doing = board.querySelectorAll<HTMLElement>(".ui-kanban__column")[1]!;
        if (doing.dataset["uiLimit"] !== "over" || !doing.textContent!.includes("Over the limit of 1")) throw new Error("over the limit");
        if (!board.querySelectorAll(".ui-kanban__column")[2]!.textContent!.includes("No cards")) throw new Error("empty column");
        board.querySelector<HTMLButtonElement>(".ui-kanban__more")!.click();
        await until(() => titles(0) === "Todo 1,Todo 2,Todo 3,Todo 4,Todo 5", "show more");
        // Arrows: down a column, across to the next.
        const card = (col: number, i: number): HTMLButtonElement => board.querySelectorAll(".ui-kanban__column")[col]!.querySelectorAll<HTMLButtonElement>(".ui-kanban__card")[i]!;
        card(0, 0).focus();
        card(0, 0).dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
        if (document.activeElement !== card(0, 1)) throw new Error("arrow down");
        // Alt+Down: Todo 2 below Todo 3, rank between 3 and 4.
        card(0, 1).dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", altKey: true, bubbles: true }));
        if (titles(0) !== "Todo 1,Todo 3,Todo 2,Todo 4,Todo 5") throw new Error(`alt down: ${titles(0)}`);
        if (document.activeElement?.textContent !== "Todo 2") throw new Error("focus follows the card");
        await until(async () => (await db.get("tasks", 2))["rank"] === 3.5, "rank saved");
        // Alt+Right: to Doing, same place (third).
        (document.activeElement as HTMLElement).dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", altKey: true, bubbles: true }));
        await until(async () => (await db.get("tasks", 2))["status"] === "doing", "moved to doing");
        if (titles(1) !== "Doing 1,Doing 2,Todo 2") throw new Error(`doing: ${titles(1)}`);
        if ((await db.get("tasks", 2))["rank"] !== 3) throw new Error("rank after the last");
        // Drag Todo 1 into the empty Done column.
        await until(() => titles(0) === "Todo 1,Todo 3,Todo 4,Todo 5", "read again");
        const from = card(0, 0).getBoundingClientRect();
        const done = board.querySelectorAll(".ui-kanban__cards")[2]!.getBoundingClientRect();
        const at = (x: number, y: number, type: string): void => void card(0, 0).dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, bubbles: true, button: 0, pointerType: "mouse" }));
        at(from.left + 10, from.top + 10, "pointerdown");
        for (const f of [0.2, 0.5, 1]) dispatchEvent(new PointerEvent("pointermove", { clientX: from.left + 10 + (done.left + 20 - from.left - 10) * f, clientY: from.top + 10 + (done.top + 10 - from.top - 10) * f }));
        if (!board.querySelector(".ui-kanban__marker")) throw new Error("marker while dragging");
        dispatchEvent(new PointerEvent("pointerup", { clientX: done.left + 20, clientY: done.top + 10 }));
        await until(async () => (await db.get("tasks", 1))["status"] === "done", "dragged to done");
        if (document.querySelector(".ui-kanban__ghost")) throw new Error("ghost left behind");
      } finally {
        board.remove();
      }
    },
  ],
];
